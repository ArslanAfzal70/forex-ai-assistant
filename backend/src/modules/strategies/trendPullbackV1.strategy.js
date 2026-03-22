const crypto = require('crypto');
const env = require('../../config/env');
const { detectSession, timeframeSeconds } = require('../../utils/time');
const {
  atr,
  bodyPercent,
  detectFractalSwings,
  emaSeries,
  fromPoints,
  roundTo,
  rsi,
  toPoints,
} = require('../../utils/math');

const toNumericCandles = (candles) => candles.map((candle) => ({
  time: candle.time,
  open: Number(candle.open),
  high: Number(candle.high),
  low: Number(candle.low),
  close: Number(candle.close),
  tick_volume: Number(candle.tick_volume),
}));

const isBullishEngulfing = (previous, latest) => (
  previous.close < previous.open &&
  latest.close > latest.open &&
  latest.open <= previous.close &&
  latest.close >= previous.open
);

const isBearishEngulfing = (previous, latest) => (
  previous.close > previous.open &&
  latest.close < latest.open &&
  latest.open >= previous.close &&
  latest.close <= previous.open
);

const isBullishRejectionWick = (candle) => {
  const body = Math.abs(candle.close - candle.open);
  const lowerWick = Math.min(candle.open, candle.close) - candle.low;
  return candle.close > candle.open && lowerWick > body * 1.2;
};

const isBearishRejectionWick = (candle) => {
  const body = Math.abs(candle.close - candle.open);
  const upperWick = candle.high - Math.max(candle.open, candle.close);
  return candle.close < candle.open && upperWick > body * 1.2;
};

const strongBullishBody = (previous, latest) => latest.close > latest.open && bodyPercent(latest) >= 0.6 && latest.close > previous.high;
const strongBearishBody = (previous, latest) => latest.close < latest.open && bodyPercent(latest) >= 0.6 && latest.close < previous.low;

const buildFingerprint = (parts) => crypto.createHash('sha1').update(parts.join('|')).digest('hex');

const analyzeTrendPullbackV1 = ({ symbol, timeframe, candles, symbolInfo }) => {
  const rejections = [];
  const allCandles = toNumericCandles(candles);
  if (allCandles.length < 251) {
    rejections.push({ code: 'INSUFFICIENT_CANDLES', message: 'Candle count fetched is below minimum required' });
    return { valid: false, rejections };
  }

  const closedCandles = allCandles.slice(0, -1);
  if (closedCandles.length < 250) {
    rejections.push({ code: 'INSUFFICIENT_COMPLETED_CANDLES', message: 'Not enough completed candles for strategy evaluation' });
    return { valid: false, rejections };
  }

  const latest = closedCandles.at(-1);
  const previous = closedCandles.at(-2);
  const latestTime = new Date(latest.time);
  const closes = closedCandles.map((candle) => candle.close);
  const ema20Series = emaSeries(closes, 20);
  const ema50Series = emaSeries(closes, 50);
  const ema20 = ema20Series.at(-1);
  const ema50 = ema50Series.at(-1);
  const atrResult = atr(closedCandles, 14);
  const atrValue = atrResult.value;
  const atrPoints = atrValue ? toPoints(atrValue, symbolInfo.point) : null;
  const rsiValue = rsi(closedCandles, 14);
  const { swingHighs, swingLows } = detectFractalSwings(closedCandles);

  if (swingHighs.length < 2 || swingLows.length < 2) {
    rejections.push({ code: 'INSUFFICIENT_SWINGS', message: 'Need at least two recent swing highs and lows' });
    return { valid: false, rejections };
  }

  const latestSwingHigh = swingHighs.at(-1);
  const previousSwingHigh = swingHighs.at(-2);
  const latestSwingLow = swingLows.at(-1);
  const previousSwingLow = swingLows.at(-2);

  let trendDirection = null;
  if (
    ema20 > ema50 &&
    latestSwingHigh.high > previousSwingHigh.high &&
    latestSwingLow.low > previousSwingLow.low &&
    latest.close > ema20
  ) {
    trendDirection = 'bullish';
  } else if (
    ema20 < ema50 &&
    latestSwingHigh.high < previousSwingHigh.high &&
    latestSwingLow.low < previousSwingLow.low &&
    latest.close < ema20
  ) {
    trendDirection = 'bearish';
  }

  if (!trendDirection) {
    rejections.push({ code: 'TREND_NOT_CLEAR', message: 'Trend direction is not clear' });
    return { valid: false, rejections };
  }

  const bufferPrice = fromPoints(env.pullbackZoneBufferPoints, symbolInfo.point);
  const touchesEma = trendDirection === 'bullish'
    ? Math.min(Math.abs(latest.low - ema20), Math.abs(latest.close - ema20)) <= bufferPrice
    : Math.min(Math.abs(latest.high - ema20), Math.abs(latest.close - ema20)) <= bufferPrice;

  const touchesStructure = trendDirection === 'bullish'
    ? Math.min(Math.abs(latest.low - latestSwingLow.low), Math.abs(latest.close - latestSwingLow.low)) <= bufferPrice
    : Math.min(Math.abs(latest.high - latestSwingHigh.high), Math.abs(latest.close - latestSwingHigh.high)) <= bufferPrice;

  if (!touchesEma && !touchesStructure) {
    rejections.push({ code: 'PULLBACK_ZONE_NOT_REACHED', message: 'Pullback zone not reached' });
    return { valid: false, rejections };
  }

  let confirmationType = null;
  let confirmationStrength = 'strong';
  if (trendDirection === 'bullish') {
    if (isBullishEngulfing(previous, latest)) {
      confirmationType = 'bullish_engulfing';
    } else if (isBullishRejectionWick(latest)) {
      confirmationType = 'bullish_rejection_wick';
      confirmationStrength = bodyPercent(latest) >= 0.5 ? 'medium' : 'weak';
    } else if (strongBullishBody(previous, latest)) {
      confirmationType = 'strong_bullish_body';
    }
  } else {
    if (isBearishEngulfing(previous, latest)) {
      confirmationType = 'bearish_engulfing';
    } else if (isBearishRejectionWick(latest)) {
      confirmationType = 'bearish_rejection_wick';
      confirmationStrength = bodyPercent(latest) >= 0.5 ? 'medium' : 'weak';
    } else if (strongBearishBody(previous, latest)) {
      confirmationType = 'strong_bearish_body';
    }
  }

  if (!confirmationType) {
    rejections.push({ code: 'CONFIRMATION_NOT_PRESENT', message: 'Confirmation candle not present' });
    return { valid: false, rejections };
  }

  const side = trendDirection === 'bullish' ? 'buy' : 'sell';
  const entryPrice = side === 'buy' ? Number(symbolInfo.ask) : Number(symbolInfo.bid);
  const baseStop = trendDirection === 'bullish'
    ? Math.min(latest.low, latestSwingLow.low)
    : Math.max(latest.high, latestSwingHigh.high);
  const atrBuffer = (atrValue || 0) * env.atrMultiplierForSlBuffer;
  const stopLoss = roundTo(
    trendDirection === 'bullish' ? baseStop - atrBuffer : baseStop + atrBuffer,
    Number(symbolInfo.digits || 5),
  );
  const stopLossDistance = Math.abs(entryPrice - stopLoss);
  const stopLossPoints = toPoints(stopLossDistance, symbolInfo.point);
  const rrTarget = Math.max(env.minRiskRewardRatio, env.targetRiskRewardRatio);
  const takeProfit = roundTo(
    trendDirection === 'bullish'
      ? entryPrice + (stopLossDistance * rrTarget)
      : entryPrice - (stopLossDistance * rrTarget),
    Number(symbolInfo.digits || 5),
  );
  const riskRewardRatio = stopLossDistance > 0 ? Math.abs(takeProfit - entryPrice) / stopLossDistance : 0;

  const opposingStructure = trendDirection === 'bullish'
    ? swingHighs.filter((item) => item.high > entryPrice).sort((a, b) => a.high - b.high)[0]
    : swingLows.filter((item) => item.low < entryPrice).sort((a, b) => b.low - a.low)[0];

  const distanceToResistancePoints = trendDirection === 'bullish'
    ? (opposingStructure ? toPoints(opposingStructure.high - entryPrice, symbolInfo.point) : null)
    : toPoints(latestSwingHigh.high - entryPrice, symbolInfo.point);

  const distanceToSupportPoints = trendDirection === 'bullish'
    ? toPoints(entryPrice - latestSwingLow.low, symbolInfo.point)
    : (opposingStructure ? toPoints(entryPrice - opposingStructure.low, symbolInfo.point) : null);

  const idealZonePrice = trendDirection === 'bullish' ? Math.min(ema20, latestSwingLow.low) : Math.max(ema20, latestSwingHigh.high);
  const entryDistancePoints = toPoints(entryPrice - idealZonePrice, symbolInfo.point);
  const trendStrengthScore = Math.max(
    1,
    Math.min(
      100,
      Math.round(
        (Math.abs(ema20 - ema50) / symbolInfo.point) * 0.8 +
        (bodyPercent(latest) * 30) +
        (trendDirection === 'bullish'
          ? (latestSwingHigh.high - previousSwingHigh.high + latestSwingLow.low - previousSwingLow.low) / symbolInfo.point
          : (previousSwingHigh.high - latestSwingHigh.high + previousSwingLow.low - latestSwingLow.low) / symbolInfo.point)
      ),
    ),
  );

  const notes = trendDirection === 'bullish'
    ? 'Pullback into EMA20 and prior demand zone'
    : 'Pullback into EMA20 and prior supply zone';

  return {
    valid: true,
    rejections,
    strategyCode: 'trend_pullback_v1',
    symbol,
    timeframe,
    side,
    marketDirection: trendDirection,
    trendDirection,
    session: detectSession(new Date()),
    latestCompletedCandleTime: latest.time,
    entryPrice,
    stopLoss,
    takeProfit,
    stopLossPoints,
    riskRewardRatio: roundTo(riskRewardRatio, 4),
    atrPoints: atrPoints ? roundTo(atrPoints, 2) : null,
    trendStrengthScore,
    confirmationType,
    confirmationStrength,
    distanceToResistancePoints: distanceToResistancePoints ? roundTo(distanceToResistancePoints, 2) : null,
    distanceToSupportPoints: distanceToSupportPoints ? roundTo(distanceToSupportPoints, 2) : null,
    entryDistancePoints: roundTo(entryDistancePoints, 2),
    expiresAt: new Date(latestTime.getTime() + (env.setupExpiryCandles * timeframeSeconds(timeframe) * 1000)).toISOString(),
    setupReason: `${trendDirection} trend, pullback into EMA20/structure, ${confirmationType}`,
    notes,
    setupFingerprint: buildFingerprint([
      'trend_pullback_v1',
      symbol,
      timeframe,
      trendDirection,
      latest.time,
      roundTo(entryPrice, Number(symbolInfo.digits || 5)),
      stopLoss,
      takeProfit,
    ]),
    contextJson: {
      indicators: {
        ema20: roundTo(ema20, Number(symbolInfo.digits || 5)),
        ema50: roundTo(ema50, Number(symbolInfo.digits || 5)),
        atr: atrValue ? roundTo(atrValue, Number(symbolInfo.digits || 5)) : null,
        rsi14: rsiValue ? roundTo(rsiValue, 2) : null,
      },
      swings: {
        latestSwingHigh,
        previousSwingHigh,
        latestSwingLow,
        previousSwingLow,
      },
      strategy: {
        usedClosedCandle: true,
        currentCandleTime: allCandles.at(-1).time,
      },
    },
  };
};

module.exports = {
  analyzeTrendPullbackV1,
};
