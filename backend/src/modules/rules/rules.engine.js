const env = require('../../config/env');
const runtime = require('../../config/runtime');
const { resolveStrategyParameters } = require('../../utils/strategyParams');
const { detectSession, nowUtc } = require('../../utils/time');

const correlationGroups = {
  EURUSD: 'usd_major',
  GBPUSD: 'usd_major',
  USDJPY: 'usd_major',
  XAUUSD: 'metals',
};

const pushReject = (target, code, group, detail, numericValue = null, thresholdValue = null) => {
  target.push({ code, group, detail, numericValue, thresholdValue });
};

const getDailyRealizedLossPercent = (closureRows, balance) => {
  const totalLoss = closureRows
    .filter((row) => Number(row.pnl_amount) < 0)
    .reduce((sum, row) => sum + Math.abs(Number(row.pnl_amount)), 0);
  return balance > 0 ? (totalLoss / balance) * 100 : 0;
};

const getConsecutiveLosses = (closureRows) => {
  let count = 0;
  for (const row of closureRows) {
    if (row.outcome === 'loss') {
      count += 1;
      continue;
    }
    break;
  }
  return count;
};

const determineRejectionStage = (reasons = []) => reasons[0]?.group || null;

const evaluateRules = ({ watchedSymbol, account, symbolInfo, openPositions, closureRows, candidate, riskPlan, dailyTradeCount, parameters = {} }) => {
  const hardRejects = [];
  const borderlineFlags = [];
  const currentTime = nowUtc();
  const session = detectSession(currentTime);
  const strategyParameters = resolveStrategyParameters(parameters);
  const freeMarginPercent = Number(account.equity) > 0 ? (Number(account.free_margin) / Number(account.equity)) * 100 : 0;
  const drawdownPercent = Number(account.balance) > 0 ? ((Number(account.balance) - Number(account.equity)) / Number(account.balance)) * 100 : 0;
  const dailyLossPercent = getDailyRealizedLossPercent(closureRows, Number(account.balance || 0));
  const consecutiveLosses = getConsecutiveLosses(closureRows);
  const duplicateSameDirection = candidate?.side
    ? openPositions.some((position) => position.symbol === watchedSymbol.symbol && position.side === candidate.side)
    : false;
  const oppositePosition = candidate?.side
    ? openPositions.some((position) => position.symbol === watchedSymbol.symbol && position.side !== candidate.side)
    : false;
  const correlatedExposurePercent = (
    openPositions.filter((position) => correlationGroups[position.symbol] === correlationGroups[watchedSymbol.symbol]).length * env.maxRiskPerTradePercent
  ) + env.maxRiskPerTradePercent;
  const tradeMode = Number(symbolInfo.trade_mode);

  if (!env.allowedSymbols.includes(watchedSymbol.symbol)) {
    pushReject(hardRejects, 'SYMBOL_NOT_ALLOWED', 'symbol_config', 'Symbol is not in ALLOWED_SYMBOLS');
  }
  if (!env.allowedTimeframes.includes(watchedSymbol.timeframe)) {
    pushReject(hardRejects, 'TIMEFRAME_NOT_ALLOWED', 'symbol_config', 'Timeframe is not in ALLOWED_TIMEFRAMES');
  }
  if (!watchedSymbol.is_active) {
    pushReject(hardRejects, 'WATCHED_SYMBOL_DISABLED', 'symbol_config', 'Watched symbol is inactive');
  }
  if (!watchedSymbol.strategy_is_active) {
    pushReject(hardRejects, 'STRATEGY_INACTIVE', 'symbol_config', 'Strategy is inactive');
  }
  if (!candidate?.valid) {
    (candidate?.rejections || []).forEach((rejection) => pushReject(
      hardRejects,
      rejection.code,
      rejection.group || 'strategy_validation',
      rejection.detail || rejection.message,
      rejection.numericValue,
      rejection.thresholdValue,
    ));
  }

  if (env.demoOnly && account.trade_mode !== 'demo') {
    pushReject(hardRejects, 'LIVE_ACCOUNT_BLOCKED', 'account_safety', 'Account is not demo while DEMO_ONLY=true');
  }
  if (freeMarginPercent < env.minFreeMarginPercent) {
    pushReject(hardRejects, 'FREE_MARGIN_TOO_LOW', 'account_safety', 'Free margin percent is below minimum', freeMarginPercent, env.minFreeMarginPercent);
  }
  if (drawdownPercent > env.maxAccountDrawdownPercent) {
    pushReject(hardRejects, 'ACCOUNT_DRAWDOWN_EXCEEDED', 'account_safety', 'Account drawdown percent exceeds maximum', drawdownPercent, env.maxAccountDrawdownPercent);
  }
  if (dailyLossPercent > env.maxDailyLossPercent) {
    pushReject(hardRejects, 'DAILY_LOSS_EXCEEDED', 'account_safety', 'Daily realized loss percent exceeds maximum', dailyLossPercent, env.maxDailyLossPercent);
  }
  if (consecutiveLosses >= env.maxConsecutiveLossesPerDay) {
    pushReject(hardRejects, 'MAX_CONSECUTIVE_LOSSES_EXCEEDED', 'account_safety', 'Consecutive losses threshold reached', consecutiveLosses, env.maxConsecutiveLossesPerDay);
  }

  if (openPositions.length >= env.maxOpenTradesTotal) {
    pushReject(hardRejects, 'MAX_OPEN_TRADES_TOTAL_REACHED', 'position_exposure', 'Open trades count reached global maximum', openPositions.length, env.maxOpenTradesTotal);
  }
  if (openPositions.filter((position) => position.symbol === watchedSymbol.symbol).length >= env.maxOpenTradesPerSymbol) {
    pushReject(hardRejects, 'MAX_OPEN_TRADES_PER_SYMBOL_REACHED', 'position_exposure', 'Open trades count reached per-symbol maximum');
  }
  if (duplicateSameDirection) {
    pushReject(hardRejects, 'DUPLICATE_SAME_DIRECTION_POSITION', 'position_exposure', 'Open position in same direction already exists');
  }
  if (oppositePosition && !env.hedgingEnabled) {
    pushReject(hardRejects, 'HEDGING_DISABLED', 'position_exposure', 'Opposite position exists while hedging is disabled');
  }
  if (correlatedExposurePercent > env.maxCorrelatedExposurePercent) {
    pushReject(hardRejects, 'CORRELATED_EXPOSURE_EXCEEDED', 'position_exposure', 'Correlated exposure exceeds maximum', correlatedExposurePercent, env.maxCorrelatedExposurePercent);
  }

  if (!symbolInfo.visible || !symbolInfo.select || Number(symbolInfo.bid) <= 0 || Number(symbolInfo.ask) <= 0) {
    pushReject(hardRejects, 'MARKET_CLOSED', 'market_quality', 'Market appears closed for symbol');
  }
  if (tradeMode === 0 || tradeMode === 3 || (candidate?.side === 'buy' && tradeMode === 2) || (candidate?.side === 'sell' && tradeMode === 1)) {
    pushReject(hardRejects, 'SYMBOL_TRADE_MODE_DISALLOWS_TRADING', 'market_quality', 'Symbol trade mode disallows trading');
  }
  if (Number(symbolInfo.spread) > strategyParameters.maxSpreadPoints) {
    pushReject(hardRejects, 'SPREAD_TOO_HIGH', 'market_quality', 'Spread points exceed maximum', Number(symbolInfo.spread), strategyParameters.maxSpreadPoints);
  }
  if ((candidate?.atrPoints ?? 0) < strategyParameters.minAtrPoints) {
    pushReject(hardRejects, 'ATR_TOO_LOW', 'market_quality', 'ATR is below minimum threshold', candidate?.atrPoints ?? 0, strategyParameters.minAtrPoints);
  }
  if ((candidate?.atrPoints ?? 0) > strategyParameters.maxAtrPoints) {
    pushReject(hardRejects, 'ATR_TOO_HIGH', 'market_quality', 'ATR is above maximum threshold', candidate?.atrPoints ?? 0, strategyParameters.maxAtrPoints);
  }
  if (env.orderDeviationPoints <= 0) {
    pushReject(hardRejects, 'INVALID_DEVIATION', 'market_quality', 'Deviation setting is invalid', env.orderDeviationPoints, 1);
  }
  if (!env.allowedSessions.includes(session)) {
    pushReject(hardRejects, 'SESSION_NOT_ALLOWED', 'market_quality', 'Current session is not allowed');
  }
  if (env.blockedHoursUtc.includes(currentTime.getUTCHours())) {
    pushReject(hardRejects, 'BLOCKED_HOUR', 'market_quality', 'Current hour is blocked', currentTime.getUTCHours());
  }
  if (!candidate?.contextJson?.strategy?.usedClosedCandle) {
    pushReject(hardRejects, 'CANDLE_NOT_CONFIRMED', 'market_quality', 'Strategy requires candle-close confirmation');
  }

  if (!candidate?.trendDirection) {
    pushReject(hardRejects, 'TREND_NOT_CLEAR', 'strategy_validation', 'Trend direction not clear');
  }
  if (!candidate?.entryPrice) {
    pushReject(hardRejects, 'ENTRY_NOT_DERIVED', 'strategy_validation', 'Entry price could not be derived');
  }
  if (!candidate?.stopLoss) {
    pushReject(hardRejects, 'STOP_LOSS_NOT_DERIVED', 'strategy_validation', 'Stop loss could not be derived');
  }
  if (!candidate?.takeProfit) {
    pushReject(hardRejects, 'TAKE_PROFIT_NOT_DERIVED', 'strategy_validation', 'Take profit could not be derived');
  }
  if ((candidate?.riskRewardRatio ?? 0) < strategyParameters.minRiskRewardRatio) {
    pushReject(hardRejects, 'RISK_REWARD_TOO_LOW', 'strategy_validation', 'Planned RR is below minimum', candidate?.riskRewardRatio ?? 0, strategyParameters.minRiskRewardRatio);
  }
  if ((candidate?.entryDistancePoints ?? 0) > strategyParameters.maxEntryDistancePoints) {
    pushReject(hardRejects, 'ENTRY_DISTANCE_TOO_HIGH', 'strategy_validation', 'Entry distance exceeds maximum', candidate?.entryDistancePoints ?? 0, strategyParameters.maxEntryDistancePoints);
  }
  if (candidate?.expiresAt && new Date(candidate.expiresAt) <= currentTime) {
    pushReject(hardRejects, 'SETUP_EXPIRED', 'strategy_validation', 'Setup is already expired');
  }
  if ((candidate?.stopLossPoints ?? 0) < Number(symbolInfo.trade_stops_level || 0)) {
    pushReject(hardRejects, 'BROKER_STOP_LEVEL_TOO_CLOSE', 'strategy_validation', 'Stop loss is below broker minimum stop level', candidate?.stopLossPoints ?? 0, Number(symbolInfo.trade_stops_level || 0));
  }
  if ((candidate?.stopLossPoints ?? 0) > strategyParameters.maxStopLossPoints) {
    pushReject(hardRejects, 'STOP_LOSS_TOO_WIDE', 'strategy_validation', 'Stop loss exceeds maximum', candidate?.stopLossPoints ?? 0, strategyParameters.maxStopLossPoints);
  }
  if ((candidate?.stopLossPoints ?? 0) < strategyParameters.minStopLossPoints) {
    pushReject(hardRejects, 'STOP_LOSS_TOO_TIGHT', 'strategy_validation', 'Stop loss is below minimum', candidate?.stopLossPoints ?? 0, strategyParameters.minStopLossPoints);
  }

  for (const error of riskPlan?.errors || []) {
    pushReject(hardRejects, error.code, error.group || 'risk', error.detail || error.message, error.numericValue, error.thresholdValue);
  }
  if (dailyTradeCount >= env.maxTradesPerDay) {
    pushReject(hardRejects, 'MAX_TRADES_PER_DAY_REACHED', 'risk', 'Daily trade count limit reached', dailyTradeCount, env.maxTradesPerDay);
  }

  if (hardRejects.length === 0) {
    if ((candidate?.riskRewardRatio ?? 0) > strategyParameters.minRiskRewardRatio && (candidate?.riskRewardRatio ?? 0) < strategyParameters.targetRiskRewardRatio) {
      borderlineFlags.push('rr_below_ideal');
    }
    if ((candidate?.trendStrengthScore ?? 0) < 60) {
      borderlineFlags.push('weak_trend_strength');
    }
    if (Number(symbolInfo.spread) >= strategyParameters.maxSpreadPoints * 0.8) {
      borderlineFlags.push('spread_near_threshold');
    }
    if (candidate?.confirmationStrength === 'weak') {
      borderlineFlags.push('weak_confirmation_body');
    }
    const tpRoom = Number(candidate?.takeProfitPoints ?? 0);
    if ((candidate?.trendDirection === 'bullish' && candidate?.distanceToResistancePoints !== null && candidate.distanceToResistancePoints < tpRoom) ||
        (candidate?.trendDirection === 'bearish' && candidate?.distanceToSupportPoints !== null && candidate.distanceToSupportPoints < tpRoom)) {
      borderlineFlags.push('nearby_structure_limits_tp');
    }
    if ((candidate?.atrPoints ?? 0) >= strategyParameters.maxAtrPoints * 0.85) {
      borderlineFlags.push('volatility_near_upper_boundary');
    }
  }

  return {
    session,
    currentHourUtc: currentTime.getUTCHours(),
    freeMarginPercent,
    drawdownPercent,
    dailyLossPercent,
    consecutiveLosses,
    correlatedExposurePercent,
    hardRejects,
    borderlineFlags,
    rejectionStage: determineRejectionStage(hardRejects),
    status: hardRejects.length > 0 ? 'rejected' : (borderlineFlags.length > 0 ? 'borderline' : 'validated'),
  };
};

const evaluateSetupFreshness = ({ setup, symbolInfo }) => {
  const reasons = [];
  const now = nowUtc();
  const strategyParameters = resolveStrategyParameters(setup.context_json?.parameters || {});
  if (setup.expires_at && new Date(setup.expires_at) <= now) {
    reasons.push({ code: 'SETUP_EXPIRED', message: 'Setup expired by candle age' });
  }
  const idealZonePrice = Number(setup.context_json?.pricing?.idealZonePrice || 0);
  const currentEntry = (setup.market_direction === 'bullish' || setup.marketDirection === 'bullish') ? Number(symbolInfo.ask) : Number(symbolInfo.bid);
  const point = Number(symbolInfo.point || 0.00001);
  if (idealZonePrice > 0) {
    const distancePoints = Math.abs(currentEntry - idealZonePrice) / point;
    if (distancePoints > strategyParameters.maxEntryDistancePoints) {
      reasons.push({ code: 'ENTRY_DISTANCE_TOO_HIGH', message: 'Current price moved too far from ideal zone', numericValue: distancePoints, thresholdValue: strategyParameters.maxEntryDistancePoints });
    }
  }
  return {
    passed: reasons.length === 0,
    reasons,
  };
};

const evaluateFinalExecutionGate = ({ setup, account, aiDecision, riskPlan, duplicateOrderCount, orderPayload, isManual, freshness }) => {
  const reasons = [];
  if (!isManual && !runtime.getRuntimeState().autoExecutionEnabled) {
    reasons.push({ code: 'AUTO_EXECUTION_DISABLED', message: 'Auto execution is disabled' });
  }
  if (env.demoOnly && account.trade_mode !== 'demo') {
    reasons.push({ code: 'LIVE_ACCOUNT_BLOCKED', message: 'Execution blocked because account is not demo' });
  }
  if (setup.status !== 'validated') {
    reasons.push({ code: 'SETUP_NOT_VALIDATED', message: 'Setup status must be validated before execution' });
  }
  if (freshness && !freshness.passed) {
    freshness.reasons.forEach((reason) => reasons.push(reason));
  }
  if (aiDecision?.requiredForExecution && !aiDecision.passed) {
    reasons.push({ code: 'AI_GATE_NOT_PASSED', message: 'AI review did not pass execution threshold' });
  }
  if (!riskPlan?.valid) {
    reasons.push({ code: 'RISK_PLAN_INVALID', message: 'Risk engine did not return a valid lot size' });
  }
  if (!orderPayload?.symbol || !orderPayload?.volume || Number(orderPayload.volume) <= 0 || Number(orderPayload.deviation_points) <= 0) {
    reasons.push({ code: 'ORDER_PAYLOAD_INVALID', message: 'Order payload failed broker constraint validation' });
  }
  if (duplicateOrderCount > 0) {
    reasons.push({ code: 'DUPLICATE_ORDER_SUBMISSION', message: 'Duplicate order already exists for this setup' });
  }
  return {
    passed: reasons.length === 0,
    reasons,
  };
};

module.exports = {
  evaluateRules,
  evaluateSetupFreshness,
  evaluateFinalExecutionGate,
};



