const { roundTo } = require('../../utils/math');

const increment = (map, key, amount = 1) => {
  map.set(key, (map.get(key) || 0) + amount);
};

const topCounts = (items = [], limit = 20) => {
  const counts = new Map();
  for (const item of items) {
    increment(counts, item);
  }
  return Array.from(counts.entries())
    .map(([code, count]) => ({ code, count }))
    .sort((left, right) => right.count - left.count || left.code.localeCompare(right.code))
    .slice(0, limit);
};

const buildPerformanceBreakdown = (trades, keySelector) => {
  const buckets = new Map();
  for (const trade of trades) {
    const key = keySelector(trade) || 'unknown';
    if (!buckets.has(key)) {
      buckets.set(key, []);
    }
    buckets.get(key).push(trade);
  }

  return Array.from(buckets.entries()).map(([key, items]) => {
    const wins = items.filter((item) => item.outcome === 'win').length;
    const losses = items.filter((item) => item.outcome === 'loss').length;
    const breakeven = items.filter((item) => item.outcome === 'breakeven').length;
    const totalPnl = roundTo(items.reduce((sum, item) => sum + Number(item.pnlAmount || 0), 0), 2);
    const grossProfit = items.filter((item) => Number(item.pnlAmount || 0) > 0).reduce((sum, item) => sum + Number(item.pnlAmount || 0), 0);
    const grossLoss = Math.abs(items.filter((item) => Number(item.pnlAmount || 0) < 0).reduce((sum, item) => sum + Number(item.pnlAmount || 0), 0));
    return {
      key,
      trades: items.length,
      wins,
      losses,
      breakeven,
      winRatePercent: items.length ? roundTo((wins / items.length) * 100, 2) : 0,
      totalPnl,
      expectancy: items.length ? roundTo(totalPnl / items.length, 4) : 0,
      profitFactor: grossLoss > 0 ? roundTo(grossProfit / grossLoss, 4) : (grossProfit > 0 ? null : 0),
    };
  }).sort((left, right) => right.totalPnl - left.totalPnl || left.key.localeCompare(right.key));
};

const buildValidationConversion = (steps) => {
  const buckets = new Map();
  for (const step of steps) {
    const key = `${step.symbol}|${step.timeframe}`;
    if (!buckets.has(key)) {
      buckets.set(key, []);
    }
    buckets.get(key).push(step);
  }

  return Array.from(buckets.entries()).map(([key, items]) => {
    const [symbol, timeframe] = key.split('|');
    const total = items.length;
    const rejected = items.filter((item) => item.liveStatus === 'rejected').length;
    const borderline = items.filter((item) => item.liveStatus === 'borderline').length;
    const validated = items.filter((item) => item.liveStatus === 'validated').length;
    const executionReady = items.filter((item) => item.executionReady).length;
    const executed = items.filter((item) => item.simulation.executed).length;
    return {
      symbol,
      timeframe,
      totalEvaluated: total,
      rejected,
      borderline,
      validated,
      executionReady,
      executed,
      rejectedRatePercent: total ? roundTo((rejected / total) * 100, 2) : 0,
      borderlineRatePercent: total ? roundTo((borderline / total) * 100, 2) : 0,
      validatedRatePercent: total ? roundTo((validated / total) * 100, 2) : 0,
      executionReadyRatePercent: total ? roundTo((executionReady / total) * 100, 2) : 0,
    };
  }).sort((left, right) => left.symbol.localeCompare(right.symbol) || left.timeframe.localeCompare(right.timeframe));
};

const buildDrawdown = (initialBalance, trades) => {
  let equity = Number(initialBalance || 0);
  let peak = equity;
  let maxDrawdown = 0;
  for (const trade of trades.sort((left, right) => new Date(left.closedAt) - new Date(right.closedAt))) {
    equity += Number(trade.pnlAmount || 0);
    peak = Math.max(peak, equity);
    maxDrawdown = Math.max(maxDrawdown, peak - equity);
  }
  return {
    amount: roundTo(maxDrawdown, 2),
    percent: peak > 0 ? roundTo((maxDrawdown / peak) * 100, 2) : 0,
  };
};

const buildMetrics = ({ config, markets, steps, trades, endingBalance }) => {
  const closedTrades = trades.filter((trade) => trade.status === 'CLOSED');
  const wins = closedTrades.filter((trade) => trade.outcome === 'win');
  const losses = closedTrades.filter((trade) => trade.outcome === 'loss');
  const breakeven = closedTrades.filter((trade) => trade.outcome === 'breakeven');
  const grossProfit = wins.reduce((sum, trade) => sum + Number(trade.pnlAmount || 0), 0);
  const grossLoss = Math.abs(losses.reduce((sum, trade) => sum + Number(trade.pnlAmount || 0), 0));
  const totalPnl = roundTo(closedTrades.reduce((sum, trade) => sum + Number(trade.pnlAmount || 0), 0), 2);
  const drawdown = buildDrawdown(config.initialBalance, closedTrades);
  const rejectionReasons = steps.flatMap((step) => step.hardRejects.map((reason) => reason.code));
  const borderlineReasons = steps.flatMap((step) => step.borderlineFlags.map((reason) => reason.code));

  return {
    totalMarkets: markets.length,
    totalHistoricalCandlesLoaded: markets.reduce((sum, market) => sum + market.candles.length + market.executionCandles.length, 0),
    totalCandlesProcessed: steps.length,
    totalSetupsEvaluated: steps.length,
    totalRejected: steps.filter((step) => step.liveStatus === 'rejected').length,
    totalBorderline: steps.filter((step) => step.liveStatus === 'borderline').length,
    totalValidated: steps.filter((step) => step.liveStatus === 'validated').length,
    totalExecutionReady: steps.filter((step) => step.executionReady).length,
    totalSimulatedTrades: trades.length,
    wins: wins.length,
    losses: losses.length,
    breakeven: breakeven.length,
    winRatePercent: closedTrades.length ? roundTo((wins.length / closedTrades.length) * 100, 2) : 0,
    lossRatePercent: closedTrades.length ? roundTo((losses.length / closedTrades.length) * 100, 2) : 0,
    profitFactor: grossLoss > 0 ? roundTo(grossProfit / grossLoss, 4) : (grossProfit > 0 ? null : 0),
    expectancy: closedTrades.length ? roundTo(totalPnl / closedTrades.length, 4) : 0,
    maxDrawdownAmount: drawdown.amount,
    maxDrawdownPercent: drawdown.percent,
    startingBalance: roundTo(config.initialBalance, 2),
    endingBalance: roundTo(endingBalance, 2),
    totalPnl,
    averageRiskReward: closedTrades.length ? roundTo(closedTrades.reduce((sum, trade) => sum + Number(trade.realizedRiskReward || 0), 0) / closedTrades.length, 4) : 0,
    averageWin: wins.length ? roundTo(wins.reduce((sum, trade) => sum + Number(trade.pnlAmount || 0), 0) / wins.length, 4) : 0,
    averageLoss: losses.length ? roundTo(losses.reduce((sum, trade) => sum + Number(trade.pnlAmount || 0), 0) / losses.length, 4) : 0,
    performanceBySymbol: buildPerformanceBreakdown(closedTrades, (trade) => trade.symbol),
    performanceByTimeframe: buildPerformanceBreakdown(closedTrades, (trade) => trade.timeframe),
    performanceBySession: buildPerformanceBreakdown(closedTrades, (trade) => trade.session),
    performanceByHour: buildPerformanceBreakdown(closedTrades, (trade) => String(trade.hourOfDay)),
    topRejectionReasons: topCounts(rejectionReasons),
    topBorderlineReasons: topCounts(borderlineReasons),
    rejectionCountsBySymbolTimeframe: buildValidationConversion(steps).map((row) => ({
      symbol: row.symbol,
      timeframe: row.timeframe,
      rejected: row.rejected,
    })),
    validationConversionRates: buildValidationConversion(steps),
  };
};

module.exports = {
  buildMetrics,
};
