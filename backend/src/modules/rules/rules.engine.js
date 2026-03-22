const env = require('../../config/env');
const { detectSession, nowUtc, startOfUtcDay, endOfUtcDay, timeframeSeconds } = require('../../utils/time');

const correlationGroups = {
  EURUSD: 'usd_macro',
  GBPUSD: 'usd_macro',
  USDJPY: 'usd_macro',
  XAUUSD: 'usd_macro',
};

const pushReject = (target, code, message) => target.push({ code, message });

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

const evaluateRules = ({ watchedSymbol, account, symbolInfo, openPositions, closureRows, candidate, riskPlan }) => {
  const hardRejects = [];
  const borderlineFlags = [];
  const currentTime = nowUtc();
  const session = detectSession(currentTime);
  const freeMarginPercent = account.equity > 0 ? (account.free_margin / account.equity) * 100 : 0;
  const drawdownPercent = account.balance > 0 ? ((account.balance - account.equity) / account.balance) * 100 : 0;
  const dailyLossPercent = getDailyRealizedLossPercent(closureRows, account.balance);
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
    pushReject(hardRejects, 'SYMBOL_NOT_ALLOWED', 'Symbol is not in ALLOWED_SYMBOLS');
  }
  if (!env.allowedTimeframes.includes(watchedSymbol.timeframe)) {
    pushReject(hardRejects, 'TIMEFRAME_NOT_ALLOWED', 'Timeframe is not in ALLOWED_TIMEFRAMES');
  }
  if (!watchedSymbol.is_active) {
    pushReject(hardRejects, 'WATCHED_SYMBOL_DISABLED', 'Symbol is disabled in watched_symbols');
  }
  if (!watchedSymbol.strategy_is_active) {
    pushReject(hardRejects, 'STRATEGY_INACTIVE', 'Strategy is inactive');
  }
  if (!candidate?.valid) {
    (candidate?.rejections || []).forEach((rejection) => hardRejects.push(rejection));
  }

  if (env.demoOnly && account.trade_mode !== 'demo') {
    pushReject(hardRejects, 'LIVE_ACCOUNT_BLOCKED', 'Account is not demo while DEMO_ONLY=true');
  }
  if (freeMarginPercent < env.minFreeMarginPercent) {
    pushReject(hardRejects, 'FREE_MARGIN_TOO_LOW', 'Free margin percent is below minimum');
  }
  if (drawdownPercent > env.maxAccountDrawdownPercent) {
    pushReject(hardRejects, 'ACCOUNT_DRAWDOWN_EXCEEDED', 'Account drawdown percent exceeds maximum');
  }
  if (dailyLossPercent > env.maxDailyLossPercent) {
    pushReject(hardRejects, 'DAILY_LOSS_EXCEEDED', 'Daily realized loss percent exceeds maximum');
  }
  if (consecutiveLosses > env.maxConsecutiveLossesPerDay) {
    pushReject(hardRejects, 'MAX_CONSECUTIVE_LOSSES_EXCEEDED', 'Max consecutive losses per day exceeded');
  }

  if (openPositions.length >= env.maxOpenTradesTotal) {
    pushReject(hardRejects, 'MAX_OPEN_TRADES_TOTAL_REACHED', 'Open trades count reached global maximum');
  }
  if (openPositions.filter((position) => position.symbol === watchedSymbol.symbol).length >= env.maxOpenTradesPerSymbol) {
    pushReject(hardRejects, 'MAX_OPEN_TRADES_PER_SYMBOL_REACHED', 'Open trades count reached per-symbol maximum');
  }
  if (duplicateSameDirection) {
    pushReject(hardRejects, 'DUPLICATE_SAME_DIRECTION_POSITION', 'Open position in same direction already exists');
  }
  if (oppositePosition && !env.hedgingEnabled) {
    pushReject(hardRejects, 'HEDGING_DISABLED', 'Opposite position exists while hedging is disabled');
  }
  if (correlatedExposurePercent > env.maxCorrelatedExposurePercent) {
    pushReject(hardRejects, 'CORRELATED_EXPOSURE_EXCEEDED', 'Correlated symbol exposure exceeds maximum percent');
  }

  if (!symbolInfo.visible || !symbolInfo.select || Number(symbolInfo.bid) <= 0 || Number(symbolInfo.ask) <= 0) {
    pushReject(hardRejects, 'MARKET_CLOSED', 'Market appears closed for symbol');
  }
  if (tradeMode === 0 || tradeMode === 3 || (candidate?.side === 'buy' && tradeMode === 2) || (candidate?.side === 'sell' && tradeMode === 1)) {
    pushReject(hardRejects, 'SYMBOL_TRADE_MODE_DISALLOWS_TRADING', 'Symbol trading mode disallows trading');
  }
  if (Number(symbolInfo.spread) > env.maxSpreadPoints) {
    pushReject(hardRejects, 'SPREAD_TOO_HIGH', 'Spread points exceed maximum');
  }
  if ((candidate?.atrPoints ?? 0) < env.minAtrPoints) {
    pushReject(hardRejects, 'ATR_TOO_LOW', 'ATR is below minimum threshold');
  }
  if ((candidate?.atrPoints ?? 0) > env.maxAtrPoints) {
    pushReject(hardRejects, 'ATR_TOO_HIGH', 'ATR is above maximum threshold');
  }
  if (env.orderDeviationPoints <= 0) {
    pushReject(hardRejects, 'INVALID_DEVIATION', 'Slippage/deviation setting is invalid');
  }
  if (!env.allowedSessions.includes(session)) {
    pushReject(hardRejects, 'SESSION_NOT_ALLOWED', 'Current session is not allowed');
  }
  if (env.blockedHoursUtc.includes(currentTime.getUTCHours())) {
    pushReject(hardRejects, 'BLOCKED_HOUR', 'Current hour is blocked');
  }
  if (!candidate?.contextJson?.strategy?.usedClosedCandle) {
    pushReject(hardRejects, 'CANDLE_NOT_CONFIRMED', 'Candle close confirmation is required');
  }

  if (!candidate?.trendDirection) {
    pushReject(hardRejects, 'TREND_NOT_CLEAR', 'Trend direction not clear');
  }
  if (!candidate?.entryPrice) {
    pushReject(hardRejects, 'ENTRY_NOT_DERIVED', 'Entry price could not be derived');
  }
  if (!candidate?.stopLoss) {
    pushReject(hardRejects, 'STOP_LOSS_NOT_DERIVED', 'Stop loss could not be derived');
  }
  if (!candidate?.takeProfit) {
    pushReject(hardRejects, 'TAKE_PROFIT_NOT_DERIVED', 'Take profit could not be derived');
  }
  if ((candidate?.riskRewardRatio ?? 0) < env.minRiskRewardRatio) {
    pushReject(hardRejects, 'RISK_REWARD_TOO_LOW', 'Planned RR is below minimum');
  }
  if ((candidate?.entryDistancePoints ?? 0) > env.maxEntryDistancePoints) {
    pushReject(hardRejects, 'ENTRY_DISTANCE_TOO_HIGH', 'Entry distance from ideal zone exceeds maximum');
  }
  if (candidate?.expiresAt && new Date(candidate.expiresAt) <= currentTime) {
    pushReject(hardRejects, 'SETUP_EXPIRED', 'Setup age exceeds configured expiry');
  }
  if ((candidate?.stopLossPoints ?? 0) < Number(symbolInfo.trade_stops_level || 0)) {
    pushReject(hardRejects, 'BROKER_STOP_LEVEL_TOO_CLOSE', 'Stop loss is below broker minimum stop level');
  }
  if ((candidate?.stopLossPoints ?? 0) > env.maxStopLossPoints) {
    pushReject(hardRejects, 'STOP_LOSS_TOO_WIDE', 'Stop loss points exceed maximum');
  }
  if ((candidate?.stopLossPoints ?? 0) < env.minStopLossPoints) {
    pushReject(hardRejects, 'STOP_LOSS_TOO_TIGHT', 'Stop loss points are below minimum');
  }

  (riskPlan?.errors || []).forEach((item) => hardRejects.push(item));

  if (hardRejects.length === 0) {
    if ((candidate?.riskRewardRatio ?? 0) > env.minRiskRewardRatio && (candidate?.riskRewardRatio ?? 0) < env.targetRiskRewardRatio) {
      borderlineFlags.push('rr_below_ideal');
    }
    if ((candidate?.trendStrengthScore ?? 0) < 60) {
      borderlineFlags.push('weak_trend_strength');
    }
    if (Number(symbolInfo.spread) >= env.maxSpreadPoints * 0.8) {
      borderlineFlags.push('spread_near_threshold');
    }
    if (candidate?.confirmationStrength === 'weak') {
      borderlineFlags.push('weak_confirmation_body');
    }
    const plannedRoom = Math.abs(candidate.takeProfit - candidate.entryPrice) / symbolInfo.point;
    if (
      (candidate?.trendDirection === 'bullish' && candidate?.distanceToResistancePoints !== null && candidate.distanceToResistancePoints < plannedRoom) ||
      (candidate?.trendDirection === 'bearish' && candidate?.distanceToSupportPoints !== null && candidate.distanceToSupportPoints < plannedRoom)
    ) {
      borderlineFlags.push('nearby_structure_limits_tp');
    }
    if ((candidate?.atrPoints ?? 0) >= env.maxAtrPoints * 0.85) {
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
    status: hardRejects.length > 0 ? 'rejected' : borderlineFlags.length > 0 ? 'borderline' : 'validated',
  };
};

const evaluateFinalExecutionGate = ({ setup, account, aiResult, riskPlan, duplicateOrderCount, orderPayload, isManual }) => {
  const reasons = [];
  if (!isManual && !require('../../config/runtime').getRuntimeState().autoExecutionEnabled) {
    reasons.push({ code: 'AUTO_EXECUTION_DISABLED', message: 'Auto execution is disabled' });
  }
  if (env.demoOnly && account.trade_mode !== 'demo') {
    reasons.push({ code: 'LIVE_ACCOUNT_BLOCKED', message: 'Execution blocked because account is not demo' });
  }
  if (setup.status !== 'validated') {
    reasons.push({ code: 'SETUP_NOT_VALIDATED', message: 'Setup status must be validated before execution' });
  }
  if (env.openAiEnabled && !aiResult?.passed && !env.aiFailOpen) {
    reasons.push({ code: 'AI_GATE_NOT_PASSED', message: 'AI review did not pass execution threshold' });
  }
  if (!riskPlan?.valid) {
    reasons.push({ code: 'RISK_PLAN_INVALID', message: 'Risk engine did not return a valid lot size' });
  }
  if (!orderPayload?.symbol || !orderPayload?.volume || orderPayload.volume <= 0) {
    reasons.push({ code: 'ORDER_PAYLOAD_INVALID', message: 'Order payload failed broker constraints validation' });
  }
  if (duplicateOrderCount > 0) {
    reasons.push({ code: 'DUPLICATE_ORDER_SUBMISSION', message: 'Duplicate order already submitted for setup' });
  }
  return {
    passed: reasons.length === 0,
    reasons,
  };
};

module.exports = {
  evaluateRules,
  evaluateFinalExecutionGate,
};
