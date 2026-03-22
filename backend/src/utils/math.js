const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

const roundTo = (value, digits = 8) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const toPoints = (priceDistance, point) => Math.abs(priceDistance) / point;
const fromPoints = (points, point) => points * point;

const floorToStep = (value, step) => {
  if (!step) {
    return value;
  }
  return Math.floor(value / step) * step;
};

const isStepAligned = (value, step) => {
  if (!step) {
    return true;
  }
  const rounded = Math.round(value / step);
  return Math.abs(value - rounded * step) < 1e-9;
};

const emaSeries = (values, period) => {
  if (!Array.isArray(values) || values.length < period) {
    return [];
  }
  const multiplier = 2 / (period + 1);
  const result = [];
  let ema = values.slice(0, period).reduce((sum, value) => sum + value, 0) / period;
  result[period - 1] = ema;
  for (let index = period; index < values.length; index += 1) {
    ema = (values[index] - ema) * multiplier + ema;
    result[index] = ema;
  }
  return result;
};

const atr = (candles, period = 14) => {
  if (!Array.isArray(candles) || candles.length <= period) {
    return { value: null, series: [] };
  }
  const trueRanges = [];
  for (let index = 1; index < candles.length; index += 1) {
    const current = candles[index];
    const previous = candles[index - 1];
    const highLow = current.high - current.low;
    const highClose = Math.abs(current.high - previous.close);
    const lowClose = Math.abs(current.low - previous.close);
    trueRanges.push(Math.max(highLow, highClose, lowClose));
  }
  const series = emaSeries(trueRanges, period);
  return {
    value: series[series.length - 1] ?? null,
    series,
  };
};

const rsi = (candles, period = 14) => {
  if (!Array.isArray(candles) || candles.length <= period) {
    return null;
  }
  let gains = 0;
  let losses = 0;
  for (let index = 1; index <= period; index += 1) {
    const change = candles[index].close - candles[index - 1].close;
    if (change >= 0) {
      gains += change;
    } else {
      losses += Math.abs(change);
    }
  }
  let avgGain = gains / period;
  let avgLoss = losses / period;
  for (let index = period + 1; index < candles.length; index += 1) {
    const change = candles[index].close - candles[index - 1].close;
    const gain = change > 0 ? change : 0;
    const loss = change < 0 ? Math.abs(change) : 0;
    avgGain = ((avgGain * (period - 1)) + gain) / period;
    avgLoss = ((avgLoss * (period - 1)) + loss) / period;
  }
  if (avgLoss === 0) {
    return 100;
  }
  const rs = avgGain / avgLoss;
  return 100 - (100 / (1 + rs));
};

const detectFractalSwings = (candles) => {
  const swingHighs = [];
  const swingLows = [];
  for (let index = 2; index < candles.length - 2; index += 1) {
    const candle = candles[index];
    const left1 = candles[index - 1];
    const left2 = candles[index - 2];
    const right1 = candles[index + 1];
    const right2 = candles[index + 2];
    if (
      candle.high > left1.high &&
      candle.high > left2.high &&
      candle.high > right1.high &&
      candle.high > right2.high
    ) {
      swingHighs.push({ ...candle, index });
    }
    if (
      candle.low < left1.low &&
      candle.low < left2.low &&
      candle.low < right1.low &&
      candle.low < right2.low
    ) {
      swingLows.push({ ...candle, index });
    }
  }
  return { swingHighs, swingLows };
};

const bodySize = (candle) => Math.abs(candle.close - candle.open);
const candleRange = (candle) => Math.max(candle.high - candle.low, 1e-10);
const bodyPercent = (candle) => bodySize(candle) / candleRange(candle);

module.exports = {
  clamp,
  roundTo,
  toPoints,
  fromPoints,
  floorToStep,
  isStepAligned,
  emaSeries,
  atr,
  rsi,
  detectFractalSwings,
  bodySize,
  bodyPercent,
};
