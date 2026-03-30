const env = require('../../config/env');
const repository = require('../../db/queries/repository');
const mt5Client = require('../mt5/mt5.client');
const riskService = require('../risk/risk.service');
const accountService = require('../account/account.service');
const telegramService = require('../telegram/telegram.service');
const logsService = require('../logs/logs.service');
const { buildOutcomeFeatures } = require('../learning/labeler');
const { evaluateFinalExecutionGate, evaluateSetupFreshness } = require('../rules/rules.engine');
const { AppError } = require('../../utils/errors');
const { orderStatuses, positionStatuses, serviceNames, setupStatuses } = require('../../utils/enums');
const { nowUtc } = require('../../utils/time');

const mergeContext = (current, patch) => ({ ...(current || {}), ...(patch || {}) });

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

const buildAiExecutionState = async (setup, providedAiDecision = null) => {
  if (providedAiDecision) {
    return providedAiDecision;
  }
  const latestAi = await repository.getLatestAiDecisionForSetup(null, setup.id);
  if (!latestAi) {
    return { called: false, passed: true, requiredForExecution: false };
  }
  const output = latestAi.output_json || {};
  const passed = Boolean(output.should_execute) && Number(latestAi.confidence_score || 0) >= env.aiMinConfidenceToExecute;
  return {
    called: true,
    passed,
    requiredForExecution: true,
    confidenceScore: Number(latestAi.confidence_score || 0),
  };
};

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
  const [account, symbolInfo, openPositions] = await Promise.all([
    accountService.fetchAccount(),
    mt5Client.getSymbol(setup.symbol),
    mt5Client.getPositions(),
  ]);

  const dailyTradeCount = await repository.getTodaysTradeCount(
    null,
    new Date(new Date().setUTCHours(0, 0, 0, 0)).toISOString(),
    new Date(new Date().setUTCHours(23, 59, 59, 999)).toISOString(),
  );
  const riskPlan = riskService.calculateRiskPlan({ account, symbolInfo, candidate: setup, dailyTradeCount });
  const freshness = evaluateSetupFreshness({ setup, symbolInfo });
  if (openPositions.some((position) => position.symbol === setup.symbol && position.side === sideFromSetup(setup))) {
    freshness.passed = false;
    freshness.reasons.push({ code: 'DUPLICATE_SAME_DIRECTION_POSITION', message: 'Open position in same direction already exists' });
  }
  if (!env.hedgingEnabled && openPositions.some((position) => position.symbol === setup.symbol && position.side !== sideFromSetup(setup))) {
    freshness.passed = false;
    freshness.reasons.push({ code: 'HEDGING_DISABLED', message: 'Opposite position exists while hedging is disabled' });
  }

  const aiDecision = await buildAiExecutionState(setup, options.aiDecision);
  const orderPayload = buildOrderPayload(setup, symbolInfo, riskPlan);
  const duplicateOrderCount = await repository.countSubmittedOrdersForSetup(null, setup.id);
  const finalGate = evaluateFinalExecutionGate({
    setup,
    account,
    aiDecision,
    riskPlan,
    duplicateOrderCount,
    orderPayload,
    isManual,
    freshness,
  });

  if (!finalGate.passed) {
    const nextStatus = finalGate.reasons.some((reason) => reason.code === 'SETUP_EXPIRED') ? setupStatuses.EXPIRED : setupStatuses.EXECUTION_REJECTED;
    await repository.updateTradeSetup(null, setup.id, {
      status: nextStatus,
      contextJson: mergeContext(setup.context_json, { finalExecutionGate: finalGate }),
    });
    return { executed: false, setupStatus: nextStatus, reasons: finalGate.reasons };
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
    mt5OrderTicket: null,
    orderStatus: orderStatuses.PENDING,
  });

  let brokerResponse;
  try {
    brokerResponse = await mt5Client.placeMarketOrder(orderPayload);
  } catch (error) {
    const payload = error.metadata?.payload || { error: error.message };
    await repository.updateTradeOrder(null, orderRecord.id, {
      brokerResponseJson: payload,
      orderStatus: orderStatuses.FAILED,
      submittedAt: nowUtc().toISOString(),
      executionErrorCode: error.code,
      executionErrorMessage: error.message,
      lastReconciledAt: nowUtc().toISOString(),
    });
    await repository.updateTradeSetup(null, setup.id, {
      status: setupStatuses.ORDER_FAILED,
      contextJson: mergeContext(setup.context_json, { brokerResponse: payload, finalExecutionGate: finalGate }),
    });
    await telegramService.sendMessage(telegramService.formatExecutionFailure({ setup, reason: error.message, brokerPayload: payload }));
    await logsService.writeLog('error', 'Order placement failed', { setupId: setup.id, error: error.message, payload }, serviceNames.BACKEND);
    return { executed: false, setupStatus: setupStatuses.ORDER_FAILED, brokerResponse: payload };
  }

  if (!brokerResponse.success) {
    await repository.updateTradeOrder(null, orderRecord.id, {
      brokerResponseJson: brokerResponse,
      mt5OrderTicket: brokerResponse.mt5_order_ticket || null,
      orderStatus: orderStatuses.FAILED,
      submittedAt: nowUtc().toISOString(),
      executionErrorCode: 'BROKER_ORDER_REJECTED',
      executionErrorMessage: brokerResponse.message,
      lastReconciledAt: nowUtc().toISOString(),
    });
    await repository.updateTradeSetup(null, setup.id, {
      status: setupStatuses.ORDER_FAILED,
      contextJson: mergeContext(setup.context_json, { brokerResponse, finalExecutionGate: finalGate }),
    });
    await telegramService.sendMessage(telegramService.formatExecutionFailure({ setup, reason: brokerResponse.message, brokerPayload: brokerResponse }));
    return { executed: false, setupStatus: setupStatuses.ORDER_FAILED, brokerResponse };
  }

  await repository.updateTradeOrder(null, orderRecord.id, {
    brokerResponseJson: brokerResponse,
    mt5OrderTicket: brokerResponse.mt5_order_ticket || null,
    orderStatus: orderStatuses.SUBMITTED,
    submittedAt: nowUtc().toISOString(),
    lastReconciledAt: nowUtc().toISOString(),
  });

  const currentPositions = await mt5Client.getPositions();
  const matchedPosition = currentPositions.find((position) => Number(position.ticket) === Number(brokerResponse.mt5_position_ticket || 0));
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
      positionStatus: positionStatuses.OPEN,
      rawPositionJson: matchedPosition.raw,
    });
  }

  const updatedSetup = await repository.updateTradeSetup(null, setup.id, {
    status: setupStatuses.EXECUTED,
    contextJson: mergeContext(setup.context_json, { brokerResponse, finalExecutionGate: finalGate }),
  });

  await telegramService.sendMessage(telegramService.formatTradeExecuted({
    setup: updatedSetup,
    brokerResponse,
    aiDecision,
    riskPlan,
  }));
  await logsService.writeLog('info', 'Trade executed', { setupId: setup.id, brokerResponse }, serviceNames.BACKEND);

  return { executed: true, setupStatus: setupStatuses.EXECUTED, setup: updatedSetup, brokerResponse };
};

const syncPositions = async () => {
  const positions = await mt5Client.getPositions();
  const seenTickets = new Set();
  const synced = [];
  for (const position of positions) {
    seenTickets.add(Number(position.ticket));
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
      positionStatus: positionStatuses.OPEN,
      rawPositionJson: position.raw,
    }));
  }

  const tracked = await repository.getOpenTradePositions(null);
  for (const position of tracked) {
    if (!seenTickets.has(Number(position.mt5_position_ticket))) {
      await repository.markTradePositionStatus(null, position.id, positionStatuses.CLOSED_PENDING_HISTORY);
    }
  }
  return synced;
};

const syncHistory = async () => {
  const to = nowUtc();
  const from = new Date(to.getTime() - (env.historyLookbackDays * 24 * 60 * 60 * 1000));
  const [orders, deals] = await Promise.all([
    mt5Client.getOrderHistory(from.toISOString(), to.toISOString()),
    mt5Client.getDealHistory(from.toISOString(), to.toISOString()),
  ]);

  for (const order of orders) {
    const existingOrder = await repository.getTradeOrderByMt5OrderTicket(null, Number(order.ticket));
    if (!existingOrder) {
      continue;
    }
    await repository.updateTradeOrder(null, existingOrder.id, {
      historyOrderJson: order.raw,
      historyState: String(order.state ?? 'history_synced'),
      historyDoneAt: order.time_done || null,
      orderStatus: order.time_done ? orderStatuses.RECONCILED : existingOrder.order_status,
      lastReconciledAt: nowUtc().toISOString(),
    });
  }

  const syncedClosures = [];
  for (const deal of deals) {
    if (!deal.position_id || Number(deal.entry) === 0) {
      continue;
    }

    let position = await repository.getTradePositionByTicket(null, Number(deal.position_id));
    const setupId = position?.setup_id || await repository.resolveSetupIdByPositionTicket(null, Number(deal.position_id)) || await repository.resolveSetupIdByOrderTicket(null, Number(deal.order || 0));
    const setup = setupId ? await repository.getTradeSetupById(null, setupId) : null;

    if (!position) {
      position = await repository.upsertTradePosition(null, {
        setupId,
        mt5PositionTicket: Number(deal.position_id),
        symbol: deal.symbol,
        side: Number(deal.type) % 2 === 0 ? 'buy' : 'sell',
        volume: Number(deal.volume),
        openPrice: Number(setup?.entry_price || deal.price),
        stopLoss: Number(setup?.stop_loss || 0) || null,
        takeProfit: Number(setup?.take_profit || 0) || null,
        currentProfit: 0,
        openedAt: setup?.detected_at || deal.time,
        positionStatus: positionStatuses.CLOSED_PENDING_HISTORY,
        rawPositionJson: { synthesizedFromDeal: true, deal },
      });
    }

    const alreadyClosed = await repository.getTradeClosureByPositionId(null, position.id);
    const pnlAmount = Number(deal.profit || 0) + Number(deal.commission || 0) + Number(deal.swap || 0) + Number(deal.fee || 0);
    const riskDistance = Math.abs(Number(position.open_price) - Number(position.stop_loss || position.open_price));
    const realizedRiskReward = riskDistance > 0 ? Math.abs(Number(deal.price) - Number(position.open_price)) / riskDistance : null;
    const pnlPercent = Math.abs(Number(position.open_price) * Number(position.volume)) > 0 ? (pnlAmount / Math.abs(Number(position.open_price) * Number(position.volume))) * 100 : null;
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

    await repository.markTradePositionStatus(null, position.id, positionStatuses.CLOSED);

    let pathCandles = [];
    try {
      if (setup?.timeframe) {
        const candleResponse = await mt5Client.getCandlesRange(position.symbol, setup.timeframe, position.opened_at, deal.time);
        pathCandles = candleResponse.candles || [];
      }
    } catch (error) {
      await logsService.writeLog('warn', 'Unable to fetch candle range for outcome labeling', { positionId: position.id, error: error.message }, serviceNames.JOBS);
    }

    await repository.upsertTradeOutcomeFeatures(null, {
      positionId: position.id,
      setupId,
      ...buildOutcomeFeatures({ position, setup, closure, pathCandles, symbolInfo: await mt5Client.getSymbol(position.symbol) }),
    });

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

  return { ordersSynced: orders.length, closuresSynced: syncedClosures.length, closures: syncedClosures };
};

module.exports = {
  getOpenPositions,
  getClosedTrades,
  executeSetup,
  syncPositions,
  syncHistory,
};


