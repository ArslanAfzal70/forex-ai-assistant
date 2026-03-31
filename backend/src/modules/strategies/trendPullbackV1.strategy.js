const crypto = require('crypto');
const env = require('../../config/env');
const { resolveStrategyParameters } = require('../../utils/strategyParams');
const { detectSession, timeframeSeconds } = require('../../utils/time');
const {
  atr,
  bodyPercent,
  bodySize,
  candleRange,
  detectFractalSwings,
  emaSeries,
  fromPoints,
  lowerWickSize,
  roundTo,
  rsi,
  toPoints,
  upperWickSize,
} = require('../../utils/math');

const toNumericCandles = (candles = []) => candles.map((candle) => ({
  time: candle.time,
  open: Number(candle.open),
  high: Number(candle.high),
  low: Number(candle.low),
  close: Number(candle.close),
  tick_volume: Number(candle.tick_volume || 0),
}));

const buildFingerprint = (parts) => crypto.createHash('sha1').update(parts.join('|')).digest('hex');

const isBullishEngulfing = (previous, latest) => previous.close < previous.open && latest.close > latest.open && latest.open <= previous.close && latest.close >= previous.open;
const isBearishEngulfing = (previous, latest) => previous.close > previous.open && latest.close < latest.open && latest.open >= previous.close && latest.close <= previous.open;
const isBullishRejectionWick = (candle) => candle.close > candle.open && lowerWickSize(candle) > bodySize(candle) * 1.2;
const isBearishRejectionWick = (candle) => candle.close < candle.open && upperWickSize(candle) > bodySize(candle) * 1.2;
const strongBullishBody = (previous, latest) => latest.close > latest.open && bodyPercent(latest) >= 0.6 && latest.close > previous.high;
const strongBearishBody = (previous, latest) => latest.close < latest.open && bodyPercent(latest) >= 0.6 && latest.close < previous.low;

const getConfirmation = (trendDirection, previous, latest) => {
  if (trendDirection === 'bullish') {
    if (isBullishEngulfing(previous, latest)) {
      return { type: 'bullish_engulfing', strength: 'strong', score: 90 };
    }
    if (isBullishRejectionWick(latest)) {
      return { type: 'bullish_rejection_wick', strength: bodyPercent(latest) >= 0.5 ? 'medium' : 'weak', score: bodyPercent(latest) >= 0.5 ? 72 : 58 };
    }
    if (strongBullishBody(previous, latest)) {
      return { type: 'strong_bullish_body', strength: 'strong', score: 85 };
    }
    return null;
  }
  if (isBearishEngulfing(previous, latest)) {
    return { type: 'bearish_engulfing', strength: 'strong', score: 90 };
  }
  if (isBearishRejectionWick(latest)) {
    return { type: 'bearish_rejection_wick', strength: bodyPercent(latest) >= 0.5 ? 'medium' : 'weak', score: bodyPercent(latest) >= 0.5 ? 72 : 58 };
  }
  if (strongBearishBody(previous, latest)) {
    return { type: 'strong_bearish_body', strength: 'strong', score: 85 };
  }
  return null;
};

const analyzeTrendPullbackV1 = ({ symbol, timeframe, candles, symbolInfo, parameters = {} }) => {
  const rejections = [];
  const allCandles = toNumericCandles(candles);
  const digits = Number(symbolInfo.digits || 5);
  const point = Number(symbolInfo.point || 0.00001);
  const strategyParameters = resolveStrategyParameters(parameters);

  if (allCandles.length < 251) {
    rejections.push({ code: 'INSUFFICIENT_CANDLES', group: 'symbol_config', detail: 'Candle count fetched is below minimum required', numericValue: allCandles.length, thresholdValue: 251 });
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const closedCandles = allCandles.slice(0, -1);
  if (closedCandles.length < 250) {
    rejections.push({ code: 'INSUFFICIENT_COMPLETED_CANDLES', group: 'symbol_config', detail: 'Completed candle count is below minimum required', numericValue: closedCandles.length, thresholdValue: 250 });
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const latest = closedCandles.at(-1);
  const previous = closedCandles.at(-2);
  const closes = closedCandles.map((item) => item.close);
  const ema20Series = emaSeries(closes, 20);
  const ema50Series = emaSeries(closes, 50);
  const ema20 = ema20Series.at(-1);
  const ema50 = ema50Series.at(-1);
  const atrResult = atr(closedCandles, 14);
  const atrValue = atrResult.value;
  const atrPoints = atrValue ? toPoints(atrValue, point) : null;
  const rsiValue = rsi(closedCandles, 14);
  const { swingHighs, swingLows } = detectFractalSwings(closedCandles);

  if (swingHighs.length < 2 || swingLows.length < 2) {
    rejections.push({ code: 'INSUFFICIENT_SWINGS', group: 'strategy_validation', detail: 'Need at least two recent swing highs and lows', numericValue: Math.min(swingHighs.length, swingLows.length), thresholdValue: 2 });
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const latestSwingHigh = swingHighs.at(-1);
  const previousSwingHigh = swingHighs.at(-2);
  const latestSwingLow = swingLows.at(-1);
  const previousSwingLow = swingLows.at(-2);

  let trendDirection = null;
  if (ema20 > ema50 && latestSwingHigh.high > previousSwingHigh.high && latestSwingLow.low > previousSwingLow.low && latest.close > ema20) {
    trendDirection = 'bullish';
  } else if (ema20 < ema50 && latestSwingHigh.high < previousSwingHigh.high && latestSwingLow.low < previousSwingLow.low && latest.close < ema20) {
    trendDirection = 'bearish';
  }

  if (!trendDirection) {
    rejections.push({ code: 'TREND_NOT_CLEAR', group: 'strategy_validation', detail: 'Trend direction is not clear' });
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const bufferPrice = fromPoints(strategyParameters.pullbackZoneBufferPoints, point);
  const bullishEmaTouch = Math.min(Math.abs(latest.low - ema20), Math.abs(latest.close - ema20)) <= bufferPrice;
  const bearishEmaTouch = Math.min(Math.abs(latest.high - ema20), Math.abs(latest.close - ema20)) <= bufferPrice;
  const bullishStructureTouch = Math.min(Math.abs(latest.low - latestSwingLow.low), Math.abs(latest.close - latestSwingLow.low)) <= bufferPrice;
  const bearishStructureTouch = Math.min(Math.abs(latest.high - latestSwingHigh.high), Math.abs(latest.close - latestSwingHigh.high)) <= bufferPrice;
  const touchesEma = trendDirection === 'bullish' ? bullishEmaTouch : bearishEmaTouch;
  const touchesStructure = trendDirection === 'bullish' ? bullishStructureTouch : bearishStructureTouch;

  if (!touchesEma && !touchesStructure) {
    rejections.push({ code: 'PULLBACK_ZONE_NOT_REACHED', group: 'strategy_validation', detail: 'Pullback zone not reached' });
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const confirmation = getConfirmation(trendDirection, previous, latest);
  if (!confirmation) {
    rejections.push({ code: 'CONFIRMATION_NOT_PRESENT', group: 'strategy_validation', detail: 'Confirmation candle not present' });
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const side = trendDirection === 'bullish' ? 'buy' : 'sell';
  const entryPrice = side === 'buy' ? Number(symbolInfo.ask) : Number(symbolInfo.bid);
  const baseStop = trendDirection === 'bullish' ? Math.min(latest.low, latestSwingLow.low) : Math.max(latest.high, latestSwingHigh.high);
  const atrBuffer = Number(atrValue || 0) * strategyParameters.atrMultiplierForSlBuffer;
  const stopLoss = roundTo(trendDirection === 'bullish' ? baseStop - atrBuffer : baseStop + atrBuffer, digits);
  const stopLossDistance = Math.abs(entryPrice - stopLoss);
  const stopLossPoints = toPoints(stopLossDistance, point);
  const rrTarget = Math.max(strategyParameters.minRiskRewardRatio, strategyParameters.targetRiskRewardRatio);
  const takeProfit = roundTo(
    trendDirection === 'bullish' ? entryPrice + (stopLossDistance * rrTarget) : entryPrice - (stopLossDistance * rrTarget),
    digits,
  );
  const takeProfitPoints = toPoints(Math.abs(takeProfit - entryPrice), point);
  const riskRewardRatio = stopLossDistance > 0 ? Math.abs(takeProfit - entryPrice) / stopLossDistance : 0;

  const opposingStructure = trendDirection === 'bullish'
    ? swingHighs.filter((item) => item.high > entryPrice).sort((a, b) => a.high - b.high)[0]
    : swingLows.filter((item) => item.low < entryPrice).sort((a, b) => b.low - a.low)[0];

  const idealZonePrice = trendDirection === 'bullish'
    ? (touchesEma && (!touchesStructure || Math.abs(latest.close - ema20) <= Math.abs(latest.close - latestSwingLow.low)) ? ema20 : latestSwingLow.low)
    : (touchesEma && (!touchesStructure || Math.abs(latest.close - ema20) <= Math.abs(latest.close - latestSwingHigh.high)) ? ema20 : latestSwingHigh.high);

  const distanceToResistancePoints = trendDirection === 'bullish'
    ? (opposingStructure ? roundTo(toPoints(opposingStructure.high - entryPrice, point), 2) : null)
    : roundTo(toPoints(latestSwingHigh.high - entryPrice, point), 2);

  const distanceToSupportPoints = trendDirection === 'bullish'
    ? roundTo(toPoints(entryPrice - latestSwingLow.low, point), 2)
    : (opposingStructure ? roundTo(toPoints(entryPrice - opposingStructure.low, point), 2) : null);

  const entryDistancePoints = roundTo(toPoints(Math.abs(entryPrice - idealZonePrice), point), 2);
  const pullbackDepthPoints = trendDirection === 'bullish'
    ? roundTo(toPoints(latest.close - latestSwingLow.low, point), 2)
    : roundTo(toPoints(latestSwingHigh.high - latest.close, point), 2);

  const swingStructureScore = Math.max(1, Math.min(100, roundTo(
    trendDirection === 'bullish'
      ? toPoints((latestSwingHigh.high - previousSwingHigh.high) + (latestSwingLow.low - previousSwingLow.low), point) * 2
      : toPoints((previousSwingHigh.high - latestSwingHigh.high) + (previousSwingLow.low - latestSwingLow.low), point) * 2,
    2,
  )));
  const momentumScore = Math.max(1, Math.min(100, roundTo((bodyPercent(latest) * 60) + (toPoints(Math.abs(ema20 - ema50), point) * 0.8), 2)));
  const trendStrengthScore = Math.max(1, Math.min(100, roundTo((swingStructureScore * 0.55) + (momentumScore * 0.45), 2)));
  const confluenceScore = Math.max(1, Math.min(100, roundTo((touchesEma ? 35 : 0) + (touchesStructure ? 35 : 0) + (confirmation.score * 0.3), 2)));
  const latestCompletedTime = new Date(latest.time);

  return {
    valid: true,
    rejections,
    candleCount: allCandles.length,
    symbol,
    timeframe,
    side,
    marketDirection: trendDirection,
    trendDirection,
    session: detectSession(new Date(latest.time)),
    entryPrice: roundTo(entryPrice, digits),
    stopLoss,
    takeProfit,
    stopLossPoints: roundTo(stopLossPoints, 2),
    takeProfitPoints: roundTo(takeProfitPoints, 2),
    riskRewardRatio: roundTo(riskRewardRatio, 4),
    atrValue: atrValue ? roundTo(atrValue, digits) : null,
    atrPoints: atrPoints ? roundTo(atrPoints, 2) : null,
    trendStrengthScore,
    momentumScore,
    swingStructureScore,
    confluenceScore,
    confirmationType: confirmation.type,
    confirmationStrength: confirmation.strength,
    confirmationStrengthScore: confirmation.score,
    distanceToResistancePoints,
    distanceToSupportPoints,
    distanceToLastSwingLowPoints: roundTo(toPoints(entryPrice - latestSwingLow.low, point), 2),
    distanceToLastSwingHighPoints: roundTo(toPoints(latestSwingHigh.high - entryPrice, point), 2),
    entryDistancePoints,
    pullbackDepthPoints,
    idealZonePrice: roundTo(idealZonePrice, digits),
    expiresAt: new Date(latestCompletedTime.getTime() + (strategyParameters.setupExpiryCandles * timeframeSeconds(timeframe) * 1000)).toISOString(),
    setupReason: `${trendDirection} trend, pullback into ${touchesEma ? 'EMA20' : 'structure'}, ${confirmation.type}`,
    notes: trendDirection === 'bullish' ? 'Pullback into EMA20 and prior demand zone' : 'Pullback into EMA20 and prior supply zone',
    setupFingerprint: buildFingerprint([
      'trend_pullback_v1',
      symbol,
      timeframe,
      trendDirection,
      latest.time,
      roundTo(entryPrice, digits),
      stopLoss,
      takeProfit,
    ]),
    contextJson: {
      indicators: {
        ema20: roundTo(ema20, digits),
        ema50: roundTo(ema50, digits),
        atr: atrValue ? roundTo(atrValue, digits) : null,
        rsi14: rsiValue ? roundTo(rsiValue, 2) : null,
      },
      structure: {
        latestSwingHigh,
        previousSwingHigh,
        latestSwingLow,
        previousSwingLow,
      },
      pricing: {
        bid: Number(symbolInfo.bid),
        ask: Number(symbolInfo.ask),
        point,
        digits,
        idealZonePrice: roundTo(idealZonePrice, digits),
      },
      candle: {
        latestCompleted: latest,
        previousCompleted: previous,
        currentOpenCandle: allCandles.at(-1),
      },
      strategy: {
        usedClosedCandle: true,
      },
      parameters: strategyParameters,
    },
  };
};

module.exports = {
  analyzeTrendPullbackV1,
};



