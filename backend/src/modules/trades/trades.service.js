const env = require('../../config/env');
const runtime = require('../../config/runtime');
const repository = require('../../db/queries/repository');
const mt5Client = require('../mt5/mt5.client');
const riskService = require('../risk/risk.service');
const { evaluateFinalExecutionGate } = require('../rules/rules.engine');
const accountService = require('../account/account.service');
const telegramService = require('../telegram/telegram.service');
const logsService = require('../logs/logs.service');
const { AppError } = require('../../utils/errors');
const { orderStatuses, setupStatuses, serviceNames } = require('../../utils/enums');
const { nowUtc } = require('../../utils/time');

const normalizeSetupRow = (row) => ({
  ...row,
  marketDirection: row.market_direction,
  entryPrice: Number(row.entry_price),
  stopLoss: Number(row.stop_loss),
  takeProfit: Number(row.take_profit),
  riskRewardRatio: Number(row.risk_reward_ratio),
  spreadPoints: Number(row.spread_points),
  atrPoints: Number(row.atr_points),
  trendStrengthScore: Number(row.trend_strength_score),
  confirmationType: row.confirmation_type,
  setupReason: row.setup_reason,
});

const sideFromSetup = (setup) => (setup.market_direction || setup.marketDirection) === 'bullish' ? 'buy' : 'sell';

const buildOrderPayload = (setup, symbolInfo, riskPlan) => ({
  symbol: setup.symbol,
  side: sideFromSetup(setup),
  volume: riskPlan.lotSize,
  stop_loss: Number(setup.stop_loss || setup.stopLoss),
  take_profit: Number(setup.take_profit || setup.takeProfit),
  deviation_points: env.orderDeviationPoints,
  magic_number: env.orderMagicNumber,
  comment: `trend_pullback_v1 setup ${setup.id}`,
  requestedEntry: sideFromSetup(setup) === 'buy' ? Number(symbolInfo.ask) : Number(symbolInfo.bid),
});

const getOpenPositions = async () => repository.getOpenTradePositions(null);
const getClosedTrades = async () => repository.getClosedTrades(null, 100);

const executeSetup = async (setupId, options = {}) => {
  const isManual = Boolean(options.manual);
  if (isManual && !env.allowManualExecutionApi) {
    throw new AppError('MANUAL_EXECUTION_DISABLED', 'Manual execution API is disabled', 403);
  }

  const rawSetup = await repository.getTradeSetupById(null, setupId);
  if (!rawSetup) {
    throw new AppError('SETUP_NOT_FOUND', 'Requested setup was not found', 404);
  }
  const setup = normalizeSetupRow(rawSetup);
  const account = await accountService.fetchAccount();
  const symbolInfo = await mt5Client.getSymbol(setup.symbol);
  const dailyTradeCount = await repository.getTodaysTradeCount(null, new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString(), new Date(new Date().setUTCHours(23, 59, 59, 999)).toISOString());
  const riskPlan = riskService.calculateRiskPlan({
    account,
    symbolInfo,
    candidate: setup,
    dailyTradeCount,
  });
  const orderPayload = buildOrderPayload(setup, symbolInfo, riskPlan);
  const duplicateOrderCount = await repository.countSubmittedOrdersForSetup(null, setup.id);
  const finalGate = evaluateFinalExecutionGate({
    setup,
    account,
    aiResult: options.aiResult || { passed: !env.openAiEnabled },
    riskPlan,
    duplicateOrderCount,
    orderPayload,
    isManual,
  });

  if (!finalGate.passed) {
    await repository.updateTradeSetup(null, setup.id, {
      status: setupStatuses.EXECUTION_REJECTED,
      decisionSource: setup.decision_source,
      contextJson: {
        ...(setup.context_json || {}),
        finalExecutionGate: finalGate,
      },
    });
    return { executed: false, reasons: finalGate.reasons };
  }

  const orderRecord = await repository.insertTradeOrder(null, {
    setupId: setup.id,
    requestedSide: orderPayload.side,
    requestedVolume: orderPayload.volume,
    requestedEntry: orderPayload.requestedEntry,
    requestedStopLoss: orderPayload.stop_loss,
    requestedTakeProfit: orderPayload.take_profit,
    deviationPoints: orderPayload.deviation_points,
    magicNumber: orderPayload.magic_number,
    requestPayloadJson: orderPayload,
    brokerResponseJson: null,
    mt5OrderTicket: null,
    orderStatus: orderStatuses.PENDING,
    submittedAt: null,
  });

  const brokerResponse = await mt5Client.placeMarketOrder(orderPayload);
  if (!brokerResponse.success) {
    await repository.updateTradeOrder(null, orderRecord.id, {
      brokerResponseJson: brokerResponse,
      mt5OrderTicket: brokerResponse.mt5_order_ticket || null,
      orderStatus: orderStatuses.FAILED,
      submittedAt: nowUtc().toISOString(),
    });
    await repository.updateTradeSetup(null, setup.id, {
      status: setupStatuses.ORDER_FAILED,
      contextJson: {
        ...(setup.context_json || {}),
        brokerResponse,
      },
    });
    await telegramService.sendMessage([
      'TRADE EXECUTION FAILED',
      `Symbol: ${setup.symbol}`,
      `Setup ID: ${setup.id}`,
      `Message: ${brokerResponse.message}`,
    ].join('\n'));
    return { executed: false, brokerResponse };
  }

  await repository.updateTradeOrder(null, orderRecord.id, {
    brokerResponseJson: brokerResponse,
    mt5OrderTicket: brokerResponse.mt5_order_ticket || null,
    orderStatus: orderStatuses.SUBMITTED,
    submittedAt: nowUtc().toISOString(),
  });

  const currentPositions = await mt5Client.getPositions();
  const matchedPosition = currentPositions.find((position) => (
    Number(position.ticket) === Number(brokerResponse.mt5_position_ticket) ||
    (position.symbol === setup.symbol && position.side === orderPayload.side && Number(position.volume) === Number(orderPayload.volume))
  ));

  if (matchedPosition) {
    await repository.upsertTradePosition(null, {
      setupId: setup.id,
      mt5PositionTicket: Number(matchedPosition.ticket),
      symbol: matchedPosition.symbol,
      side: matchedPosition.side,
      volume: Number(matchedPosition.volume),
      openPrice: Number(matchedPosition.price_open),
      stopLoss: Number(matchedPosition.stop_loss || setup.stopLoss),
      takeProfit: Number(matchedPosition.take_profit || setup.takeProfit),
      currentProfit: Number(matchedPosition.profit || 0),
      openedAt: matchedPosition.time,
      positionStatus: 'open',
      rawPositionJson: matchedPosition.raw,
    });
  }

  const updatedSetup = await repository.updateTradeSetup(null, setup.id, {
    status: setupStatuses.EXECUTED,
    contextJson: {
      ...(setup.context_json || {}),
      brokerResponse,
      finalExecutionGate: finalGate,
    },
  });

  await telegramService.sendMessage(telegramService.formatTradeExecuted({
    setup: updatedSetup,
    aiDecision: options.aiResult || null,
  }));
  await logsService.writeLog('info', 'Trade executed', { setupId: setup.id, brokerResponse }, serviceNames.BACKEND);

  return {
    executed: true,
    setup: updatedSetup,
    brokerResponse,
  };
};

const syncPositions = async () => {
  const positions = await mt5Client.getPositions();
  const synced = [];
  for (const position of positions) {
    const setupId = await repository.resolveSetupIdByPositionTicket(null, Number(position.ticket));
    synced.push(await repository.upsertTradePosition(null, {
      setupId,
      mt5PositionTicket: Number(position.ticket),
      symbol: position.symbol,
      side: position.side,
      volume: Number(position.volume),
      openPrice: Number(position.price_open),
      stopLoss: Number(position.stop_loss || 0) || null,
      takeProfit: Number(position.take_profit || 0) || null,
      currentProfit: Number(position.profit || 0),
      openedAt: position.time,
      positionStatus: 'open',
      rawPositionJson: position.raw,
    }));
  }
  return synced;
};

const syncHistory = async () => {
  const to = nowUtc();
  const from = new Date(to.getTime() - (7 * 24 * 60 * 60 * 1000));
  const deals = await mt5Client.getDealHistory(from.toISOString(), to.toISOString());
  const syncedClosures = [];

  for (const deal of deals) {
    if (!deal.position_id || Number(deal.entry) === 0) {
      continue;
    }

    const position = await repository.getTradePositionByTicket(null, Number(deal.position_id));
    if (!position) {
      continue;
    }

    const alreadyClosed = position.position_status === 'closed';
    const pnlAmount = Number(deal.profit || 0) + Number(deal.commission || 0) + Number(deal.swap || 0) + Number(deal.fee || 0);
    const riskDistance = Math.abs(Number(position.open_price) - Number(position.stop_loss || position.open_price));
    const realizedRiskReward = riskDistance > 0 ? Math.abs(Number(deal.price) - Number(position.open_price)) / riskDistance : null;
    const pnlPercent = Math.abs(Number(position.open_price) * Number(position.volume)) > 0
      ? (pnlAmount / Math.abs(Number(position.open_price) * Number(position.volume))) * 100
      : null;
    const outcome = pnlAmount > 0 ? 'win' : pnlAmount < 0 ? 'loss' : 'breakeven';

    const closure = await repository.insertTradeClosure(null, {
      positionId: position.id,
      mt5DealTicket: Number(deal.ticket),
      closePrice: Number(deal.price),
      outcome,
      closeReason: 'history_sync',
      pnlAmount,
      pnlPercent,
      realizedRiskReward,
      feesAmount: Number(deal.fee || 0) + Number(deal.commission || 0) + Number(deal.swap || 0),
      closedAt: deal.time,
      rawClosureJson: deal.raw,
    });

    await repository.markTradePositionClosed(null, position.id);
    syncedClosures.push(closure);

    if (!alreadyClosed) {
      await telegramService.sendMessage(telegramService.formatTradeClosed({
        symbol: position.symbol,
        outcome,
        pnlAmount,
        realizedRiskReward,
        closedAt: deal.time,
      }));
    }
  }

  return syncedClosures;
};

module.exports = {
  getOpenPositions,
  getClosedTrades,
  executeSetup,
  syncPositions,
  syncHistory,
};
