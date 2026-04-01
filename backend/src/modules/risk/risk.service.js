const env = require('../../config/env');
const { clamp, floorToStep, isStepAligned, roundTo } = require('../../utils/math');

const calculateMonetaryLossPerLotAtStop = ({ stopLossDistance, symbolInfo, entryPrice }) => {
  if (Number(symbolInfo.tick_size) > 0 && Number(symbolInfo.tick_value) > 0) {
    return (stopLossDistance / Number(symbolInfo.tick_size)) * Number(symbolInfo.tick_value);
  }
  if (Number(symbolInfo.contract_size) > 0) {
    return stopLossDistance * Number(symbolInfo.contract_size);
  }
  return stopLossDistance * Math.max(Number(entryPrice || 0), 1);
};

const estimateRequiredMargin = ({ lotSize, symbolInfo, entryPrice }) => {
  if (Number(symbolInfo.margin_initial) > 0) {
    return lotSize * Number(symbolInfo.margin_initial);
  }
  if (Number(symbolInfo.contract_size) > 0) {
    return lotSize * Number(symbolInfo.contract_size) * Number(entryPrice || 0) * 0.02;
  }
  return 0;
};

const calculateRiskPlan = ({ account, symbolInfo, candidate, dailyTradeCount }) => {
  const accountBase = env.riskAccountBase === 'equity' ? Number(account.equity || 0) : Number(account.balance || 0);
  const riskAmount = accountBase * (env.maxRiskPerTradePercent / 100);
  const stopLossDistance = Math.abs(Number(candidate.entryPrice || 0) - Number(candidate.stopLoss || 0));
  const monetaryLossPerLotAtStop = calculateMonetaryLossPerLotAtStop({
    stopLossDistance,
    symbolInfo,
    entryPrice: candidate.entryPrice,
  });
  const rawLot = monetaryLossPerLotAtStop > 0 ? riskAmount / monetaryLossPerLotAtStop : 0;
  const normalizedLot = roundTo(floorToStep(rawLot, Number(symbolInfo.volume_step || 0.01)), 8);
  const clampedLot = roundTo(clamp(normalizedLot, Number(symbolInfo.volume_min || 0), Number(symbolInfo.volume_max || normalizedLot)), 8);
  const requiredMargin = estimateRequiredMargin({ lotSize: clampedLot, symbolInfo, entryPrice: candidate.entryPrice });

  const errors = [];
  if (!Number.isFinite(rawLot) || rawLot <= 0) {
    errors.push({ code: 'LOT_SIZE_INVALID', group: 'risk', detail: 'Raw lot size is invalid', numericValue: rawLot, thresholdValue: 0 });
  }
  if (normalizedLot <= 0) {
    errors.push({ code: 'LOT_SIZE_ZERO_AFTER_NORMALIZATION', group: 'risk', detail: 'Normalized lot size is zero or invalid', numericValue: normalizedLot, thresholdValue: Number(symbolInfo.volume_min || 0) });
  }
  if (normalizedLot < Number(symbolInfo.volume_min || 0)) {
    errors.push({ code: 'LOT_SIZE_BELOW_MIN', group: 'risk', detail: 'Calculated lot size is below symbol minimum volume', numericValue: normalizedLot, thresholdValue: Number(symbolInfo.volume_min || 0) });
  }
  if (normalizedLot > Number(symbolInfo.volume_max || normalizedLot)) {
    errors.push({ code: 'LOT_SIZE_ABOVE_MAX', group: 'risk', detail: 'Calculated lot size exceeds symbol maximum volume', numericValue: normalizedLot, thresholdValue: Number(symbolInfo.volume_max || 0) });
  }
  if (!isStepAligned(normalizedLot, Number(symbolInfo.volume_step || 0.01))) {
    errors.push({ code: 'LOT_SIZE_STEP_INVALID', group: 'risk', detail: 'Calculated lot size is not aligned to volume step', numericValue: normalizedLot, thresholdValue: Number(symbolInfo.volume_step || 0.01) });
  }
  if (requiredMargin > Number(account.free_margin || 0)) {
    errors.push({ code: 'REQUIRED_MARGIN_EXCEEDS_FREE_MARGIN', group: 'risk', detail: 'Required margin exceeds free margin', numericValue: requiredMargin, thresholdValue: Number(account.free_margin || 0) });
  }
  if (dailyTradeCount >= env.maxTradesPerDay) {
    errors.push({ code: 'MAX_TRADES_PER_DAY_REACHED', group: 'risk', detail: 'Daily trade count limit reached', numericValue: dailyTradeCount, thresholdValue: env.maxTradesPerDay });
  }

  return {
    valid: errors.length === 0,
    errors,
    accountBase: roundTo(accountBase, 2),
    riskAmount: roundTo(riskAmount, 2),
    rawLot: roundTo(rawLot, 8),
    normalizedLot,
    lotSize: clampedLot,
    requiredMargin: roundTo(requiredMargin, 2),
    monetaryLossPerLotAtStop: roundTo(monetaryLossPerLotAtStop, 6),
  };
};

module.exports = {
  calculateRiskPlan,
  calculateMonetaryLossPerLotAtStop,
  estimateRequiredMargin,
};
