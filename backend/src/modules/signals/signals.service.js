const env = require('../../config/env');
const db = require('../../config/db');
const repository = require('../../db/queries/repository');
const mt5Client = require('../mt5/mt5.client');
const aiService = require('../ai/ai.service');
const riskService = require('../risk/risk.service');
const tradesService = require('../trades/trades.service');
const accountService = require('../account/account.service');
const telegramService = require('../telegram/telegram.service');
const logsService = require('../logs/logs.service');
const { evaluateRules } = require('../rules/rules.engine');
const { getStrategy } = require('../strategies');
const { decisionSources, serviceNames } = require('../../utils/enums');
const { nowUtc, startOfUtcDay, endOfUtcDay } = require('../../utils/time');
const { AppError } = require('../../utils/errors');

const buildRejectedFingerprint = (watchedSymbol, status) => (
  `${watchedSymbol.strategy_code}|${watchedSymbol.symbol}|${watchedSymbol.timeframe}|${status}|${nowUtc().toISOString()}`
);

const buildSetupInsertPayload = ({ watchedSymbol, candidate, ruleEvaluation, riskPlan }) => ({
  strategyId: watchedSymbol.strategy_id,
  symbol: watchedSymbol.symbol,
  timeframe: watchedSymbol.timeframe,
  setupFingerprint: candidate.setupFingerprint || buildRejectedFingerprint(watchedSymbol, ruleEvaluation.status),
  marketDirection: candidate.marketDirection || 'unknown',
  status: ruleEvaluation.status,
  borderline: ruleEvaluation.status === 'borderline',
  decisionSource: decisionSources.RULES,
  entryPrice: candidate.entryPrice ?? null,
  stopLoss: candidate.stopLoss ?? null,
  takeProfit: candidate.takeProfit ?? null,
  riskRewardRatio: candidate.riskRewardRatio ?? null,
  spreadPoints: candidate.spreadPoints ?? null,
  atrPoints: candidate.atrPoints ?? null,
  trendStrengthScore: candidate.trendStrengthScore ?? null,
  confirmationType: candidate.confirmationType ?? null,
  setupReason: candidate.setupReason || (ruleEvaluation.hardRejects[0]?.message ?? 'Rule rejection'),
  contextJson: {
    ...(candidate.contextJson || {}),
    session: ruleEvaluation.session,
    notes: candidate.notes || null,
    ruleEvaluation,
    riskPlan,
    distanceToResistancePoints: candidate.distanceToResistancePoints ?? null,
    distanceToSupportPoints: candidate.distanceToSupportPoints ?? null,
    borderlineFlags: ruleEvaluation.borderlineFlags,
    candidateValid: Boolean(candidate.valid),
  },
  aiCalled: false,
  detectedAt: nowUtc().toISOString(),
  expiresAt: candidate.expiresAt ?? null,
});

const buildAiPayload = (setupRow, candidate, ruleEvaluation) => ({
  id: setupRow.id,
  setupFingerprint: setupRow.setup_fingerprint,
  symbol: setupRow.symbol,
  timeframe: setupRow.timeframe,
  status: setupRow.status,
  borderline: setupRow.borderline,
  marketDirection: candidate.marketDirection,
  entryPrice: candidate.entryPrice,
  stopLoss: candidate.stopLoss,
  takeProfit: candidate.takeProfit,
  riskRewardRatio: candidate.riskRewardRatio,
  spreadPoints: candidate.spreadPoints,
  atrPoints: candidate.atrPoints,
  session: ruleEvaluation.session,
  trendStrengthScore: candidate.trendStrengthScore,
  confirmationType: candidate.confirmationType,
  distanceToResistancePoints: candidate.distanceToResistancePoints,
  distanceToSupportPoints: candidate.distanceToSupportPoints,
  borderlineFlags: ruleEvaluation.borderlineFlags,
  notes: candidate.notes,
});

const scanSingleMarket = async (watchedSymbol) => {
  const strategy = getStrategy(watchedSymbol.strategy_code);
  if (!strategy) {
    throw new AppError('STRATEGY_NOT_IMPLEMENTED', `Strategy not implemented: ${watchedSymbol.strategy_code}`, 500);
  }

  const [symbolInfo, candlesResponse, account, openPositions] = await Promise.all([
    mt5Client.getSymbol(watchedSymbol.symbol),
    mt5Client.getCandles(watchedSymbol.symbol, watchedSymbol.timeframe, 300),
    accountService.fetchAccount(),
    mt5Client.getPositions(),
  ]);

  const todayStart = startOfUtcDay();
  const todayEnd = endOfUtcDay();
  const [closureRows, dailyTradeCount] = await Promise.all([
    repository.getTodaysClosureStats(null, todayStart.toISOString(), todayEnd.toISOString()),
    repository.getTodaysTradeCount(null, todayStart.toISOString(), todayEnd.toISOString()),
  ]);

  const candidate = strategy({
    symbol: watchedSymbol.symbol,
    timeframe: watchedSymbol.timeframe,
    candles: candlesResponse.candles,
    symbolInfo,
  });
  candidate.spreadPoints = Number(symbolInfo.spread || 0);

  const riskPlan = candidate.valid
    ? riskService.calculateRiskPlan({ account, symbolInfo, candidate, dailyTradeCount })
    : { valid: false, errors: [] };

  const ruleEvaluation = evaluateRules({
    watchedSymbol,
    account,
    symbolInfo,
    openPositions,
    closureRows,
    candidate,
    riskPlan,
  });

  if (ruleEvaluation.status === 'rejected' && !env.storeRejectedSetups) {
    return {
      symbol: watchedSymbol.symbol,
      timeframe: watchedSymbol.timeframe,
      status: 'rejected_not_stored',
      hardRejects: ruleEvaluation.hardRejects,
    };
  }

  let setupRow = await repository.insertTradeSetup(null, buildSetupInsertPayload({ watchedSymbol, candidate, ruleEvaluation, riskPlan }));

  if (ruleEvaluation.status === 'rejected') {
    return {
      symbol: watchedSymbol.symbol,
      timeframe: watchedSymbol.timeframe,
      status: setupRow.status,
      setupId: setupRow.id,
      hardRejects: ruleEvaluation.hardRejects,
    };
  }

  await telegramService.sendMessage([
    'SETUP DETECTED',
    `Strategy: ${watchedSymbol.strategy_code}`,
    `Symbol: ${watchedSymbol.symbol}`,
    `TF: ${watchedSymbol.timeframe}`,
    `Status: ${setupRow.status}`,
    `RR: ${Number(candidate.riskRewardRatio).toFixed(2)}`,
  ].join('\n'));

  let aiResult = { called: false, passed: !env.openAiEnabled };
  if (env.openAiEnabled) {
    aiResult = await aiService.reviewSetup(setupRow, buildAiPayload(setupRow, candidate, ruleEvaluation));
    const mergedContext = {
      ...(setupRow.context_json || {}),
      aiResult,
    };

    if (aiResult.called && aiResult.passed) {
      setupRow = await repository.updateTradeSetup(null, setupRow.id, {
        status: 'validated',
        borderline: false,
        decisionSource: decisionSources.RULES_AND_AI,
        setupReason: aiResult.summary || candidate.setupReason,
        contextJson: mergedContext,
        aiCalled: true,
      });
    } else if (aiResult.called && !aiResult.passed) {
      setupRow = await repository.updateTradeSetup(null, setupRow.id, {
        status: 'ai_rejected',
        decisionSource: decisionSources.RULES_AND_AI,
        contextJson: mergedContext,
        aiCalled: true,
      });
      await telegramService.sendMessage([
        'SETUP REJECTED BY AI',
        `Symbol: ${watchedSymbol.symbol}`,
        `TF: ${watchedSymbol.timeframe}`,
        `Setup ID: ${setupRow.id}`,
        `Reason: ${aiResult.summary || aiResult.error || aiResult.skippedReason}`,
      ].join('\n'));
    } else {
      setupRow = await repository.updateTradeSetup(null, setupRow.id, {
        contextJson: mergedContext,
      });
    }
  }

  if (setupRow.status !== 'validated') {
    return {
      symbol: watchedSymbol.symbol,
      timeframe: watchedSymbol.timeframe,
      status: setupRow.status,
      setupId: setupRow.id,
      execution: 'skipped_not_validated',
    };
  }

  if (!require('../../config/runtime').getRuntimeState().autoExecutionEnabled) {
    return {
      symbol: watchedSymbol.symbol,
      timeframe: watchedSymbol.timeframe,
      status: setupRow.status,
      setupId: setupRow.id,
      autoExecution: 'disabled',
    };
  }

  const execution = await tradesService.executeSetup(setupRow.id, {
    manual: false,
    aiResult,
  });

  return {
    symbol: watchedSymbol.symbol,
    timeframe: watchedSymbol.timeframe,
    status: execution.executed ? 'executed' : setupRow.status,
    setupId: setupRow.id,
    execution,
  };
};

const scanMarkets = async () => {
  await db.isHealthy();
  let mt5Health;
  try {
    mt5Health = await mt5Client.health();
  } catch (error) {
    await telegramService.sendMessage(`Operational alert: MT5 service unreachable. Scan aborted. ${error.message}`);
    throw error;
  }
  if (!mt5Health.mt5_initialized) {
    await telegramService.sendMessage('Operational alert: MT5 service is up but terminal is not initialized. Scan aborted.');
    throw new AppError('MT5_NOT_INITIALIZED', 'MT5 terminal not initialized', 503);
  }

  const watchedSymbols = await repository.getActiveWatchedSymbols(null);
  const results = [];
  for (const watchedSymbol of watchedSymbols) {
    try {
      results.push(await scanSingleMarket(watchedSymbol));
    } catch (error) {
      await logsService.writeLog('error', 'Market scan failed for symbol', {
        symbol: watchedSymbol.symbol,
        timeframe: watchedSymbol.timeframe,
        error: error.message,
      }, serviceNames.JOBS);
      results.push({
        symbol: watchedSymbol.symbol,
        timeframe: watchedSymbol.timeframe,
        error: error.message,
      });
    }
  }
  return results;
};

module.exports = {
  scanMarkets,
  scanSingleMarket,
};


