const { average, roundTo } = require('../../../utils/math');
const { completedCandlesBetween } = require('../../../utils/time');

const buildOutcomeFeatures = ({ position, setup, closure, pathCandles = [], symbolInfo }) => {
  const direction = position.side;
  const entry = Number(position.open_price || position.openPrice || 0);
  const stopLoss = Number(position.stop_loss || setup?.stop_loss || 0);
  const takeProfit = Number(position.take_profit || setup?.take_profit || 0);
  const point = Number(symbolInfo.point || 0.00001);
  const stopLossDistance = Math.max(Math.abs(entry - stopLoss), point);

  let mfe = 0;
  let mae = 0;
  for (const candle of pathCandles) {
    const high = Number(candle.high || 0);
    const low = Number(candle.low || 0);
    if (direction === 'buy') {
      mfe = Math.max(mfe, high - entry);
      mae = Math.max(mae, entry - low);
    } else {
      mfe = Math.max(mfe, entry - low);
      mae = Math.max(mae, high - entry);
    }
  }

  const tpTouched = direction === 'buy'
    ? pathCandles.some((candle) => Number(candle.high || 0) >= takeProfit)
    : pathCandles.some((candle) => Number(candle.low || 0) <= takeProfit);
  const slTouched = direction === 'buy'
    ? pathCandles.some((candle) => Number(candle.low || 0) <= stopLoss)
    : pathCandles.some((candle) => Number(candle.high || 0) >= stopLoss);

  const almostTpThresholdPoints = roundTo(Math.max(10, Math.abs(takeProfit - entry) / point * 0.1), 2);
  const almostTpBoolean = direction === 'buy'
    ? pathCandles.some((candle) => ((takeProfit - Number(candle.high || 0)) / point) <= almostTpThresholdPoints)
    : pathCandles.some((candle) => ((Number(candle.low || 0) - takeProfit) / point) <= almostTpThresholdPoints);

  const ranges = pathCandles.map((candle) => Math.abs(Number(candle.high || 0) - Number(candle.low || 0)) / point);
  const closePrice = Number(closure.close_price || closure.closePrice || 0);
  const realizedMove = direction === 'buy' ? closePrice - entry : entry - closePrice;
  const targetMove = Math.max(Math.abs(takeProfit - entry), point);
  const exitEfficiencyScore = roundTo(Math.max(0, Math.min(100, (realizedMove / targetMove) * 100)), 2);
  const pathQualityLabel = tpTouched ? 'clean' : (almostTpBoolean ? 'nearly_tp' : (slTouched ? 'stopped' : 'mixed'));

  return {
    outcomeLabel: closure.outcome,
    barsInTrade: completedCandlesBetween(position.opened_at || position.openedAt, closure.closed_at || closure.closedAt, setup?.timeframe || 'M15') || pathCandles.length,
    maxFavorableExcursionPoints: roundTo(mfe / point, 2),
    maxAdverseExcursionPoints: roundTo(mae / point, 2),
    maxFavorableExcursionRr: roundTo(mfe / stopLossDistance, 4),
    maxAdverseExcursionRr: roundTo(mae / stopLossDistance, 4),
    tpTouched,
    slTouched,
    almostTpBoolean,
    almostTpThresholdPoints,
    spreadAtClosePoints: Number(setup?.spread_points || setup?.spreadPoints || 0),
    volatilityAtClose: roundTo(average(ranges.slice(-3)), 4),
    exitEfficiencyScore,
    pathQualityLabel,
    closurePathJson: {
      candleCount: pathCandles.length,
      closePrice,
      mfePoints: roundTo(mfe / point, 2),
      maePoints: roundTo(mae / point, 2),
      recentRanges: ranges.slice(-5),
    },
  };
};

module.exports = {
  buildOutcomeFeatures,
};
