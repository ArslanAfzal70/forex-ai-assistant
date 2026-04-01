const db = require('../../config/db');
const env = require('../../config/env');
const repository = require('../../db/queries/repository');
const mt5Client = require('../mt5/mt5.client');
const aiService = require('../ai/ai.service');
const riskService = require('../risk/risk.service');
const tradesService = require('../trades/trades.service');
const accountService = require('../account/account.service');
const telegramService = require('../telegram/telegram.service');
const logsService = require('../logs/logs.service');
const { evaluateRules, evaluateSetupFreshness } = require('../rules/rules.engine');
const { getStrategy } = require('../strategies');
const { buildSetupFeatures } = require('../learning/featureBuilder');
const { decisionSources, serviceNames, setupStatuses } = require('../../utils/enums');
const { nowUtc, startOfUtcDay, endOfUtcDay } = require('../../utils/time');
const { resolveStrategyParameters } = require('../../utils/strategyParams');
const { AppError } = require('../../utils/errors');

const buildRejectedFingerprint = (watchedSymbol, status) => `${watchedSymbol.strategy_code}|${watchedSymbol.symbol}|${watchedSymbol.timeframe}|${status}|${nowUtc().toISOString()}`;
const mergeContext = (current, patch) => ({ ...(current || {}), ...(patch || {}) });

const buildSetupInsertPayload = ({ watchedSymbol, candidate, ruleEvaluation, riskPlan, parameterSetVersion, strategyParameters }) => ({
  strategyId: watchedSymbol.strategy_id,
  symbol: watchedSymbol.symbol,
  timeframe: watchedSymbol.timeframe,
  setupFingerprint: candidate.setupFingerprint || buildRejectedFingerprint(watchedSymbol, ruleEvaluation.status),
  marketDirection: candidate.marketDirection || 'unknown',
  status: ruleEvaluation.status,
  rejectionStage: ruleEvaluation.rejectionStage,
  borderline: ruleEvaluation.status === 'borderline',
  decisionSource: decisionSources.RULES,
  rulesVersion: watchedSymbol.active_rules_version || env.activeRulesVersion,
  parameterSetVersion: parameterSetVersion || watchedSymbol.active_parameter_set_version || env.activeParameterSetVersion,
  modelVersion: watchedSymbol.active_model_version || env.activeModelVersion,
  featureSchemaVersion: env.featureSchemaVersion,
  entryPrice: candidate.entryPrice ?? null,
  stopLoss: candidate.stopLoss ?? null,
  takeProfit: candidate.takeProfit ?? null,
  riskRewardRatio: candidate.riskRewardRatio ?? null,
  spreadPoints: candidate.spreadPoints ?? null,
  atrPoints: candidate.atrPoints ?? null,
  trendStrengthScore: candidate.trendStrengthScore ?? null,
  confirmationType: candidate.confirmationType ?? null,
  setupReason: candidate.setupReason || ruleEvaluation.hardRejects[0]?.detail || 'Rule evaluation',
  contextJson: {
    ...(candidate.contextJson || {}),
    session: ruleEvaluation.session,
    notes: candidate.notes || null,
    ruleEvaluation,
    riskPlan,
    borderlineFlags: ruleEvaluation.borderlineFlags,
    parameters: strategyParameters,
  },
  aiCalled: false,
  detectedAt: nowUtc().toISOString(),
  expiresAt: candidate.expiresAt ?? null,
});

const buildAiPayload = (setupRow, candidate, ruleEvaluation) => ({
  id: setupRow.id,
  symbol: setupRow.symbol,
  timeframe: setupRow.timeframe,
  trendDirection: candidate.trendDirection,
  trendQuality: candidate.contextJson?.quality?.trendQuality,
  entryPrice: candidate.entryPrice,
  stopLoss: candidate.stopLoss,
  takeProfit: candidate.takeProfit,
  riskRewardRatio: candidate.riskRewardRatio,
  effectiveRiskRewardRatio: candidate.effectiveRiskRewardRatio,
  spreadPoints: candidate.spreadPoints,
  atrPoints: candidate.atrPoints,
  session: ruleEvaluation.session,
  trendStrengthScore: candidate.trendStrengthScore,
  confirmationType: candidate.confirmationType,
  confirmationQuality: candidate.confirmationQuality,
  confirmationStrengthScore: candidate.confirmationStrengthScore,
  distanceToResistancePoints: candidate.distanceToResistancePoints,
  distanceToSupportPoints: candidate.distanceToSupportPoints,
  effectiveTpRoomPoints: candidate.effectiveTpRoomPoints,
  nearbyStructureLimitsTp: candidate.nearbyStructureLimitsTp,
  borderlineFlags: ruleEvaluation.borderlineFlags.map((flag) => flag.code),
  notes: candidate.notes,
});

const persistSetupAudit = async ({ watchedSymbol, candidate, ruleEvaluation, riskPlan, marketState, parameterSetVersion, strategyParameters }) => db.withTransaction(async (client) => {
  const setupRow = await repository.insertTradeSetup(client, buildSetupInsertPayload({ watchedSymbol, candidate, ruleEvaluation, riskPlan, parameterSetVersion, strategyParameters }));
  const featurePayload = buildSetupFeatures({
    candidate,
    ruleEvaluation,
    marketState: {
      symbolInfo: marketState.symbolInfo,
      account: marketState.account,
      config: {
        maxAtrPoints: strategyParameters.maxAtrPoints,
        minAtrPoints: strategyParameters.minAtrPoints,
        maxSpreadPoints: strategyParameters.maxSpreadPoints,
      },
    },
  });
  await repository.upsertTradeSetupFeatures(client, { setupId: setupRow.id, ...featurePayload });
  await repository.replaceTradeSetupRejectionReasons(client, setupRow.id, ruleEvaluation.hardRejects);
  if (env.storeMarketSnapshots) {
    await repository.upsertMarketSnapshot(client, {
      setupId: setupRow.id,
      symbol: watchedSymbol.symbol,
      timeframe: watchedSymbol.timeframe,
      snapshotTime: nowUtc().toISOString(),
      lastPrice: candidate.entryPrice ?? null,
      bid: marketState.symbolInfo.bid,
      ask: marketState.symbolInfo.ask,
      spreadPoints: marketState.symbolInfo.spread,
      candlesJson: marketState.candles,
      indicatorsJson: candidate.contextJson?.indicators || null,
      structureJson: candidate.contextJson?.structure || null,
      symbolInfoJson: marketState.symbolInfo,
      accountStateJson: marketState.account,
    });
  }
  return setupRow;
});

const maybeSendRiskWarning = async (watchedSymbol, ruleEvaluation) => {
  const riskReasons = ruleEvaluation.hardRejects.filter((reason) => ['account_safety', 'risk'].includes(reason.group));
  if (!riskReasons.length) {
    return;
  }
  await telegramService.sendMessage(telegramService.formatRiskWarning({ symbol: watchedSymbol.symbol, timeframe: watchedSymbol.timeframe, reasons: riskReasons }));
};

const finalizeSetupAfterAi = async (setupRow, aiDecision) => {
  const mergedContext = mergeContext(setupRow.context_json, { aiDecision });
  if (!aiDecision.called) {
    return repository.updateTradeSetup(null, setupRow.id, { contextJson: mergedContext });
  }
  if (aiDecision.passed) {
    return repository.updateTradeSetup(null, setupRow.id, {
      status: setupStatuses.VALIDATED,
      borderline: false,
      decisionSource: decisionSources.RULES_AND_AI,
      setupReason: aiDecision.summary || setupRow.setup_reason,
      aiCalled: true,
      contextJson: mergedContext,
    });
  }
  return repository.updateTradeSetup(null, setupRow.id, {
    status: setupStatuses.AI_REJECTED,
    decisionSource: decisionSources.RULES_AND_AI,
    aiCalled: true,
    contextJson: mergedContext,
  });
};

const scanSingleMarket = async (watchedSymbol) => {
  const strategy = getStrategy(watchedSymbol.strategy_code);
  if (!strategy) {
    throw new AppError('STRATEGY_NOT_IMPLEMENTED', `Strategy not implemented: ${watchedSymbol.strategy_code}`, 500);
  }

  const [symbolInfo, candlesResponse, account, openPositions] = await Promise.all([
    mt5Client.getSymbol(watchedSymbol.symbol),
    mt5Client.getCandles(watchedSymbol.symbol, watchedSymbol.timeframe, env.scanCandleCount),
    accountService.fetchAccount(),
    mt5Client.getPositions(),
  ]);

  const todayStart = startOfUtcDay();
  const todayEnd = endOfUtcDay();
  const [closureRows, dailyTradeCount] = await Promise.all([
    repository.getTodaysClosureStats(null, todayStart.toISOString(), todayEnd.toISOString()),
    repository.getTodaysTradeCount(null, todayStart.toISOString(), todayEnd.toISOString()),
  ]);

  const parameterSet = await repository.getApplicableParameterSet(null, watchedSymbol.strategy_id, watchedSymbol.symbol, watchedSymbol.timeframe);
  const strategyParameters = resolveStrategyParameters(parameterSet?.params_json || {});
  const candidate = strategy({
    symbol: watchedSymbol.symbol,
    timeframe: watchedSymbol.timeframe,
    candles: candlesResponse.candles,
    symbolInfo,
    parameters: strategyParameters,
  });
  candidate.spreadPoints = Number(symbolInfo.spread || 0);

  const riskPlan = candidate.valid ? riskService.calculateRiskPlan({ account, symbolInfo, candidate, dailyTradeCount }) : { valid: false, errors: [] };
  const ruleEvaluation = evaluateRules({ watchedSymbol, account, symbolInfo, openPositions, closureRows, candidate, riskPlan, dailyTradeCount, parameters: strategyParameters });
  const setupRow = await persistSetupAudit({ watchedSymbol, candidate, ruleEvaluation, riskPlan, marketState: { symbolInfo, account, candles: candlesResponse.candles }, parameterSetVersion: parameterSet?.parameter_set_version, strategyParameters });

  if (ruleEvaluation.status === setupStatuses.REJECTED) {
    await maybeSendRiskWarning(watchedSymbol, ruleEvaluation);
    return { symbol: watchedSymbol.symbol, timeframe: watchedSymbol.timeframe, status: setupRow.status, setupId: setupRow.id, hardRejects: ruleEvaluation.hardRejects };
  }

  const aiDecision = await aiService.reviewSetup(setupRow, buildAiPayload(setupRow, candidate, ruleEvaluation));
  const updatedSetup = await finalizeSetupAfterAi(setupRow, aiDecision);

  await telegramService.sendMessage(telegramService.formatSetupDetected({ setup: updatedSetup, borderlineFlags: ruleEvaluation.borderlineFlags, riskPlan, aiDecision }));

  if (updatedSetup.status !== setupStatuses.VALIDATED) {
    return { symbol: watchedSymbol.symbol, timeframe: watchedSymbol.timeframe, status: updatedSetup.status, setupId: updatedSetup.id, execution: 'not_actionable' };
  }
  if (!require('../../config/runtime').getRuntimeState().autoExecutionEnabled) {
    return { symbol: watchedSymbol.symbol, timeframe: watchedSymbol.timeframe, status: updatedSetup.status, setupId: updatedSetup.id, execution: 'auto_execution_disabled' };
  }

  const execution = await tradesService.executeSetup(updatedSetup.id, { manual: false, aiDecision });
  return { symbol: watchedSymbol.symbol, timeframe: watchedSymbol.timeframe, status: execution.setupStatus || (execution.executed ? setupStatuses.EXECUTED : updatedSetup.status), setupId: updatedSetup.id, execution };
};

const expireActionableSetups = async () => {
  const actionable = await repository.getActionableTradeSetups(null, [setupStatuses.VALIDATED, setupStatuses.BORDERLINE]);
  for (const setup of actionable) {
    try {
      const symbolInfo = await mt5Client.getSymbol(setup.symbol);
      const freshness = evaluateSetupFreshness({ setup, symbolInfo });
      if (!freshness.passed) {
        await repository.updateTradeSetup(null, setup.id, {
          status: setupStatuses.EXPIRED,
          contextJson: mergeContext(setup.context_json, { expiryCheck: freshness, expiredAt: nowUtc().toISOString() }),
        });
      }
    } catch (error) {
      await logsService.writeLog('warn', 'Failed to revalidate actionable setup', { setupId: setup.id, error: error.message }, serviceNames.JOBS);
    }
  }
};

const scanMarkets = async () => {
  await db.isHealthy();
  const mt5Health = await mt5Client.health();
  if (!mt5Health.mt5_initialized) {
    await telegramService.sendMessage('Operational alert: MT5 terminal is not initialized. Scan aborted.');
    throw new AppError('MT5_NOT_INITIALIZED', 'MT5 terminal not initialized', 503);
  }
  await expireActionableSetups();

  const watchedSymbols = await repository.getActiveWatchedSymbols(null);
  const results = [];
  for (const watchedSymbol of watchedSymbols) {
    try {
      results.push(await scanSingleMarket(watchedSymbol));
    } catch (error) {
      await logsService.writeLog('error', 'Market scan failed for symbol', { symbol: watchedSymbol.symbol, timeframe: watchedSymbol.timeframe, error: error.message }, serviceNames.JOBS);
      results.push({ symbol: watchedSymbol.symbol, timeframe: watchedSymbol.timeframe, error: error.message });
    }
  }
  return results;
};

module.exports = { scanMarkets, scanSingleMarket, expireActionableSetups };






