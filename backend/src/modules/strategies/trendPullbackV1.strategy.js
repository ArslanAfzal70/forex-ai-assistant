const crypto = require('crypto');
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

const safeDivide = (numerator, denominator, fallback = 0) => (denominator ? numerator / denominator : fallback);
const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
const makeReason = (code, group, detail, numericValue = null, thresholdValue = null) => ({ code, group, detail, numericValue, thresholdValue });
const makeFlag = (code, group, detail, numericValue = null, thresholdValue = null) => ({ code, group, detail, numericValue, thresholdValue });
const buildInvalidResult = ({ rejections = [], candleCount = 0, contextJson = {} }) => ({
  valid: false,
  rejections,
  candleCount,
  borderlineReasons: [],
  contextJson,
});

const toNumericCandles = (candles = []) => candles.map((candle) => ({
  time: candle.time,
  open: Number(candle.open),
  high: Number(candle.high),
  low: Number(candle.low),
  close: Number(candle.close),
  tick_volume: Number(candle.tick_volume || 0),
}));

const buildFingerprint = (parts) => crypto.createHash('sha1').update(parts.join('|')).digest('hex');

const closeLocationPercent = (candle, trendDirection) => {
  const range = candleRange(candle);
  if (trendDirection === 'bullish') {
    return safeDivide(candle.close - candle.low, range, 0);
  }
  return safeDivide(candle.high - candle.close, range, 0);
};

const isBullishEngulfing = (previous, latest) => previous.close < previous.open && latest.close > latest.open && latest.open <= previous.close && latest.close >= previous.open;
const isBearishEngulfing = (previous, latest) => previous.close > previous.open && latest.close < latest.open && latest.open >= previous.close && latest.close <= previous.open;
const isBullishRejectionWick = (candle, factor = 1.2) => candle.close > candle.open && lowerWickSize(candle) > bodySize(candle) * factor;
const isBearishRejectionWick = (candle, factor = 1.2) => candle.close < candle.open && upperWickSize(candle) > bodySize(candle) * factor;
const strongBullishBody = (previous, latest) => latest.close > latest.open && bodyPercent(latest) >= 0.6 && latest.close > previous.high;
const strongBearishBody = (previous, latest) => latest.close < latest.open && bodyPercent(latest) >= 0.6 && latest.close < previous.low;

const classifyConfirmation = (trendDirection, previous, latest, strategyParameters) => {
  if (!previous || !latest) {
    return { type: 'absent', quality: 'absent', score: 0, strength: 'none' };
  }

  const directional = trendDirection === 'bullish' ? latest.close > latest.open : latest.close < latest.open;
  const bodyPct = bodyPercent(latest);
  const closePct = closeLocationPercent(latest, trendDirection);
  const wickSize = trendDirection === 'bullish' ? lowerWickSize(latest) : upperWickSize(latest);
  const body = bodySize(latest);
  const previousMid = (previous.high + previous.low) / 2;
  const breaksPreviousRange = trendDirection === 'bullish' ? latest.high > previous.high : latest.low < previous.low;
  const closesBeyondPreviousMid = trendDirection === 'bullish' ? latest.close >= previousMid : latest.close <= previousMid;
  const closesBeyondPreviousClose = trendDirection === 'bullish' ? latest.close > previous.close : latest.close < previous.close;
  const closesBeyondPreviousOpen = trendDirection === 'bullish' ? latest.close > previous.open : latest.close < previous.open;

  const strongThreshold = strategyParameters.strongConfirmationThreshold;
  const moderateThreshold = strategyParameters.moderateConfirmationThreshold;

  if (trendDirection === 'bullish' && isBullishEngulfing(previous, latest)) {
    return { type: 'bullish_engulfing', quality: 'strong', score: Math.max(90, strongThreshold + 10), strength: 'strong' };
  }
  if (trendDirection === 'bearish' && isBearishEngulfing(previous, latest)) {
    return { type: 'bearish_engulfing', quality: 'strong', score: Math.max(90, strongThreshold + 10), strength: 'strong' };
  }
  if (trendDirection === 'bullish' && isBullishRejectionWick(latest, 1.05) && closePct >= 0.58) {
    return { type: 'bullish_rejection_wick', quality: 'strong', score: Math.max(84, strongThreshold + 4), strength: 'strong' };
  }
  if (trendDirection === 'bearish' && isBearishRejectionWick(latest, 1.05) && closePct >= 0.58) {
    return { type: 'bearish_rejection_wick', quality: 'strong', score: Math.max(84, strongThreshold + 4), strength: 'strong' };
  }
  if (trendDirection === 'bullish' && strongBullishBody(previous, latest)) {
    return { type: 'strong_bullish_body', quality: 'strong', score: Math.max(85, strongThreshold + 5), strength: 'strong' };
  }
  if (trendDirection === 'bearish' && strongBearishBody(previous, latest)) {
    return { type: 'strong_bearish_body', quality: 'strong', score: Math.max(85, strongThreshold + 5), strength: 'strong' };
  }

  if (directional && bodyPct >= 0.32 && closePct >= 0.58 && (breaksPreviousRange || closesBeyondPreviousMid || closesBeyondPreviousClose)) {
    return {
      type: trendDirection === 'bullish' ? 'bullish_continuation_body' : 'bearish_continuation_body',
      quality: 'moderate',
      score: Math.max(72, moderateThreshold + 10),
      strength: 'medium',
    };
  }
  if (directional && wickSize > Math.max(body * 0.45, candleRange(latest) * 0.12) && closePct >= 0.54) {
    return {
      type: trendDirection === 'bullish' ? 'bullish_zone_reaction' : 'bearish_zone_reaction',
      quality: 'moderate',
      score: Math.max(68, moderateThreshold + 4),
      strength: 'medium',
    };
  }
  if (directional && closesBeyondPreviousClose && (breaksPreviousRange || closesBeyondPreviousOpen || bodyPct >= 0.22)) {
    return {
      type: trendDirection === 'bullish' ? 'bullish_inside_break' : 'bearish_inside_break',
      quality: 'moderate',
      score: Math.max(64, moderateThreshold + 1),
      strength: 'medium',
    };
  }

  if (directional && bodyPct >= 0.15 && closePct >= 0.5) {
    return {
      type: trendDirection === 'bullish' ? 'bullish_directional_close' : 'bearish_directional_close',
      quality: 'weak',
      score: Math.min(moderateThreshold - 1, 58),
      strength: 'weak',
    };
  }
  if (directional && wickSize > Math.max(body * 0.25, candleRange(latest) * 0.08) && closePct >= 0.48) {
    return {
      type: trendDirection === 'bullish' ? 'bullish_soft_rejection' : 'bearish_soft_rejection',
      quality: 'weak',
      score: Math.min(moderateThreshold - 3, 54),
      strength: 'weak',
    };
  }

  return { type: 'absent', quality: 'absent', score: 0, strength: 'none' };
};

const selectMeaningfulSwings = (swings, side, point, minDistancePoints) => {
  const meaningful = [];
  for (const swing of swings) {
    const last = meaningful.at(-1);
    if (!last) {
      meaningful.push(swing);
      continue;
    }

    const priceGap = side === 'high' ? Math.abs(swing.high - last.high) : Math.abs(swing.low - last.low);
    const distancePoints = toPoints(priceGap, point);
    const indexGap = Math.abs(Number(swing.index) - Number(last.index));
    if (distancePoints >= minDistancePoints || indexGap >= 5) {
      meaningful.push(swing);
      continue;
    }

    const replace = side === 'high' ? swing.high >= last.high : swing.low <= last.low;
    if (replace) {
      meaningful[meaningful.length - 1] = swing;
    }
  }
  return meaningful;
};

const getRecentMeaningfulPair = (swings, fallbackSwings) => {
  if (swings.length >= 2) {
    return { latest: swings.at(-1), previous: swings.at(-2) };
  }
  if (fallbackSwings.length >= 2) {
    return { latest: fallbackSwings.at(-1), previous: fallbackSwings.at(-2) };
  }
  return { latest: null, previous: null };
};

const classifyStructureLeg = (delta, trendDirection, supportThresholdPrice, contradictionThresholdPrice) => {
  if (trendDirection === 'bullish') {
    if (delta > supportThresholdPrice) {
      return 'support';
    }
    if (delta < -contradictionThresholdPrice) {
      return 'contradict';
    }
    return 'neutral';
  }
  if (delta < -supportThresholdPrice) {
    return 'support';
  }
  if (delta > contradictionThresholdPrice) {
    return 'contradict';
  }
  return 'neutral';
};

const evaluateStructure = ({ trendDirection, latestSwingHigh, previousSwingHigh, latestSwingLow, previousSwingLow, point, tolerancePoints }) => {
  const tolerancePrice = fromPoints(tolerancePoints, point);
  if (!latestSwingHigh || !previousSwingHigh || !latestSwingLow || !previousSwingLow) {
    return {
      quality: 'weak',
      score: 38,
      contradictory: false,
      supportsHigh: false,
      supportsLow: false,
      highLeg: 'neutral',
      lowLeg: 'neutral',
      detail: 'Meaningful swing structure is incomplete, so EMA bias is carrying the setup',
    };
  }

  const highDelta = Number(latestSwingHigh.high) - Number(previousSwingHigh.high);
  const lowDelta = Number(latestSwingLow.low) - Number(previousSwingLow.low);
  const supportThresholdPrice = Math.max(tolerancePrice * 0.15, 1e-10);
  const contradictionThresholdPrice = Math.max(tolerancePrice * 1.15, supportThresholdPrice * 2);
  const highLeg = classifyStructureLeg(highDelta, trendDirection, supportThresholdPrice, contradictionThresholdPrice);
  const lowLeg = classifyStructureLeg(lowDelta, trendDirection, supportThresholdPrice, contradictionThresholdPrice);
  const contradictory = highLeg === 'contradict' && lowLeg === 'contradict';
  const supportsHigh = highLeg === 'support';
  const supportsLow = lowLeg === 'support';

  if (supportsHigh && supportsLow) {
    return {
      quality: 'strong',
      score: 82,
      contradictory: false,
      supportsHigh,
      supportsLow,
      highLeg,
      lowLeg,
      detail: 'Latest meaningful swing high and low both support continuation',
    };
  }
  if ((supportsHigh && lowLeg !== 'contradict') || (supportsLow && highLeg !== 'contradict')) {
    return {
      quality: 'moderate',
      score: 64,
      contradictory: false,
      supportsHigh,
      supportsLow,
      highLeg,
      lowLeg,
      detail: 'One swing supports continuation while the other remains neutral or mildly noisy',
    };
  }
  if (!contradictory) {
    return {
      quality: 'weak',
      score: 44,
      contradictory: false,
      supportsHigh,
      supportsLow,
      highLeg,
      lowLeg,
      detail: 'EMA bias exists but recent swing structure is weak or noisy',
    };
  }
  return {
    quality: 'contradictory',
    score: 18,
    contradictory: true,
    supportsHigh,
    supportsLow,
    highLeg,
    lowLeg,
    detail: 'Recent meaningful swings clearly conflict with the EMA directional bias',
  };
};

const determineDirectionalBias = ({ ema20, ema50, latest, atrPoints, point, strategyParameters, swingNoiseFilterPoints }) => {
  const primaryTolerancePoints = roundTo(Math.max(strategyParameters.trendCloseTolerancePoints, (atrPoints || strategyParameters.minAtrPoints) * 0.2), 2);
  const secondaryTolerancePoints = roundTo(
    Math.max(primaryTolerancePoints * strategyParameters.trendBiasSecondaryMultiplier, swingNoiseFilterPoints * 0.75),
    2,
  );
  const primaryTolerancePrice = fromPoints(primaryTolerancePoints, point);
  const secondaryTolerancePrice = fromPoints(secondaryTolerancePoints, point);
  const emaGapPoints = roundTo(toPoints(Math.abs(ema20 - ema50), point), 2);

  if (ema20 > ema50) {
    if (latest.close >= (ema20 - primaryTolerancePrice)) {
      return {
        hasBias: true,
        trendDirection: 'bullish',
        quality: 'strong',
        score: 84,
        primaryTolerancePoints,
        secondaryTolerancePoints,
        emaGapPoints,
        detail: 'EMA20 is above EMA50 and the latest close still holds the fast EMA bias',
      };
    }
    if (latest.close >= (ema50 - secondaryTolerancePrice)) {
      return {
        hasBias: true,
        trendDirection: 'bullish',
        quality: 'soft',
        score: 64,
        primaryTolerancePoints,
        secondaryTolerancePoints,
        emaGapPoints,
        detail: 'EMA20 is above EMA50 and price is still inside the secondary tolerance band above EMA50',
      };
    }
  }

  if (ema20 < ema50) {
    if (latest.close <= (ema20 + primaryTolerancePrice)) {
      return {
        hasBias: true,
        trendDirection: 'bearish',
        quality: 'strong',
        score: 84,
        primaryTolerancePoints,
        secondaryTolerancePoints,
        emaGapPoints,
        detail: 'EMA20 is below EMA50 and the latest close still holds the fast EMA bias',
      };
    }
    if (latest.close <= (ema50 + secondaryTolerancePrice)) {
      return {
        hasBias: true,
        trendDirection: 'bearish',
        quality: 'soft',
        score: 64,
        primaryTolerancePoints,
        secondaryTolerancePoints,
        emaGapPoints,
        detail: 'EMA20 is below EMA50 and price is still inside the secondary tolerance band below EMA50',
      };
    }
  }

  return {
    hasBias: false,
    trendDirection: null,
    quality: 'absent',
    score: 0,
    primaryTolerancePoints,
    secondaryTolerancePoints,
    emaGapPoints,
    detail: 'EMA alignment or latest close location does not support a directional bias',
  };
};

const inspectZoneInteraction = ({ candle, trendDirection, zonePrice, strictBufferPrice, proximityBufferPrice, shallowBufferPrice }) => {
  const primaryExtreme = trendDirection === 'bullish' ? candle.low : candle.high;
  const nearestDistance = Math.min(
    Math.abs(primaryExtreme - zonePrice),
    Math.abs(candle.open - zonePrice),
    Math.abs(candle.close - zonePrice),
  );
  const closeDistance = Math.abs(candle.close - zonePrice);
  const wickInteraction = trendDirection === 'bullish'
    ? primaryExtreme <= (zonePrice + proximityBufferPrice)
    : primaryExtreme >= (zonePrice - proximityBufferPrice);
  const closeNearZone = closeDistance <= proximityBufferPrice;
  const strictTouch = nearestDistance <= strictBufferPrice;
  const proximityTouch = nearestDistance <= proximityBufferPrice || (wickInteraction && closeNearZone);
  const shallowTouch = nearestDistance <= shallowBufferPrice || (wickInteraction && closeDistance <= shallowBufferPrice);

  return {
    nearestDistance,
    closeDistance,
    wickInteraction,
    closeNearZone,
    strictTouch,
    proximityTouch,
    shallowTouch,
  };
};

const detectPullbackTouches = ({
  trendDirection,
  closedCandles,
  ema20Series,
  structurePrice,
  strictBufferPrice,
  proximityBufferPrice,
  shallowBufferPrice,
  recentWindowSize,
  point,
  trendStrengthScoreHint,
  shallowTrendThreshold,
}) => {
  const touches = [];
  const attempts = [];
  const startIndex = Math.max(0, closedCandles.length - recentWindowSize);
  for (let index = startIndex; index < closedCandles.length; index += 1) {
    const candle = closedCandles[index];
    const emaValue = ema20Series[index];
    if (!Number.isFinite(Number(emaValue))) {
      continue;
    }

    const emaMetrics = inspectZoneInteraction({
      candle,
      trendDirection,
      zonePrice: emaValue,
      strictBufferPrice,
      proximityBufferPrice,
      shallowBufferPrice,
    });
    const structureMetrics = inspectZoneInteraction({
      candle,
      trendDirection,
      zonePrice: structurePrice,
      strictBufferPrice,
      proximityBufferPrice,
      shallowBufferPrice,
    });

    const strongTrend = trendStrengthScoreHint >= shallowTrendThreshold;
    const candidates = [];
    const evaluateZone = (zoneLabel, zonePrice, metrics) => {
      let touchQuality = null;
      let qualificationScore = 0;
      if (metrics.strictTouch) {
        touchQuality = 'strict';
        qualificationScore = 92;
      } else if (metrics.proximityTouch) {
        touchQuality = 'proximity';
        qualificationScore = 74;
      } else if (strongTrend && metrics.shallowTouch) {
        touchQuality = 'shallow';
        qualificationScore = 62;
      }
      if (!touchQuality) {
        return;
      }
      candidates.push({
        zoneLabel,
        zonePrice,
        touchQuality,
        qualificationScore,
        distancePoints: roundTo(toPoints(metrics.nearestDistance, point), 2),
        closeDistancePoints: roundTo(toPoints(metrics.closeDistance, point), 2),
        wickInteraction: metrics.wickInteraction,
        closeNearZone: metrics.closeNearZone,
      });
    };

    evaluateZone('ema20', emaValue, emaMetrics);
    evaluateZone('structure', structurePrice, structureMetrics);

    attempts.push({
      index,
      time: candle.time,
      emaDistancePoints: roundTo(toPoints(emaMetrics.nearestDistance, point), 2),
      structureDistancePoints: roundTo(toPoints(structureMetrics.nearestDistance, point), 2),
      emaStrictTouch: emaMetrics.strictTouch,
      structureStrictTouch: structureMetrics.strictTouch,
      emaProximityTouch: emaMetrics.proximityTouch,
      structureProximityTouch: structureMetrics.proximityTouch,
      emaShallowTouch: emaMetrics.shallowTouch,
      structureShallowTouch: structureMetrics.shallowTouch,
      strongTrend,
    });

    if (!candidates.length) {
      continue;
    }

    candidates.sort((left, right) => right.qualificationScore - left.qualificationScore || left.distancePoints - right.distancePoints);
    const best = candidates[0];
    touches.push({
      index,
      candle,
      time: candle.time,
      emaTouch: candidates.some((item) => item.zoneLabel === 'ema20'),
      structureTouch: candidates.some((item) => item.zoneLabel === 'structure'),
      zoneType: candidates.length > 1 ? 'ema20_and_structure' : best.zoneLabel,
      zonePrice: best.zonePrice,
      distancePoints: best.distancePoints,
      closeDistancePoints: best.closeDistancePoints,
      touchQuality: best.touchQuality,
      qualificationScore: best.qualificationScore,
      wickInteraction: best.wickInteraction,
      closeNearZone: best.closeNearZone,
    });
  }
  return { touches, attempts };
};

const selectTouchAndConfirmation = ({ trendDirection, closedCandles, touches, strategyParameters, point }) => {
  let best = null;
  const latestClosedIndex = closedCandles.length - 1;
  const maxConfirmationLag = Math.max(0, strategyParameters.setupExpiryCandles - 2);

  for (const touch of touches) {
    for (let index = touch.index; index < closedCandles.length; index += 1) {
      if (index === 0) {
        continue;
      }
      const confirmationAgeCandles = latestClosedIndex - index;
      if (confirmationAgeCandles > maxConfirmationLag) {
        continue;
      }

      const confirmation = classifyConfirmation(trendDirection, closedCandles[index - 1], closedCandles[index], strategyParameters);
      if (confirmation.quality === 'absent') {
        continue;
      }

      const barsSinceTouch = index - touch.index;
      const recencyBoost = Math.max(0, (maxConfirmationLag - confirmationAgeCandles + 1) * 2);
      const score = confirmation.score
        + touch.qualificationScore
        + (touch.zoneType === 'ema20_and_structure' ? 4 : 0)
        + recencyBoost
        - (barsSinceTouch * 2)
        - (confirmationAgeCandles * 10);

      if (!best || score > best.score || (score === best.score && confirmationAgeCandles < best.confirmationAgeCandles) || (score === best.score && index > best.confirmation.index)) {
        best = {
          score,
          confirmationAgeCandles,
          touch: {
            ...touch,
            touchAgeCandles: barsSinceTouch,
            distancePoints: roundTo(toPoints(Math.abs(closedCandles[index].close - touch.zonePrice), point), 2),
          },
          confirmation: {
            ...confirmation,
            index,
            candle: closedCandles[index],
            previous: closedCandles[index - 1],
            time: closedCandles[index].time,
          },
        };
      }
    }
  }
  return best;
};

const buildOpposingStructureCandidates = ({ trendDirection, meaningfulSwingHighs, meaningfulSwingLows, entryPrice, point, swingNoiseFilterPoints }) => {
  const source = trendDirection === 'bullish'
    ? meaningfulSwingHighs.filter((item) => item.high > entryPrice).sort((a, b) => a.high - b.high)
    : meaningfulSwingLows.filter((item) => item.low < entryPrice).sort((a, b) => b.low - a.low);

  return source.map((swing, index) => {
    const previous = source[index - 1] || null;
    const roomPoints = roundTo(toPoints(
      trendDirection === 'bullish' ? swing.high - entryPrice : entryPrice - swing.low,
      point,
    ), 2);
    const priceGapPoints = previous
      ? roundTo(toPoints(
        trendDirection === 'bullish' ? swing.high - previous.high : previous.low - swing.low,
        point,
      ), 2)
      : roomPoints;
    const indexGap = previous ? Math.abs(Number(swing.index) - Number(previous.index)) : Math.abs(Number(swing.index || 0));
    const significanceScore = clamp(roundTo(
      25
        + (safeDivide(roomPoints, Math.max(1, swingNoiseFilterPoints), 0) * 16)
        + (safeDivide(Math.abs(priceGapPoints), Math.max(1, swingNoiseFilterPoints), 0) * 18)
        + (Math.min(indexGap, 12) * 2.5),
      2,
    ), 1, 100);

    return {
      ...swing,
      roomPoints,
      priceGapPoints,
      indexGap,
      significanceScore,
    };
  });
};

const selectOpposingStructure = ({ candidates, stopLossPoints, strategyParameters, swingNoiseFilterPoints }) => {
  const nearest = candidates[0] || null;
  const minMeaningfulRoomPoints = roundTo(Math.max(swingNoiseFilterPoints, strategyParameters.pullbackZoneBufferPoints * 0.75), 2);
  const softMinimumRoomPoints = roundTo(stopLossPoints * strategyParameters.minRiskRewardRatio * strategyParameters.rrMinimumSoftBufferRatio, 2);
  const plausible = candidates.find((candidate) => (
    candidate.roomPoints >= softMinimumRoomPoints
    && (candidate.significanceScore >= 32 || candidate.roomPoints >= minMeaningfulRoomPoints)
  )) || null;
  let selected = candidates.find((candidate) => candidate.roomPoints >= minMeaningfulRoomPoints || candidate.significanceScore >= 48) || nearest;
  let ignoredNearestAsNoise = false;

  if (nearest && plausible && plausible !== nearest && nearest.roomPoints < softMinimumRoomPoints && nearest.significanceScore < 68) {
    selected = plausible;
    ignoredNearestAsNoise = true;
  }

  return {
    selected,
    nearest,
    plausible,
    ignoredNearestAsNoise,
    minMeaningfulRoomPoints,
    softMinimumRoomPoints,
  };
};

const analyzeTrendPullbackV1 = ({ symbol, timeframe, candles, symbolInfo, parameters = {} }) => {
  const rejections = [];
  const allCandles = toNumericCandles(candles);
  const digits = Number(symbolInfo.digits || 5);
  const point = Number(symbolInfo.point || 0.00001);
  const strategyParameters = resolveStrategyParameters(parameters);

  if (allCandles.length < 251) {
    rejections.push(makeReason('INSUFFICIENT_CANDLES', 'symbol_config', 'Candle count fetched is below minimum required', allCandles.length, 251));
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const closedCandles = allCandles.slice(0, -1);
  if (closedCandles.length < 250) {
    rejections.push(makeReason('INSUFFICIENT_COMPLETED_CANDLES', 'symbol_config', 'Completed candle count is below minimum required', closedCandles.length, 250));
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const latest = closedCandles.at(-1);
  const closes = closedCandles.map((item) => item.close);
  const ema20Series = emaSeries(closes, 20);
  const ema50Series = emaSeries(closes, 50);
  const ema20 = ema20Series.at(-1);
  const ema50 = ema50Series.at(-1);
  const atrResult = atr(closedCandles, 14);
  const atrValue = atrResult.value;
  const atrPoints = atrValue ? toPoints(atrValue, point) : null;
  const rsiValue = rsi(closedCandles, 14);
  const rawSwings = detectFractalSwings(closedCandles);

  if (rawSwings.swingHighs.length < 2 || rawSwings.swingLows.length < 2) {
    rejections.push(makeReason('INSUFFICIENT_SWINGS', 'strategy_validation', 'Need at least two recent swing highs and lows', Math.min(rawSwings.swingHighs.length, rawSwings.swingLows.length), 2));
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const swingNoiseFilterPoints = Math.max(strategyParameters.swingNoiseFilterPoints, roundTo((atrPoints || strategyParameters.minAtrPoints) * 0.15, 2));
  const meaningfulSwingHighs = selectMeaningfulSwings(rawSwings.swingHighs, 'high', point, swingNoiseFilterPoints);
  const meaningfulSwingLows = selectMeaningfulSwings(rawSwings.swingLows, 'low', point, swingNoiseFilterPoints);
  const { latest: latestSwingHigh, previous: previousSwingHigh } = getRecentMeaningfulPair(meaningfulSwingHighs, rawSwings.swingHighs);
  const { latest: latestSwingLow, previous: previousSwingLow } = getRecentMeaningfulPair(meaningfulSwingLows, rawSwings.swingLows);

  if (!latestSwingHigh || !previousSwingHigh || !latestSwingLow || !previousSwingLow) {
    rejections.push(makeReason('INSUFFICIENT_MEANINGFUL_SWINGS', 'strategy_validation', 'Meaningful swing structure is unavailable after filtering noise'));
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const closeTolerancePrice = fromPoints(strategyParameters.trendCloseTolerancePoints, point);
  const bullishBias = ema20 > ema50 && latest.close >= (ema20 - closeTolerancePrice);
  const bearishBias = ema20 < ema50 && latest.close <= (ema20 + closeTolerancePrice);
  if (!bullishBias && !bearishBias) {
    rejections.push(makeReason('TREND_NOT_CLEAR', 'strategy_validation', 'Directional bias is missing because EMA alignment and close location do not support a trend'));
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const trendDirection = bullishBias ? 'bullish' : 'bearish';
  const structureEvaluation = evaluateStructure({
    trendDirection,
    latestSwingHigh,
    previousSwingHigh,
    latestSwingLow,
    previousSwingLow,
    point,
    tolerancePoints: Math.max(strategyParameters.trendCloseTolerancePoints, swingNoiseFilterPoints * 0.5),
  });
  if (structureEvaluation.contradictory) {
    rejections.push(makeReason('TREND_NOT_CLEAR', 'strategy_validation', structureEvaluation.detail));
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const emaDistancePoints = roundTo(toPoints(Math.abs(ema20 - ema50), point), 2);
  const emaAlignmentScore = clamp(roundTo(35 + (safeDivide(emaDistancePoints, Math.max(1, atrPoints || strategyParameters.minAtrPoints), 0) * 45), 2), 35, 95);
  const closeBiasScore = trendDirection === 'bullish'
    ? (latest.close >= ema20 ? 85 : 68)
    : (latest.close <= ema20 ? 85 : 68);
  const initialTrendStrengthScore = clamp(roundTo((structureEvaluation.score * 0.5) + (emaAlignmentScore * 0.3) + (closeBiasScore * 0.2), 2), 1, 100);

  const bufferPrice = fromPoints(strategyParameters.pullbackZoneBufferPoints, point);
  const recentWindowSize = Math.max(2, Math.min(5, Math.round(strategyParameters.pullbackConfirmationWindowCandles || 3)));
  const pullbackTouches = detectPullbackTouches({
    trendDirection,
    closedCandles,
    ema20Series,
    structurePrice: trendDirection === 'bullish' ? latestSwingLow.low : latestSwingHigh.high,
    bufferPrice,
    recentWindowSize,
    point,
  });

  if (!pullbackTouches.length) {
    rejections.push(makeReason('PULLBACK_ZONE_NOT_REACHED', 'strategy_validation', 'No recent completed candle touched EMA20 or the structure zone within the allowed window'));
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const setupWindow = selectTouchAndConfirmation({ trendDirection, closedCandles, touches: pullbackTouches, strategyParameters, point });
  if (!setupWindow) {
    rejections.push(makeReason('CONFIRMATION_NOT_PRESENT', 'strategy_validation', 'No meaningful directional confirmation formed after the recent pullback touch'));
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const { touch, confirmation } = setupWindow;
  const side = trendDirection === 'bullish' ? 'buy' : 'sell';
  const entryPrice = side === 'buy' ? Number(symbolInfo.ask) : Number(symbolInfo.bid);
  if (!Number.isFinite(entryPrice) || entryPrice <= 0) {
    rejections.push(makeReason('ENTRY_NOT_DERIVED', 'strategy_validation', 'Entry price could not be derived from current bid/ask'));
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const atrBuffer = Number(atrValue || 0) * strategyParameters.atrMultiplierForSlBuffer;
  const baseStop = trendDirection === 'bullish'
    ? Math.min(confirmation.candle.low, latestSwingLow.low)
    : Math.max(confirmation.candle.high, latestSwingHigh.high);
  const stopLoss = roundTo(trendDirection === 'bullish' ? baseStop - atrBuffer : baseStop + atrBuffer, digits);
  const stopLossDistance = Math.abs(entryPrice - stopLoss);
  const stopLossPoints = roundTo(toPoints(stopLossDistance, point), 2);
  if (!Number.isFinite(stopLoss) || stopLoss <= 0 || stopLossDistance <= 0) {
    rejections.push(makeReason('STOP_LOSS_NOT_DERIVED', 'strategy_validation', 'Stop loss could not be derived from the confirmation candle and structure anchor'));
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const rrTarget = Math.max(strategyParameters.minRiskRewardRatio, strategyParameters.targetRiskRewardRatio);
  const takeProfit = roundTo(
    trendDirection === 'bullish' ? entryPrice + (stopLossDistance * rrTarget) : entryPrice - (stopLossDistance * rrTarget),
    digits,
  );
  const takeProfitPoints = roundTo(toPoints(Math.abs(takeProfit - entryPrice), point), 2);
  const riskRewardRatio = stopLossDistance > 0 ? roundTo(Math.abs(takeProfit - entryPrice) / stopLossDistance, 4) : 0;
  if (!Number.isFinite(takeProfit) || takeProfit <= 0 || takeProfitPoints <= 0) {
    rejections.push(makeReason('TAKE_PROFIT_NOT_DERIVED', 'strategy_validation', 'Take profit could not be derived from the fixed RR target'));
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const opposingStructure = trendDirection === 'bullish'
    ? meaningfulSwingHighs.filter((item) => item.high > entryPrice).sort((a, b) => a.high - b.high)[0]
    : meaningfulSwingLows.filter((item) => item.low < entryPrice).sort((a, b) => b.low - a.low)[0];

  const distanceToResistancePoints = trendDirection === 'bullish'
    ? (opposingStructure ? roundTo(toPoints(opposingStructure.high - entryPrice, point), 2) : null)
    : roundTo(toPoints(latestSwingHigh.high - entryPrice, point), 2);
  const distanceToSupportPoints = trendDirection === 'bullish'
    ? roundTo(toPoints(entryPrice - latestSwingLow.low, point), 2)
    : (opposingStructure ? roundTo(toPoints(entryPrice - opposingStructure.low, point), 2) : null);
  const effectiveTpRoomPoints = trendDirection === 'bullish'
    ? (distanceToResistancePoints ?? takeProfitPoints)
    : (distanceToSupportPoints ?? takeProfitPoints);
  const effectiveRiskRewardRatio = stopLossPoints > 0 ? roundTo(safeDivide(effectiveTpRoomPoints, stopLossPoints, 0), 4) : 0;
  const nearbyStructureLimitsTp = effectiveTpRoomPoints < takeProfitPoints;
  if (effectiveRiskRewardRatio < strategyParameters.minRiskRewardRatio) {
    rejections.push(makeReason('RR_BELOW_MINIMUM', 'strategy_validation', 'Nearby opposing structure leaves less than the minimum required RR', effectiveRiskRewardRatio, strategyParameters.minRiskRewardRatio));
    return { valid: false, rejections, candleCount: allCandles.length };
  }

  const idealZonePrice = roundTo(touch.zonePrice, digits);
  const entryDistancePoints = roundTo(toPoints(Math.abs(entryPrice - idealZonePrice), point), 2);
  const hardEntryDistanceLimit = roundTo(strategyParameters.maxEntryDistancePoints * strategyParameters.entryDistanceBorderlineMultiplier, 2);
  const entryDistanceGrade = entryDistancePoints <= strategyParameters.maxEntryDistancePoints
    ? 'good'
    : (entryDistancePoints <= hardEntryDistanceLimit ? 'stretched' : 'too_far');
  const pullbackDepthPoints = trendDirection === 'bullish'
    ? roundTo(toPoints(confirmation.candle.close - latestSwingLow.low, point), 2)
    : roundTo(toPoints(latestSwingHigh.high - confirmation.candle.close, point), 2);
  const momentumScore = clamp(roundTo((bodyPercent(confirmation.candle) * 55) + (closeLocationPercent(confirmation.candle, trendDirection) * 45), 2), 1, 100);
  const trendStrengthScore = clamp(roundTo((initialTrendStrengthScore * 0.7) + (momentumScore * 0.3), 2), 1, 100);
  const confluenceScore = clamp(roundTo(
    (trendStrengthScore * 0.35)
      + (confirmation.score * 0.35)
      + ((touch.zoneType === 'ema20_and_structure' ? 95 : 75) * 0.15)
      + (Math.max(0, 100 - Math.min(entryDistancePoints, 100)) * 0.15),
    2,
  ), 1, 100);

  const borderlineReasons = [];
  if (structureEvaluation.quality === 'weak') {
    borderlineReasons.push(makeFlag('STRUCTURE_NOISY', 'strategy_validation', structureEvaluation.detail, structureEvaluation.score, strategyParameters.trendStrengthStrongThreshold));
  }
  if (trendStrengthScore < strategyParameters.trendStrengthStrongThreshold) {
    borderlineReasons.push(makeFlag('TREND_WEAK', 'strategy_validation', 'Directional bias exists but trend strength is below the strong threshold', trendStrengthScore, strategyParameters.trendStrengthStrongThreshold));
  }
  if (touch.touchAgeCandles > 0) {
    borderlineReasons.push(makeFlag('PULLBACK_TOUCH_OLD_BUT_VALID', 'strategy_validation', 'Pullback touch happened on an earlier closed candle and confirmation formed later', touch.touchAgeCandles, recentWindowSize - 1));
  }
  if ((trendDirection === 'bullish' && latest.close < ema20) || (trendDirection === 'bearish' && latest.close > ema20)) {
    borderlineReasons.push(makeFlag('CLOSE_NEAR_EMA_TOLERANCE', 'strategy_validation', 'Latest completed close is only acceptable because it is within the EMA tolerance band', roundTo(toPoints(Math.abs(latest.close - ema20), point), 2), strategyParameters.trendCloseTolerancePoints));
  }
  if (confirmation.quality === 'moderate') {
    borderlineReasons.push(makeFlag('CONFIRMATION_MODERATE', 'strategy_validation', 'Confirmation candle is acceptable but not textbook-strong', confirmation.score, strategyParameters.strongConfirmationThreshold));
  }
  if (confirmation.quality === 'weak') {
    borderlineReasons.push(makeFlag('CONFIRMATION_WEAK', 'strategy_validation', 'Confirmation candle is directional but lacks strong momentum or rejection quality', confirmation.score, strategyParameters.moderateConfirmationThreshold));
  }
  if (entryDistanceGrade === 'stretched') {
    borderlineReasons.push(makeFlag('ENTRY_STRETCHED', 'strategy_validation', 'Entry is modestly stretched from the ideal pullback zone', entryDistancePoints, strategyParameters.maxEntryDistancePoints));
  }
  if (nearbyStructureLimitsTp) {
    borderlineReasons.push(makeFlag('NEARBY_STRUCTURE_LIMITS_TP', 'strategy_validation', 'Nearby opposing structure reduces the ideal TP room', effectiveTpRoomPoints, takeProfitPoints));
  }
  if (effectiveRiskRewardRatio < strategyParameters.targetRiskRewardRatio) {
    borderlineReasons.push(makeFlag('RR_BELOW_TARGET', 'strategy_validation', 'Effective RR to nearby structure is below the ideal target even though the minimum RR is still satisfied', effectiveRiskRewardRatio, strategyParameters.targetRiskRewardRatio));
  }

  const confirmationTime = new Date(confirmation.time);
  const expiresAt = new Date(confirmationTime.getTime() + (strategyParameters.setupExpiryCandles * timeframeSeconds(timeframe) * 1000)).toISOString();
  const trendQuality = trendStrengthScore >= strategyParameters.trendStrengthStrongThreshold
    ? 'strong'
    : (trendStrengthScore >= strategyParameters.trendStrengthValidThreshold ? 'moderate' : 'weak');

  return {
    valid: true,
    rejections,
    candleCount: allCandles.length,
    symbol,
    timeframe,
    side,
    marketDirection: trendDirection,
    trendDirection,
    session: detectSession(confirmationTime),
    entryPrice: roundTo(entryPrice, digits),
    stopLoss,
    takeProfit,
    stopLossPoints,
    takeProfitPoints,
    riskRewardRatio,
    effectiveRiskRewardRatio,
    atrValue: atrValue ? roundTo(atrValue, digits) : null,
    atrPoints: atrPoints ? roundTo(atrPoints, 2) : null,
    trendStrengthScore,
    momentumScore,
    swingStructureScore: roundTo(structureEvaluation.score, 2),
    confluenceScore,
    confirmationType: confirmation.type,
    confirmationStrength: confirmation.strength,
    confirmationStrengthScore: confirmation.score,
    confirmationQuality: confirmation.quality,
    distanceToResistancePoints,
    distanceToSupportPoints,
    distanceToLastSwingLowPoints: roundTo(toPoints(entryPrice - latestSwingLow.low, point), 2),
    distanceToLastSwingHighPoints: roundTo(toPoints(latestSwingHigh.high - entryPrice, point), 2),
    effectiveTpRoomPoints: roundTo(effectiveTpRoomPoints, 2),
    nearbyStructureLimitsTp,
    entryDistancePoints,
    entryDistanceGrade,
    pullbackDepthPoints,
    idealZonePrice,
    zoneTouchDetected: true,
    zoneTouchCandleIndex: touch.index,
    confirmationCandleIndex: confirmation.index,
    zoneTouchedAtCandleTime: touch.time,
    confirmationAtCandleTime: confirmation.time,
    pullbackTouchAgeCandles: touch.touchAgeCandles,
    expiresAt,
    setupReason: `${trendDirection} trend, pullback into ${touch.zoneType}, ${confirmation.type}`,
    notes: `${trendQuality} trend with ${confirmation.quality} confirmation from ${touch.zoneType}`,
    setupFingerprint: buildFingerprint([
      'trend_pullback_v1',
      symbol,
      timeframe,
      trendDirection,
      confirmation.time,
      roundTo(entryPrice, digits),
      stopLoss,
      takeProfit,
    ]),
    borderlineReasons,
    contextJson: {
      indicators: {
        ema20: roundTo(ema20, digits),
        ema50: roundTo(ema50, digits),
        atr: atrValue ? roundTo(atrValue, digits) : null,
        rsi14: rsiValue ? roundTo(rsiValue, 2) : null,
        emaDistancePoints,
      },
      structure: {
        latestSwingHigh,
        previousSwingHigh,
        latestSwingLow,
        previousSwingLow,
        meaningfulSwingHighs: meaningfulSwingHighs.slice(-5),
        meaningfulSwingLows: meaningfulSwingLows.slice(-5),
        rawSwingCounts: {
          highs: rawSwings.swingHighs.length,
          lows: rawSwings.swingLows.length,
        },
        quality: structureEvaluation.quality,
        detail: structureEvaluation.detail,
      },
      pullback: {
        zoneTouchDetected: true,
        zoneTouchCandleIndex: touch.index,
        zoneTouchCandleTime: touch.time,
        zoneType: touch.zoneType,
        zoneTouchAgeCandles: touch.touchAgeCandles,
        confirmationWindowCandles: recentWindowSize,
        idealZonePrice,
      },
      confirmation: {
        candleIndex: confirmation.index,
        candleTime: confirmation.time,
        type: confirmation.type,
        quality: confirmation.quality,
        strengthScore: confirmation.score,
      },
      pricing: {
        bid: Number(symbolInfo.bid),
        ask: Number(symbolInfo.ask),
        point,
        digits,
        idealZonePrice,
        effectiveTpRoomPoints: roundTo(effectiveTpRoomPoints, 2),
        effectiveRiskRewardRatio,
        nearbyStructureLimitsTp,
      },
      candle: {
        latestCompleted: latest,
        previousCompleted: closedCandles.at(-2),
        confirmationCandle: confirmation.candle,
        currentOpenCandle: allCandles.at(-1),
      },
      quality: {
        trendQuality,
        structureQuality: structureEvaluation.quality,
        confirmationQuality: confirmation.quality,
        entryDistanceGrade,
        stopLossAdjustedToMinimum: canFloorStopToMinimum,
        borderlineHints: borderlineReasons,
      },
      strategy: {
        usedClosedCandle: true,
        detectedFromConfirmationWindow: true,
      },
      parameters: strategyParameters,
    },
  };
};

module.exports = {
  analyzeTrendPullbackV1,
};






const analyzeTrendPullbackV1Refined = ({ symbol, timeframe, candles, symbolInfo, parameters = {} }) => {
  const rejections = [];
  const allCandles = toNumericCandles(candles);
  const digits = Number(symbolInfo.digits || 5);
  const point = Number(symbolInfo.point || 0.00001);
  const strategyParameters = resolveStrategyParameters(parameters);

  if (allCandles.length < 251) {
    rejections.push(makeReason('INSUFFICIENT_CANDLES', 'symbol_config', 'Candle count fetched is below minimum required', allCandles.length, 251));
    return buildInvalidResult({
      rejections,
      candleCount: allCandles.length,
      contextJson: {
        strategy: { usedClosedCandle: true },
        parameters: strategyParameters,
      },
    });
  }

  const closedCandles = allCandles.slice(0, -1);
  if (closedCandles.length < 250) {
    rejections.push(makeReason('INSUFFICIENT_COMPLETED_CANDLES', 'symbol_config', 'Completed candle count is below minimum required', closedCandles.length, 250));
    return buildInvalidResult({
      rejections,
      candleCount: allCandles.length,
      contextJson: {
        strategy: { usedClosedCandle: true },
        parameters: strategyParameters,
      },
    });
  }

  const latest = closedCandles.at(-1);
  const closes = closedCandles.map((item) => item.close);
  const ema20Series = emaSeries(closes, 20);
  const ema50Series = emaSeries(closes, 50);
  const ema20 = ema20Series.at(-1);
  const ema50 = ema50Series.at(-1);
  const atrResult = atr(closedCandles, 14);
  const atrValue = atrResult.value;
  const atrPoints = atrValue ? toPoints(atrValue, point) : null;
  const rsiValue = rsi(closedCandles, 14);
  const rawSwings = detectFractalSwings(closedCandles);

  if (rawSwings.swingHighs.length < 2 || rawSwings.swingLows.length < 2) {
    rejections.push(makeReason('INSUFFICIENT_SWINGS', 'strategy_validation', 'Need at least two recent swing highs and lows', Math.min(rawSwings.swingHighs.length, rawSwings.swingLows.length), 2));
    return buildInvalidResult({
      rejections,
      candleCount: allCandles.length,
      contextJson: {
        indicators: {
          ema20: Number.isFinite(ema20) ? roundTo(ema20, digits) : null,
          ema50: Number.isFinite(ema50) ? roundTo(ema50, digits) : null,
          atr: atrValue ? roundTo(atrValue, digits) : null,
          rsi14: rsiValue ? roundTo(rsiValue, 2) : null,
        },
        structure: {
          rawSwingCounts: {
            highs: rawSwings.swingHighs.length,
            lows: rawSwings.swingLows.length,
          },
        },
        debug: {
          pointAudit: {
            point,
            digits,
            atrPoints: atrPoints ? roundTo(atrPoints, 2) : null,
          },
        },
        strategy: { usedClosedCandle: true },
        parameters: strategyParameters,
      },
    });
  }

  const swingNoiseFilterPoints = Math.max(strategyParameters.swingNoiseFilterPoints, roundTo((atrPoints || strategyParameters.minAtrPoints) * 0.15, 2));
  const meaningfulSwingHighs = selectMeaningfulSwings(rawSwings.swingHighs, 'high', point, swingNoiseFilterPoints);
  const meaningfulSwingLows = selectMeaningfulSwings(rawSwings.swingLows, 'low', point, swingNoiseFilterPoints);
  const { latest: latestSwingHigh, previous: previousSwingHigh } = getRecentMeaningfulPair(meaningfulSwingHighs, rawSwings.swingHighs);
  const { latest: latestSwingLow, previous: previousSwingLow } = getRecentMeaningfulPair(meaningfulSwingLows, rawSwings.swingLows);
  const directionalBias = determineDirectionalBias({
    ema20,
    ema50,
    latest,
    atrPoints,
    point,
    strategyParameters,
    swingNoiseFilterPoints,
  });

  const baseDebug = {
    pointAudit: {
      point,
      digits,
      spreadPoints: Number(symbolInfo.spread || 0),
      atrPoints: atrPoints ? roundTo(atrPoints, 2) : null,
      trendCloseTolerancePoints: directionalBias.primaryTolerancePoints,
      trendSecondaryTolerancePoints: directionalBias.secondaryTolerancePoints,
      swingNoiseFilterPoints: roundTo(swingNoiseFilterPoints, 2),
    },
  };

  if (!directionalBias.hasBias) {
    rejections.push(makeReason('TREND_NOT_CLEAR', 'strategy_validation', directionalBias.detail));
    return buildInvalidResult({
      rejections,
      candleCount: allCandles.length,
      contextJson: {
        indicators: {
          ema20: roundTo(ema20, digits),
          ema50: roundTo(ema50, digits),
          atr: atrValue ? roundTo(atrValue, digits) : null,
          rsi14: rsiValue ? roundTo(rsiValue, 2) : null,
          emaDistancePoints: directionalBias.emaGapPoints,
        },
        structure: {
          rawSwingCounts: {
            highs: rawSwings.swingHighs.length,
            lows: rawSwings.swingLows.length,
          },
        },
        debug: {
          ...baseDebug,
          trendDecision: {
            rejectedAsTrend: true,
            directionalBias,
            reason: directionalBias.detail,
          },
        },
        strategy: { usedClosedCandle: true },
        parameters: strategyParameters,
      },
    });
  }

  const trendDirection = directionalBias.trendDirection;
  const structureEvaluation = evaluateStructure({
    trendDirection,
    latestSwingHigh,
    previousSwingHigh,
    latestSwingLow,
    previousSwingLow,
    point,
    tolerancePoints: Math.max(strategyParameters.trendCloseTolerancePoints, swingNoiseFilterPoints * 0.5),
  });
  if (structureEvaluation.contradictory) {
    rejections.push(makeReason('TREND_NOT_CLEAR', 'strategy_validation', structureEvaluation.detail));
    return buildInvalidResult({
      rejections,
      candleCount: allCandles.length,
      contextJson: {
        indicators: {
          ema20: roundTo(ema20, digits),
          ema50: roundTo(ema50, digits),
          atr: atrValue ? roundTo(atrValue, digits) : null,
          rsi14: rsiValue ? roundTo(rsiValue, 2) : null,
          emaDistancePoints: directionalBias.emaGapPoints,
        },
        structure: {
          latestSwingHigh,
          previousSwingHigh,
          latestSwingLow,
          previousSwingLow,
          meaningfulSwingHighs: meaningfulSwingHighs.slice(-5),
          meaningfulSwingLows: meaningfulSwingLows.slice(-5),
          quality: structureEvaluation.quality,
          detail: structureEvaluation.detail,
          highLeg: structureEvaluation.highLeg,
          lowLeg: structureEvaluation.lowLeg,
        },
        debug: {
          ...baseDebug,
          trendDecision: {
            rejectedAsTrend: true,
            directionalBias,
            structureEvaluation,
            reason: structureEvaluation.detail,
          },
        },
        strategy: { usedClosedCandle: true },
        parameters: strategyParameters,
      },
    });
  }

  const emaAlignmentScore = clamp(roundTo(28 + (safeDivide(directionalBias.emaGapPoints, Math.max(1, atrPoints || strategyParameters.minAtrPoints), 0) * 50), 2), 28, 92);
  const initialTrendStrengthScore = clamp(roundTo(
    (structureEvaluation.score * 0.45) + (emaAlignmentScore * 0.25) + (directionalBias.score * 0.3),
    2,
  ), 1, 100);
  const proximityBufferPoints = roundTo(strategyParameters.pullbackZoneBufferPoints * strategyParameters.pullbackZoneProximityMultiplier, 2);
  const shallowBufferPoints = roundTo(strategyParameters.pullbackZoneBufferPoints * strategyParameters.pullbackShallowBufferMultiplier, 2);
  const recentWindowSize = Math.max(3, Math.min(8, Math.round(strategyParameters.pullbackConfirmationWindowCandles || 3)));
  const { touches: pullbackTouches, attempts: pullbackAttempts } = detectPullbackTouches({
    trendDirection,
    closedCandles,
    ema20Series,
    structurePrice: trendDirection === 'bullish' ? latestSwingLow.low : latestSwingHigh.high,
    strictBufferPrice: fromPoints(strategyParameters.pullbackZoneBufferPoints, point),
    proximityBufferPrice: fromPoints(proximityBufferPoints, point),
    shallowBufferPrice: fromPoints(shallowBufferPoints, point),
    recentWindowSize,
    point,
    trendStrengthScoreHint: initialTrendStrengthScore,
    shallowTrendThreshold: strategyParameters.pullbackShallowTrendThreshold,
  });

  if (!pullbackTouches.length) {
    rejections.push(makeReason('PULLBACK_ZONE_NOT_REACHED', 'strategy_validation', 'No recent candle came close enough to the EMA or structure zone under the relaxed pullback rules'));
    return buildInvalidResult({
      rejections,
      candleCount: allCandles.length,
      contextJson: {
        indicators: {
          ema20: roundTo(ema20, digits),
          ema50: roundTo(ema50, digits),
          atr: atrValue ? roundTo(atrValue, digits) : null,
          rsi14: rsiValue ? roundTo(rsiValue, 2) : null,
          emaDistancePoints: directionalBias.emaGapPoints,
        },
        structure: {
          latestSwingHigh,
          previousSwingHigh,
          latestSwingLow,
          previousSwingLow,
          quality: structureEvaluation.quality,
          detail: structureEvaluation.detail,
        },
        pullback: {
          zoneTouchDetected: false,
          confirmationWindowCandles: recentWindowSize,
          strictBufferPoints: strategyParameters.pullbackZoneBufferPoints,
          proximityBufferPoints,
          shallowBufferPoints,
          attemptedCandles: pullbackAttempts,
        },
        debug: {
          ...baseDebug,
          trendDecision: {
            rejectedAsTrend: false,
            directionalBias,
            structureEvaluation,
            borderlineEligible: directionalBias.hasBias && !structureEvaluation.contradictory,
          },
          pullbackChecks: {
            rejectedAsPullback: true,
            recentWindowSize,
            strictBufferPoints: strategyParameters.pullbackZoneBufferPoints,
            proximityBufferPoints,
            shallowBufferPoints,
            attempts: pullbackAttempts,
          },
        },
        strategy: { usedClosedCandle: true, detectedFromConfirmationWindow: true },
        parameters: strategyParameters,
      },
    });
  }

  const setupWindow = selectTouchAndConfirmation({ trendDirection, closedCandles, touches: pullbackTouches, strategyParameters, point });
  if (!setupWindow) {
    rejections.push(makeReason('CONFIRMATION_NOT_PRESENT', 'strategy_validation', 'No directional confirmation formed after the relaxed pullback qualification window'));
    return buildInvalidResult({
      rejections,
      candleCount: allCandles.length,
      contextJson: {
        indicators: {
          ema20: roundTo(ema20, digits),
          ema50: roundTo(ema50, digits),
          atr: atrValue ? roundTo(atrValue, digits) : null,
          rsi14: rsiValue ? roundTo(rsiValue, 2) : null,
          emaDistancePoints: directionalBias.emaGapPoints,
        },
        structure: {
          latestSwingHigh,
          previousSwingHigh,
          latestSwingLow,
          previousSwingLow,
          quality: structureEvaluation.quality,
          detail: structureEvaluation.detail,
        },
        pullback: {
          zoneTouchDetected: true,
          confirmationWindowCandles: recentWindowSize,
          touches: pullbackTouches,
          attemptedCandles: pullbackAttempts,
        },
        debug: {
          ...baseDebug,
          confirmationChecks: {
            rejectedAsConfirmation: true,
            reason: 'No directional candle met even the weak confirmation threshold after a valid pullback',
          },
        },
        strategy: { usedClosedCandle: true, detectedFromConfirmationWindow: true },
        parameters: strategyParameters,
      },
    });
  }

  const { touch, confirmation } = setupWindow;
  const side = trendDirection === 'bullish' ? 'buy' : 'sell';
  const entryPrice = side === 'buy' ? Number(symbolInfo.ask) : Number(symbolInfo.bid);
  if (!Number.isFinite(entryPrice) || entryPrice <= 0) {
    rejections.push(makeReason('ENTRY_NOT_DERIVED', 'strategy_validation', 'Entry price could not be derived from current bid/ask'));
    return buildInvalidResult({
      rejections,
      candleCount: allCandles.length,
      contextJson: {
        strategy: { usedClosedCandle: true, detectedFromConfirmationWindow: true },
        parameters: strategyParameters,
      },
    });
  }

  const atrBuffer = Number(atrValue || 0) * strategyParameters.atrMultiplierForSlBuffer;
  const baseStop = trendDirection === 'bullish'
    ? Math.min(confirmation.candle.low, latestSwingLow?.low ?? confirmation.candle.low)
    : Math.max(confirmation.candle.high, latestSwingHigh?.high ?? confirmation.candle.high);
  let stopLoss = roundTo(trendDirection === 'bullish' ? baseStop - atrBuffer : baseStop + atrBuffer, digits);
  let stopLossDistance = Math.abs(entryPrice - stopLoss);
  let stopLossPoints = roundTo(toPoints(stopLossDistance, point), 2);
  const canFloorStopToMinimum = stopLossPoints > 0
    && stopLossPoints < strategyParameters.minStopLossPoints
    && stopLossPoints >= strategyParameters.minStopLossPoints * 0.7;
  if (canFloorStopToMinimum) {
    const minimumStopDistance = fromPoints(strategyParameters.minStopLossPoints, point);
    stopLoss = roundTo(trendDirection === 'bullish' ? entryPrice - minimumStopDistance : entryPrice + minimumStopDistance, digits);
    stopLossDistance = Math.abs(entryPrice - stopLoss);
    stopLossPoints = roundTo(toPoints(stopLossDistance, point), 2);
  }
  if (!Number.isFinite(stopLoss) || stopLoss <= 0 || stopLossDistance <= 0) {
    rejections.push(makeReason('STOP_LOSS_NOT_DERIVED', 'strategy_validation', 'Stop loss could not be derived from the confirmation candle and structure anchor'));
    return buildInvalidResult({
      rejections,
      candleCount: allCandles.length,
      contextJson: {
        strategy: { usedClosedCandle: true, detectedFromConfirmationWindow: true },
        parameters: strategyParameters,
      },
    });
  }

  const rrTarget = Math.max(strategyParameters.minRiskRewardRatio, strategyParameters.targetRiskRewardRatio);
  const takeProfit = roundTo(
    trendDirection === 'bullish' ? entryPrice + (stopLossDistance * rrTarget) : entryPrice - (stopLossDistance * rrTarget),
    digits,
  );
  const takeProfitPoints = roundTo(toPoints(Math.abs(takeProfit - entryPrice), point), 2);
  const riskRewardRatio = stopLossDistance > 0 ? roundTo(Math.abs(takeProfit - entryPrice) / stopLossDistance, 4) : 0;
  if (!Number.isFinite(takeProfit) || takeProfit <= 0 || takeProfitPoints <= 0) {
    rejections.push(makeReason('TAKE_PROFIT_NOT_DERIVED', 'strategy_validation', 'Take profit could not be derived from the fixed RR target'));
    return buildInvalidResult({
      rejections,
      candleCount: allCandles.length,
      contextJson: {
        strategy: { usedClosedCandle: true, detectedFromConfirmationWindow: true },
        parameters: strategyParameters,
      },
    });
  }
  const opposingStructureCandidates = buildOpposingStructureCandidates({
    trendDirection,
    meaningfulSwingHighs,
    meaningfulSwingLows,
    entryPrice,
    point,
    swingNoiseFilterPoints,
  });
  const opposingStructureSelection = selectOpposingStructure({
    candidates: opposingStructureCandidates,
    stopLossPoints,
    strategyParameters,
    swingNoiseFilterPoints,
  });
  const opposingStructure = opposingStructureSelection.selected;

  const distanceToResistancePoints = trendDirection === 'bullish'
    ? (opposingStructure ? opposingStructure.roomPoints : null)
    : roundTo(toPoints((latestSwingHigh?.high ?? entryPrice) - entryPrice, point), 2);
  const distanceToSupportPoints = trendDirection === 'bullish'
    ? roundTo(toPoints(entryPrice - (latestSwingLow?.low ?? entryPrice), point), 2)
    : (opposingStructure ? opposingStructure.roomPoints : null);
  const effectiveTpRoomPoints = trendDirection === 'bullish'
    ? (distanceToResistancePoints ?? takeProfitPoints)
    : (distanceToSupportPoints ?? takeProfitPoints);
  const effectiveRiskRewardRatio = stopLossPoints > 0 ? roundTo(safeDivide(effectiveTpRoomPoints, stopLossPoints, 0), 4) : 0;
  const nearbyStructureLimitsTp = effectiveTpRoomPoints < takeProfitPoints;
  const minimumRequiredRoomPoints = roundTo(stopLossPoints * strategyParameters.minRiskRewardRatio, 2);
  const targetRequiredRoomPoints = roundTo(stopLossPoints * strategyParameters.targetRiskRewardRatio, 2);
  const rrSoftFloor = roundTo(strategyParameters.minRiskRewardRatio * strategyParameters.rrMinimumSoftBufferRatio, 4);
  const minimumRiskRewardPlausible = effectiveRiskRewardRatio >= rrSoftFloor;
  const rrQualification = effectiveRiskRewardRatio >= strategyParameters.minRiskRewardRatio
    ? 'meets_minimum'
    : (minimumRiskRewardPlausible ? 'near_minimum' : 'below_minimum');

  if (!minimumRiskRewardPlausible) {
    rejections.push(makeReason('RR_BELOW_MINIMUM', 'strategy_validation', 'Even the relaxed opposing-structure room still leaves the setup below the minimum RR', effectiveRiskRewardRatio, strategyParameters.minRiskRewardRatio));
    return buildInvalidResult({
      rejections,
      candleCount: allCandles.length,
      contextJson: {
        indicators: {
          ema20: roundTo(ema20, digits),
          ema50: roundTo(ema50, digits),
          atr: atrValue ? roundTo(atrValue, digits) : null,
          rsi14: rsiValue ? roundTo(rsiValue, 2) : null,
          emaDistancePoints: directionalBias.emaGapPoints,
        },
        structure: {
          latestSwingHigh,
          previousSwingHigh,
          latestSwingLow,
          previousSwingLow,
          quality: structureEvaluation.quality,
          detail: structureEvaluation.detail,
        },
        pullback: {
          zoneTouchDetected: true,
          zoneTouchCandleIndex: touch.index,
          zoneTouchCandleTime: touch.time,
          zoneType: touch.zoneType,
          touchQuality: touch.touchQuality,
          attemptedCandles: pullbackAttempts,
        },
        confirmation: {
          candleIndex: confirmation.index,
          candleTime: confirmation.time,
          type: confirmation.type,
          quality: confirmation.quality,
          strengthScore: confirmation.score,
        },
        pricing: {
          bid: Number(symbolInfo.bid),
          ask: Number(symbolInfo.ask),
          point,
          digits,
          effectiveTpRoomPoints: roundTo(effectiveTpRoomPoints, 2),
          effectiveRiskRewardRatio,
          nearbyStructureLimitsTp,
        },
        debug: {
          ...baseDebug,
          rrAnalysis: {
            rejectedAsRr: true,
            minimumRequiredRoomPoints,
            targetRequiredRoomPoints,
            effectiveTpRoomPoints,
            effectiveRiskRewardRatio,
            rrSoftFloor,
            rrQualification,
            opposingStructureCandidates: opposingStructureCandidates.slice(0, 6),
            opposingStructureSelection,
          },
        },
        strategy: { usedClosedCandle: true, detectedFromConfirmationWindow: true },
        parameters: strategyParameters,
      },
    });
  }

  const idealZonePrice = roundTo(touch.zonePrice, digits);
  const entryDistancePoints = roundTo(toPoints(Math.abs(entryPrice - idealZonePrice), point), 2);
  const hardEntryDistanceLimit = roundTo(strategyParameters.maxEntryDistancePoints * strategyParameters.entryDistanceBorderlineMultiplier, 2);
  const entryDistanceGrade = entryDistancePoints <= strategyParameters.maxEntryDistancePoints
    ? 'good'
    : (entryDistancePoints <= hardEntryDistanceLimit ? 'stretched' : 'too_far');
  const pullbackDepthPoints = trendDirection === 'bullish'
    ? roundTo(toPoints(confirmation.candle.close - (latestSwingLow?.low ?? confirmation.candle.low), point), 2)
    : roundTo(toPoints((latestSwingHigh?.high ?? confirmation.candle.high) - confirmation.candle.close, point), 2);
  const momentumScore = clamp(roundTo((bodyPercent(confirmation.candle) * 55) + (closeLocationPercent(confirmation.candle, trendDirection) * 45), 2), 1, 100);
  const trendStrengthScore = clamp(roundTo((initialTrendStrengthScore * 0.72) + (momentumScore * 0.28), 2), 1, 100);
  const confluenceScore = clamp(roundTo(
    (trendStrengthScore * 0.33)
      + (confirmation.score * 0.33)
      + ((touch.zoneType === 'ema20_and_structure' ? 92 : 78) * 0.14)
      + ((touch.touchQuality === 'strict' ? 92 : touch.touchQuality === 'proximity' ? 72 : 60) * 0.1)
      + (Math.max(0, 100 - Math.min(entryDistancePoints, 100)) * 0.1),
    2,
  ), 1, 100);

  const borderlineReasons = [];
  if (directionalBias.quality === 'soft' || structureEvaluation.quality === 'weak') {
    borderlineReasons.push(makeFlag('TREND_WEAK', 'strategy_validation', 'Directional bias exists, but the structure or close location is still weak/noisy', trendStrengthScore, strategyParameters.trendStrengthStrongThreshold));
  }
  if (structureEvaluation.quality === 'weak') {
    borderlineReasons.push(makeFlag('STRUCTURE_NOISY', 'strategy_validation', structureEvaluation.detail, structureEvaluation.score, strategyParameters.trendStrengthStrongThreshold));
  }
  if (touch.touchQuality === 'proximity') {
    borderlineReasons.push(makeFlag('PULLBACK_PROXIMITY_ONLY', 'strategy_validation', 'Pullback qualified on proximity to the zone rather than a strict touch', touch.distancePoints, strategyParameters.pullbackZoneBufferPoints));
  }
  if (touch.touchQuality === 'shallow') {
    borderlineReasons.push(makeFlag('PULLBACK_SHALLOW_TREND', 'strategy_validation', 'Strong-trend shallow pullback was accepted using the extended zone band', touch.distancePoints, shallowBufferPoints));
  }
  if (touch.touchAgeCandles > 0) {
    borderlineReasons.push(makeFlag('PULLBACK_TOUCH_OLD_BUT_VALID', 'strategy_validation', 'Pullback touch happened on an earlier closed candle and confirmation formed later', touch.touchAgeCandles, recentWindowSize - 1));
  }
  if (directionalBias.quality === 'soft' || ((trendDirection === 'bullish' && latest.close < ema20) || (trendDirection === 'bearish' && latest.close > ema20))) {
    borderlineReasons.push(makeFlag('CLOSE_NEAR_EMA_TOLERANCE', 'strategy_validation', 'Latest completed close is only acceptable because it remains inside the EMA tolerance band', roundTo(toPoints(Math.abs(latest.close - ema20), point), 2), directionalBias.secondaryTolerancePoints));
  }
  if (confirmation.quality === 'moderate') {
    borderlineReasons.push(makeFlag('CONFIRMATION_MODERATE', 'strategy_validation', 'Confirmation candle is acceptable but not textbook-strong', confirmation.score, strategyParameters.strongConfirmationThreshold));
  }
  if (confirmation.quality === 'weak') {
    borderlineReasons.push(makeFlag('CONFIRMATION_WEAK', 'strategy_validation', 'Confirmation candle is directional but lacks strong momentum or rejection quality', confirmation.score, strategyParameters.moderateConfirmationThreshold));
  }
  if (entryDistanceGrade === 'stretched') {
    borderlineReasons.push(makeFlag('ENTRY_STRETCHED', 'strategy_validation', 'Entry is modestly stretched from the ideal pullback zone', entryDistancePoints, strategyParameters.maxEntryDistancePoints));
  }
  if (canFloorStopToMinimum) {
    borderlineReasons.push(makeFlag('STOP_LOSS_FLOORED_TO_MINIMUM', 'strategy_validation', 'Stop loss was widened to the configured minimum to keep sizing and execution realistic', stopLossPoints, strategyParameters.minStopLossPoints));
  }
  if (nearbyStructureLimitsTp) {
    borderlineReasons.push(makeFlag('NEARBY_STRUCTURE_LIMITS_TP', 'strategy_validation', 'Nearby opposing structure reduces the ideal TP room', effectiveTpRoomPoints, takeProfitPoints));
  }
  if (rrQualification === 'near_minimum') {
    borderlineReasons.push(makeFlag('RR_NEAR_MINIMUM', 'strategy_validation', 'Effective RR is slightly below the nominal minimum, but still plausible after filtering noisy structure', effectiveRiskRewardRatio, strategyParameters.minRiskRewardRatio));
  }
  if (effectiveRiskRewardRatio < strategyParameters.targetRiskRewardRatio) {
    borderlineReasons.push(makeFlag('RR_BELOW_TARGET', 'strategy_validation', 'Effective RR to nearby structure is below the ideal target even though the setup remains plausible', effectiveRiskRewardRatio, strategyParameters.targetRiskRewardRatio));
  }

  const confirmationTime = new Date(confirmation.time);
  const expiresAt = new Date(confirmationTime.getTime() + (strategyParameters.setupExpiryCandles * timeframeSeconds(timeframe) * 1000)).toISOString();
  const trendQuality = trendStrengthScore >= strategyParameters.trendStrengthStrongThreshold
    ? 'strong'
    : (trendStrengthScore >= strategyParameters.trendStrengthValidThreshold ? 'moderate' : 'weak');

  const debugInfo = {
    ...baseDebug,
    trendDecision: {
      rejectedAsTrend: false,
      directionalBias,
      structureEvaluation,
      initialTrendStrengthScore,
      trendStrengthScore,
      borderlineInsteadOfReject: directionalBias.hasBias && !structureEvaluation.contradictory && (directionalBias.quality === 'soft' || structureEvaluation.quality === 'weak'),
    },
    pullbackChecks: {
      rejectedAsPullback: false,
      recentWindowSize,
      strictBufferPoints: strategyParameters.pullbackZoneBufferPoints,
      proximityBufferPoints,
      shallowBufferPoints,
      attempts: pullbackAttempts,
      selectedTouch: touch,
    },
    rrAnalysis: {
      rejectedAsRr: false,
      minimumRequiredRoomPoints,
      targetRequiredRoomPoints,
      effectiveTpRoomPoints,
      effectiveRiskRewardRatio,
      rrSoftFloor,
      rrQualification,
      minimumRiskRewardPlausible,
      opposingStructureCandidates: opposingStructureCandidates.slice(0, 6),
      opposingStructureSelection,
    },
    borderlinePath: {
      assigned: borderlineReasons.length > 0,
      reasons: borderlineReasons,
      whyNotAssigned: borderlineReasons.length ? [] : ['Setup cleared trend, pullback, confirmation, RR, and stretch grading without borderline flags'],
    },
  };

  return {
    valid: true,
    rejections,
    candleCount: allCandles.length,
    symbol,
    timeframe,
    side,
    marketDirection: trendDirection,
    trendDirection,
    trendBiasQuality: directionalBias.quality,
    pullbackQuality: touch.touchQuality,
    minimumRiskRewardPlausible,
    rrQualification,
    session: detectSession(confirmationTime),
    entryPrice: roundTo(entryPrice, digits),
    stopLoss,
    takeProfit,
    stopLossPoints,
    takeProfitPoints,
    riskRewardRatio,
    effectiveRiskRewardRatio,
    atrValue: atrValue ? roundTo(atrValue, digits) : null,
    atrPoints: atrPoints ? roundTo(atrPoints, 2) : null,
    trendStrengthScore,
    momentumScore,
    swingStructureScore: roundTo(structureEvaluation.score, 2),
    confluenceScore,
    confirmationType: confirmation.type,
    confirmationStrength: confirmation.strength,
    confirmationStrengthScore: confirmation.score,
    confirmationQuality: confirmation.quality,
    distanceToResistancePoints,
    distanceToSupportPoints,
    distanceToLastSwingLowPoints: roundTo(toPoints(entryPrice - (latestSwingLow?.low ?? entryPrice), point), 2),
    distanceToLastSwingHighPoints: roundTo(toPoints((latestSwingHigh?.high ?? entryPrice) - entryPrice, point), 2),
    effectiveTpRoomPoints: roundTo(effectiveTpRoomPoints, 2),
    nearbyStructureLimitsTp,
    entryDistancePoints,
    entryDistanceGrade,
    pullbackDepthPoints,
    idealZonePrice,
    zoneTouchDetected: true,
    zoneTouchCandleIndex: touch.index,
    confirmationCandleIndex: confirmation.index,
    zoneTouchedAtCandleTime: touch.time,
    confirmationAtCandleTime: confirmation.time,
    pullbackTouchAgeCandles: touch.touchAgeCandles,
    expiresAt,
    setupReason: `${trendDirection} bias, ${touch.touchQuality} pullback into ${touch.zoneType}, ${confirmation.type}`,
    notes: `${trendQuality} trend with ${confirmation.quality} confirmation from ${touch.touchQuality} ${touch.zoneType} interaction`,
    setupFingerprint: buildFingerprint([
      'trend_pullback_v1',
      symbol,
      timeframe,
      trendDirection,
      confirmation.time,
      roundTo(entryPrice, digits),
      stopLoss,
      takeProfit,
    ]),
    borderlineReasons,
    contextJson: {
      indicators: {
        ema20: roundTo(ema20, digits),
        ema50: roundTo(ema50, digits),
        atr: atrValue ? roundTo(atrValue, digits) : null,
        rsi14: rsiValue ? roundTo(rsiValue, 2) : null,
        emaDistancePoints: directionalBias.emaGapPoints,
      },
      structure: {
        latestSwingHigh,
        previousSwingHigh,
        latestSwingLow,
        previousSwingLow,
        meaningfulSwingHighs: meaningfulSwingHighs.slice(-5),
        meaningfulSwingLows: meaningfulSwingLows.slice(-5),
        rawSwingCounts: {
          highs: rawSwings.swingHighs.length,
          lows: rawSwings.swingLows.length,
        },
        quality: structureEvaluation.quality,
        detail: structureEvaluation.detail,
        highLeg: structureEvaluation.highLeg,
        lowLeg: structureEvaluation.lowLeg,
      },
      pullback: {
        zoneTouchDetected: true,
        zoneTouchCandleIndex: touch.index,
        zoneTouchCandleTime: touch.time,
        zoneType: touch.zoneType,
        touchQuality: touch.touchQuality,
        zoneTouchAgeCandles: touch.touchAgeCandles,
        confirmationWindowCandles: recentWindowSize,
        idealZonePrice,
        attemptedCandles: pullbackAttempts,
      },
      confirmation: {
        candleIndex: confirmation.index,
        candleTime: confirmation.time,
        type: confirmation.type,
        quality: confirmation.quality,
        strengthScore: confirmation.score,
      },
      pricing: {
        bid: Number(symbolInfo.bid),
        ask: Number(symbolInfo.ask),
        point,
        digits,
        idealZonePrice,
        effectiveTpRoomPoints: roundTo(effectiveTpRoomPoints, 2),
        effectiveRiskRewardRatio,
        nearbyStructureLimitsTp,
        minimumRequiredRoomPoints,
        targetRequiredRoomPoints,
        rrQualification,
        opposingStructure,
      },
      candle: {
        latestCompleted: latest,
        previousCompleted: closedCandles.at(-2),
        confirmationCandle: confirmation.candle,
        currentOpenCandle: allCandles.at(-1),
      },
      quality: {
        trendQuality,
        trendBiasQuality: directionalBias.quality,
        structureQuality: structureEvaluation.quality,
        confirmationQuality: confirmation.quality,
        pullbackQuality: touch.touchQuality,
        rrQualification,
        entryDistanceGrade,
        borderlineHints: borderlineReasons,
      },
      debug: debugInfo,
      strategy: {
        usedClosedCandle: true,
        detectedFromConfirmationWindow: true,
      },
      parameters: strategyParameters,
    },
  };
};

module.exports = {
  analyzeTrendPullbackV1: analyzeTrendPullbackV1Refined,
};




