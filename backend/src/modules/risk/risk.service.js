const env = require('../../config/env');
const { floorToStep, isStepAligned, roundTo } = require('../../utils/math');

const calculateMonetaryLossPerLotAtStop = ({ stopLossDistance, symbolInfo, entryPrice }) => {
  if (symbolInfo.tick_size > 0 && symbolInfo.tick_value > 0) {
    return (stopLossDistance / symbolInfo.tick_size) * symbolInfo.tick_value;
  }
  if (symbolInfo.contract_size > 0) {
    return stopLossDistance * symbolInfo.contract_size;
  }
  return stopLossDistance * Math.max(entryPrice, 1);
};

const estimateRequiredMargin = ({ lotSize, symbolInfo, entryPrice }) => {
  if (symbolInfo.margin_initial > 0) {
    return lotSize * symbolInfo.margin_initial;
  }
  if (symbolInfo.contract_size > 0) {
    return lotSize * symbolInfo.contract_size * entryPrice * 0.02;
  }
  return 0;
};

const calculateRiskPlan = ({ account, symbolInfo, candidate, dailyTradeCount }) => {
  const accountBase = env.riskAccountBase === 'equity' ? account.equity : account.balance;
  const riskAmount = accountBase * (env.maxRiskPerTradePercent / 100);
  const stopLossDistance = Math.abs(candidate.entryPrice - candidate.stopLoss);
  const monetaryLossPerLotAtStop = calculateMonetaryLossPerLotAtStop({
    stopLossDistance,
    symbolInfo,
    entryPrice: candidate.entryPrice,
  });
  const rawLot = monetaryLossPerLotAtStop > 0 ? riskAmount / monetaryLossPerLotAtStop : 0;
  const normalizedLot = roundTo(floorToStep(rawLot, symbolInfo.volume_step), 8);
  const requiredMargin = estimateRequiredMargin({ lotSize: normalizedLot, symbolInfo, entryPrice: candidate.entryPrice });

  const errors = [];
  if ((riskAmount / Math.max(accountBase, 1)) * 100 > env.maxRiskPerTradePercent) {
    errors.push({ code: 'RISK_AMOUNT_EXCEEDS_MAX', message: 'Calculated risk amount exceeds maximum per trade percent' });
  }
  if (normalizedLot < symbolInfo.volume_min) {
    errors.push({ code: 'LOT_SIZE_BELOW_MIN', message: 'Calculated lot size is below symbol minimum volume' });
  }
  if (normalizedLot > symbolInfo.volume_max) {
    errors.push({ code: 'LOT_SIZE_ABOVE_MAX', message: 'Calculated lot size exceeds symbol maximum volume' });
  }
  if (!isStepAligned(normalizedLot, symbolInfo.volume_step)) {
    errors.push({ code: 'LOT_SIZE_STEP_INVALID', message: 'Calculated lot size is not aligned to volume step' });
  }
  if (requiredMargin > account.free_margin) {
    errors.push({ code: 'REQUIRED_MARGIN_EXCEEDS_FREE_MARGIN', message: 'Required margin exceeds free margin' });
  }
  if (dailyTradeCount >= env.maxTradesPerDay) {
    errors.push({ code: 'MAX_TRADES_PER_DAY_REACHED', message: 'Daily trade count limit reached' });
  }

  return {
    valid: errors.length === 0,
    errors,
    accountBase,
    riskAmount: roundTo(riskAmount, 2),
    rawLot: roundTo(rawLot, 8),
    lotSize: normalizedLot,
    requiredMargin: roundTo(requiredMargin, 2),
    monetaryLossPerLotAtStop: roundTo(monetaryLossPerLotAtStop, 6),
  };
};

module.exports = {
  calculateRiskPlan,
};
