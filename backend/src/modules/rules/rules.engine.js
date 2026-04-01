const env = require('../../config/env');
const runtime = require('../../config/runtime');
const { resolveStrategyParameters } = require('../../utils/strategyParams');
const { completedCandlesBetween, detectSession, nowUtc } = require('../../utils/time');

const correlationGroups = {
  EURUSD: 'usd_major',
  GBPUSD: 'usd_major',
  USDJPY: 'usd_major',
  XAUUSD: 'metals',
};

const pushUniqueReason = (target, seenCodes, code, group, detail, numericValue = null, thresholdValue = null) => {
  if (seenCodes.has(code)) {
    return;
  }
  seenCodes.add(code);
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
  const hardRejectCodes = new Set();
  const borderlineCodes = new Set();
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
  const hardEntryDistanceLimit = strategyParameters.maxEntryDistancePoints * strategyParameters.entryDistanceBorderlineMultiplier;
  const candidateAtrPoints = Number.isFinite(Number(candidate?.atrPoints)) ? Number(candidate.atrPoints) : null;
  const candidateEffectiveRiskReward = Number.isFinite(Number(candidate?.effectiveRiskRewardRatio)) ? Number(candidate.effectiveRiskRewardRatio) : Number(candidate?.riskRewardRatio || 0);
  const rrAllowsBorderline = candidate?.rrQualification === 'near_minimum' || Boolean(candidate?.minimumRiskRewardPlausible);

  if (!env.allowedSymbols.includes(watchedSymbol.symbol)) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'SYMBOL_NOT_ALLOWED', 'symbol_config', 'Symbol is not in ALLOWED_SYMBOLS');
  }
  if (!env.allowedTimeframes.includes(watchedSymbol.timeframe)) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'TIMEFRAME_NOT_ALLOWED', 'symbol_config', 'Timeframe is not in ALLOWED_TIMEFRAMES');
  }
  if (!watchedSymbol.is_active) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'WATCHED_SYMBOL_DISABLED', 'symbol_config', 'Watched symbol is inactive');
  }
  if (!watchedSymbol.strategy_is_active) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'STRATEGY_INACTIVE', 'symbol_config', 'Strategy is inactive');
  }
  if (!candidate?.valid) {
    (candidate?.rejections || []).forEach((rejection) => pushUniqueReason(
      hardRejects,
      hardRejectCodes,
      rejection.code,
      rejection.group || 'strategy_validation',
      rejection.detail || rejection.message,
      rejection.numericValue,
      rejection.thresholdValue,
    ));
  }

  if (env.demoOnly && account.trade_mode !== 'demo') {
    pushUniqueReason(hardRejects, hardRejectCodes, 'LIVE_ACCOUNT_BLOCKED', 'account_safety', 'Account is not demo while DEMO_ONLY=true');
  }
  if (freeMarginPercent < env.minFreeMarginPercent) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'FREE_MARGIN_TOO_LOW', 'account_safety', 'Free margin percent is below minimum', freeMarginPercent, env.minFreeMarginPercent);
  }
  if (drawdownPercent > env.maxAccountDrawdownPercent) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'ACCOUNT_DRAWDOWN_EXCEEDED', 'account_safety', 'Account drawdown percent exceeds maximum', drawdownPercent, env.maxAccountDrawdownPercent);
  }
  if (dailyLossPercent > env.maxDailyLossPercent) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'DAILY_LOSS_EXCEEDED', 'account_safety', 'Daily realized loss percent exceeds maximum', dailyLossPercent, env.maxDailyLossPercent);
  }
  if (consecutiveLosses >= env.maxConsecutiveLossesPerDay) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'MAX_CONSECUTIVE_LOSSES_EXCEEDED', 'account_safety', 'Consecutive losses threshold reached', consecutiveLosses, env.maxConsecutiveLossesPerDay);
  }

  if (openPositions.length >= env.maxOpenTradesTotal) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'MAX_OPEN_TRADES_TOTAL_REACHED', 'position_exposure', 'Open trades count reached global maximum', openPositions.length, env.maxOpenTradesTotal);
  }
  if (openPositions.filter((position) => position.symbol === watchedSymbol.symbol).length >= env.maxOpenTradesPerSymbol) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'MAX_OPEN_TRADES_PER_SYMBOL_REACHED', 'position_exposure', 'Open trades count reached per-symbol maximum');
  }
  if (duplicateSameDirection) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'DUPLICATE_SAME_DIRECTION_POSITION', 'position_exposure', 'Open position in same direction already exists');
  }
  if (oppositePosition && !env.hedgingEnabled) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'HEDGING_DISABLED', 'position_exposure', 'Opposite position exists while hedging is disabled');
  }
  if (correlatedExposurePercent > env.maxCorrelatedExposurePercent) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'CORRELATED_EXPOSURE_EXCEEDED', 'position_exposure', 'Correlated exposure exceeds maximum', correlatedExposurePercent, env.maxCorrelatedExposurePercent);
  }

  if (!symbolInfo.visible || !symbolInfo.select || Number(symbolInfo.bid) <= 0 || Number(symbolInfo.ask) <= 0) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'MARKET_CLOSED', 'market_quality', 'Market appears closed for symbol');
  }
  if (tradeMode === 0 || tradeMode === 3 || (candidate?.side === 'buy' && tradeMode === 2) || (candidate?.side === 'sell' && tradeMode === 1)) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'SYMBOL_TRADE_MODE_DISALLOWS_TRADING', 'market_quality', 'Symbol trade mode disallows trading');
  }
  if (Number(symbolInfo.spread) > strategyParameters.maxSpreadPoints) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'SPREAD_TOO_HIGH', 'market_quality', 'Spread points exceed maximum', Number(symbolInfo.spread), strategyParameters.maxSpreadPoints);
  }
  if (candidateAtrPoints !== null && candidateAtrPoints < strategyParameters.minAtrPoints) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'ATR_TOO_LOW', 'market_quality', 'ATR is below minimum threshold', candidateAtrPoints, strategyParameters.minAtrPoints);
  }
  if (candidateAtrPoints !== null && candidateAtrPoints > strategyParameters.maxAtrPoints) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'ATR_TOO_HIGH', 'market_quality', 'ATR is above maximum threshold', candidateAtrPoints, strategyParameters.maxAtrPoints);
  }
  if (env.orderDeviationPoints <= 0) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'INVALID_DEVIATION', 'market_quality', 'Deviation setting is invalid', env.orderDeviationPoints, 1);
  }
  if (!env.allowedSessions.includes(session)) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'SESSION_NOT_ALLOWED', 'market_quality', 'Current session is not allowed');
  }
  if (env.blockedHoursUtc.includes(currentTime.getUTCHours())) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'BLOCKED_HOUR', 'market_quality', 'Current hour is blocked', currentTime.getUTCHours());
  }
  if (candidate?.valid && !candidate?.contextJson?.strategy?.usedClosedCandle) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'CANDLE_NOT_CONFIRMED', 'market_quality', 'Strategy requires candle-close confirmation');
  }

  if (candidate?.valid) {
    if (!candidate.trendDirection) {
      pushUniqueReason(hardRejects, hardRejectCodes, 'TREND_NOT_CLEAR', 'strategy_validation', 'Trend direction not clear');
    }
    if (!candidate.entryPrice) {
      pushUniqueReason(hardRejects, hardRejectCodes, 'ENTRY_NOT_DERIVED', 'strategy_validation', 'Entry price could not be derived');
    }
    if (!candidate.stopLoss) {
      pushUniqueReason(hardRejects, hardRejectCodes, 'STOP_LOSS_NOT_DERIVED', 'strategy_validation', 'Stop loss could not be derived');
    }
    if (!candidate.takeProfit) {
      pushUniqueReason(hardRejects, hardRejectCodes, 'TAKE_PROFIT_NOT_DERIVED', 'strategy_validation', 'Take profit could not be derived');
    }
    if (candidateEffectiveRiskReward < strategyParameters.minRiskRewardRatio && !rrAllowsBorderline) {
      pushUniqueReason(hardRejects, hardRejectCodes, 'RR_BELOW_MINIMUM', 'strategy_validation', 'Effective RR is below the minimum threshold', candidateEffectiveRiskReward, strategyParameters.minRiskRewardRatio);
    }
    if ((candidate.entryDistancePoints ?? 0) > hardEntryDistanceLimit) {
      pushUniqueReason(hardRejects, hardRejectCodes, 'ENTRY_TOO_FAR', 'strategy_validation', 'Entry distance is clearly too far from the ideal zone', candidate.entryDistancePoints ?? 0, hardEntryDistanceLimit);
    }
    if (candidate.expiresAt && new Date(candidate.expiresAt) <= currentTime) {
      pushUniqueReason(hardRejects, hardRejectCodes, 'SETUP_EXPIRED', 'strategy_validation', 'Setup is already expired');
    }
    if ((candidate.stopLossPoints ?? 0) < Number(symbolInfo.trade_stops_level || 0)) {
      pushUniqueReason(hardRejects, hardRejectCodes, 'BROKER_STOP_LEVEL_TOO_CLOSE', 'strategy_validation', 'Stop loss is below broker minimum stop level', candidate.stopLossPoints ?? 0, Number(symbolInfo.trade_stops_level || 0));
    }
    if ((candidate.stopLossPoints ?? 0) > strategyParameters.maxStopLossPoints) {
      pushUniqueReason(hardRejects, hardRejectCodes, 'STOP_LOSS_TOO_WIDE', 'strategy_validation', 'Stop loss exceeds maximum', candidate.stopLossPoints ?? 0, strategyParameters.maxStopLossPoints);
    }
    if ((candidate.stopLossPoints ?? 0) < strategyParameters.minStopLossPoints) {
      pushUniqueReason(hardRejects, hardRejectCodes, 'STOP_LOSS_TOO_TIGHT', 'strategy_validation', 'Stop loss is below minimum', candidate.stopLossPoints ?? 0, strategyParameters.minStopLossPoints);
    }
  }

  for (const error of riskPlan?.errors || []) {
    pushUniqueReason(hardRejects, hardRejectCodes, error.code, error.group || 'risk', error.detail || error.message, error.numericValue, error.thresholdValue);
  }
  if (dailyTradeCount >= env.maxTradesPerDay) {
    pushUniqueReason(hardRejects, hardRejectCodes, 'MAX_TRADES_PER_DAY_REACHED', 'risk', 'Daily trade count limit reached', dailyTradeCount, env.maxTradesPerDay);
  }

  if (hardRejects.length === 0 && candidate?.valid) {
    for (const flag of candidate.borderlineReasons || []) {
      pushUniqueReason(borderlineFlags, borderlineCodes, flag.code, flag.group || 'strategy_validation', flag.detail || flag.message, flag.numericValue, flag.thresholdValue);
    }
    if ((candidate.trendStrengthScore ?? 0) < strategyParameters.trendStrengthStrongThreshold) {
      pushUniqueReason(borderlineFlags, borderlineCodes, 'TREND_WEAK', 'strategy_validation', 'Trend strength is below the strong threshold but still acceptable', candidate.trendStrengthScore ?? 0, strategyParameters.trendStrengthStrongThreshold);
    }
    if (Number(symbolInfo.spread) >= strategyParameters.maxSpreadPoints * 0.8) {
      pushUniqueReason(borderlineFlags, borderlineCodes, 'SPREAD_NEAR_MAX', 'market_quality', 'Spread is approaching the hard maximum', Number(symbolInfo.spread), round(strategyParameters.maxSpreadPoints * 0.8));
    }
    if (candidateAtrPoints !== null && candidateAtrPoints >= strategyParameters.maxAtrPoints * 0.85) {
      pushUniqueReason(borderlineFlags, borderlineCodes, 'ATR_NEAR_UPPER_BOUND', 'market_quality', 'ATR is near the upper threshold', candidateAtrPoints, round(strategyParameters.maxAtrPoints * 0.85));
    }
    if ((candidate.entryDistancePoints ?? 0) > strategyParameters.maxEntryDistancePoints && (candidate.entryDistancePoints ?? 0) <= hardEntryDistanceLimit) {
      pushUniqueReason(borderlineFlags, borderlineCodes, 'ENTRY_STRETCHED', 'strategy_validation', 'Entry is modestly stretched from the ideal zone', candidate.entryDistancePoints ?? 0, strategyParameters.maxEntryDistancePoints);
    }
    if (candidateEffectiveRiskReward < strategyParameters.minRiskRewardRatio && rrAllowsBorderline) {
      pushUniqueReason(borderlineFlags, borderlineCodes, 'RR_NEAR_MINIMUM', 'strategy_validation', 'Effective RR is below the nominal minimum but remains plausible after filtering noisy opposing structure', candidateEffectiveRiskReward, strategyParameters.minRiskRewardRatio);
    }
    if (candidateEffectiveRiskReward < strategyParameters.targetRiskRewardRatio) {
      pushUniqueReason(borderlineFlags, borderlineCodes, 'RR_BELOW_TARGET', 'strategy_validation', 'Effective RR remains above minimum or plausible soft minimum but below the ideal target', candidateEffectiveRiskReward, strategyParameters.targetRiskRewardRatio);
    }
    if (candidate.nearbyStructureLimitsTp) {
      pushUniqueReason(borderlineFlags, borderlineCodes, 'NEARBY_STRUCTURE_LIMITS_TP', 'strategy_validation', 'Nearby opposing structure compresses the available TP room', candidate.effectiveTpRoomPoints ?? null, candidate.takeProfitPoints ?? null);
    }
    if ((candidate?.contextJson?.pullback?.zoneTouchAgeCandles ?? 0) > 0) {
      pushUniqueReason(borderlineFlags, borderlineCodes, 'PULLBACK_TOUCH_OLD_BUT_VALID', 'strategy_validation', 'Pullback touch happened before the confirmation candle but is still within the allowed window', candidate.contextJson.pullback.zoneTouchAgeCandles, candidate.contextJson.pullback.confirmationWindowCandles - 1);
    }
    if (candidate.confirmationQuality === 'moderate') {
      pushUniqueReason(borderlineFlags, borderlineCodes, 'CONFIRMATION_MODERATE', 'strategy_validation', 'Confirmation candle is valid but only moderate quality', candidate.confirmationStrengthScore ?? null, strategyParameters.strongConfirmationThreshold);
    }
    if (candidate.confirmationQuality === 'weak') {
      pushUniqueReason(borderlineFlags, borderlineCodes, 'CONFIRMATION_WEAK', 'strategy_validation', 'Confirmation candle is directional but weak quality', candidate.confirmationStrengthScore ?? null, strategyParameters.moderateConfirmationThreshold);
    }
    if ((candidate?.contextJson?.quality?.structureQuality || '') === 'weak') {
      pushUniqueReason(borderlineFlags, borderlineCodes, 'STRUCTURE_NOISY', 'strategy_validation', 'Directional bias exists but recent swing structure is noisy', candidate.swingStructureScore ?? null, strategyParameters.trendStrengthStrongThreshold);
    }
    if ((candidate?.contextJson?.quality?.entryDistanceGrade || '') === 'stretched') {
      pushUniqueReason(borderlineFlags, borderlineCodes, 'ENTRY_STRETCHED', 'strategy_validation', 'Entry is modestly stretched from the ideal zone', candidate.entryDistancePoints ?? 0, strategyParameters.maxEntryDistancePoints);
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

const round = (value) => Math.round(Number(value || 0) * 100) / 100;

const evaluateSetupFreshness = ({ setup, symbolInfo }) => {
  const reasons = [];
  const now = nowUtc();
  const strategyParameters = resolveStrategyParameters(setup.context_json?.parameters || {});
  const hardEntryDistanceLimit = strategyParameters.maxEntryDistancePoints * strategyParameters.entryDistanceBorderlineMultiplier;
  const confirmationTime = setup.context_json?.confirmation?.candleTime || setup.context_json?.confirmation?.candle_time || setup.detected_at;

  if (setup.expires_at && new Date(setup.expires_at) <= now) {
    reasons.push({ code: 'SETUP_EXPIRED', message: 'Setup expired by configured candle age' });
  }
  if (confirmationTime && completedCandlesBetween(confirmationTime, now, setup.timeframe) >= strategyParameters.setupExpiryCandles) {
    reasons.push({ code: 'SETUP_EXPIRED', message: 'Too many completed candles passed since confirmation formed' });
  }

  const idealZonePrice = Number(setup.context_json?.pricing?.idealZonePrice || 0);
  const currentEntry = (setup.market_direction === 'bullish' || setup.marketDirection === 'bullish') ? Number(symbolInfo.ask) : Number(symbolInfo.bid);
  const point = Number(symbolInfo.point || 0.00001);
  if (idealZonePrice > 0) {
    const distancePoints = Math.abs(currentEntry - idealZonePrice) / point;
    if (distancePoints > hardEntryDistanceLimit) {
      reasons.push({ code: 'ENTRY_TOO_FAR', message: 'Current price moved too far from the ideal pullback zone', numericValue: distancePoints, thresholdValue: hardEntryDistanceLimit });
    } else if (distancePoints > strategyParameters.maxEntryDistancePoints) {
      reasons.push({ code: 'ENTRY_STRETCHED', message: 'Current price is now stretched away from the ideal pullback zone', numericValue: distancePoints, thresholdValue: strategyParameters.maxEntryDistancePoints });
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


