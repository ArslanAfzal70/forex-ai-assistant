const { roundTo } = require('../../../utils/math');

const buildSetupFeatures = ({ candidate, ruleEvaluation, marketState }) => {
  const latest = candidate?.contextJson?.candle?.latestCompleted || {};
  const indicators = candidate?.contextJson?.indicators || {};
  const point = Number(marketState.symbolInfo.point || 0.00001);
  const candleBodyPoints = Math.abs(Number(latest.close || 0) - Number(latest.open || 0)) / point;
  const candleUpperWickPoints = (Number(latest.high || 0) - Math.max(Number(latest.open || 0), Number(latest.close || 0))) / point;
  const candleLowerWickPoints = (Math.min(Number(latest.open || 0), Number(latest.close || 0)) - Number(latest.low || 0)) / point;
  const candleRangePoints = (Number(latest.high || 0) - Number(latest.low || 0)) / point;

  return {
    trendDirection: candidate?.trendDirection || null,
    sessionName: ruleEvaluation.session,
    hourOfDay: ruleEvaluation.currentHourUtc,
    dayOfWeek: new Date(candidate?.contextJson?.candle?.latestCompleted?.time || Date.now()).getUTCDay(),
    ema20: indicators.ema20 ?? null,
    ema50: indicators.ema50 ?? null,
    emaDistancePoints: indicators.ema20 && indicators.ema50 ? roundTo(Math.abs(Number(indicators.ema20) - Number(indicators.ema50)) / point, 2) : null,
    atrValue: candidate?.atrValue ?? null,
    atrPercentile: candidate?.atrPoints ? roundTo(Math.min(candidate.atrPoints / Math.max(1, marketState.config.maxAtrPoints), 1), 4) : null,
    spreadPercentile: roundTo(Math.min(Number(marketState.symbolInfo.spread || 0) / Math.max(1, marketState.config.maxSpreadPoints), 1), 4),
    candleBodyPoints: roundTo(candleBodyPoints, 2),
    candleUpperWickPoints: roundTo(candleUpperWickPoints, 2),
    candleLowerWickPoints: roundTo(candleLowerWickPoints, 2),
    candleRangePoints: roundTo(candleRangePoints, 2),
    pullbackDepthPoints: candidate?.pullbackDepthPoints ?? null,
    entryDistancePoints: candidate?.entryDistancePoints ?? null,
    stopLossPoints: candidate?.stopLossPoints ?? null,
    takeProfitPoints: candidate?.takeProfitPoints ?? null,
    distanceToSupportPoints: candidate?.distanceToSupportPoints ?? null,
    distanceToResistancePoints: candidate?.distanceToResistancePoints ?? null,
    distanceToLastSwingLowPoints: candidate?.distanceToLastSwingLowPoints ?? null,
    distanceToLastSwingHighPoints: candidate?.distanceToLastSwingHighPoints ?? null,
    swingStructureScore: candidate?.swingStructureScore ?? null,
    momentumScore: candidate?.momentumScore ?? null,
    volatilityRegime: candidate?.atrPoints >= marketState.config.maxAtrPoints * 0.85 ? 'elevated' : (candidate?.atrPoints <= marketState.config.minAtrPoints * 1.2 ? 'compressed' : 'normal'),
    marketRegime: candidate?.trendStrengthScore >= 70 ? 'trending' : 'mixed',
    confirmationStrengthScore: candidate?.confirmationStrengthScore ?? null,
    entryQualityScore: roundTo(Math.max(1, 100 - Number(candidate?.entryDistancePoints || 0)), 2),
    confluenceScore: candidate?.confluenceScore ?? null,
    nearbyNewsRisk: false,
    rulePassCount: Math.max(0, 6 - ruleEvaluation.hardRejects.length),
    borderlineFlagCount: ruleEvaluation.borderlineFlags.length,
  };
};

module.exports = {
  buildSetupFeatures,
};
