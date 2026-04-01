const repository = require('../../db/queries/repository');
const mt5Client = require('../mt5/mt5.client');
const { AppError } = require('../../utils/errors');
const { resolveStrategyParameters } = require('../../utils/strategyParams');
const { runReplayEngine } = require('./engine');
const { buildMetrics } = require('./metrics');
const { writeBacktestArtifacts } = require('./output');
const { buildRunId, mergeParameters, normalizeBacktestConfig } = require('./utils');

const filterWatchedSymbols = (watchedSymbols, config) => watchedSymbols.filter((row) => {
  const symbolMatch = !config.symbols.length || config.symbols.includes(row.symbol);
  const timeframeMatch = !config.timeframes.length || config.timeframes.includes(row.timeframe);
  return symbolMatch && timeframeMatch;
});

const loadMarket = async (watchedSymbol, config) => {
  const [parameterSet, baseSymbolInfo, candleRange, executionCandleRange] = await Promise.all([
    repository.getApplicableParameterSet(null, watchedSymbol.strategy_id, watchedSymbol.symbol, watchedSymbol.timeframe),
    mt5Client.getSymbol(watchedSymbol.symbol),
    mt5Client.getCandlesRange(watchedSymbol.symbol, watchedSymbol.timeframe, config.from, config.to),
    mt5Client.getCandlesRange(watchedSymbol.symbol, config.executionTimeframe, config.from, config.to),
  ]);

  const candles = config.maxBars && candleRange.candles.length > config.maxBars
    ? candleRange.candles.slice(-config.maxBars)
    : candleRange.candles;
  const executionCandles = config.maxBars && executionCandleRange.candles.length > config.maxBars
    ? executionCandleRange.candles.slice(-config.maxBars)
    : executionCandleRange.candles;

  if (candles.length < 251) {
    throw new AppError('BACKTEST_INSUFFICIENT_CANDLES', `Not enough candles for ${watchedSymbol.symbol} ${watchedSymbol.timeframe}`, 422, {
      symbol: watchedSymbol.symbol,
      timeframe: watchedSymbol.timeframe,
      candles: candles.length,
      required: 251,
    });
  }
  if (executionCandles.length < 3) {
    throw new AppError('BACKTEST_INSUFFICIENT_EXECUTION_BARS', `Not enough execution candles for ${watchedSymbol.symbol} ${config.executionTimeframe}`, 422, {
      symbol: watchedSymbol.symbol,
      timeframe: config.executionTimeframe,
      candles: executionCandles.length,
      required: 3,
    });
  }

  const strategyParameters = resolveStrategyParameters(mergeParameters(parameterSet?.params_json || {}, config.parameterOverrides));
  return {
    watchedSymbol,
    parameterSetVersion: parameterSet?.parameter_set_version || watchedSymbol.active_parameter_set_version,
    strategyParameters,
    baseSymbolInfo,
    spreadPoints: config.spreadPoints ?? Number(baseSymbolInfo.spread || 0),
    candles,
    executionCandles,
  };
};

const buildConfigSnapshot = ({ config, markets, runId, createdAt }) => ({
  runId,
  createdAt,
  strategyName: 'trend_pullback_v1',
  mode: config.mode,
  from: config.from,
  to: config.to,
  initialBalance: config.initialBalance,
  slippagePoints: config.slippagePoints,
  globalSpreadPointsOverride: config.spreadPoints,
  researchAllowBorderline: config.researchAllowBorderline,
  executionTimeframe: config.executionTimeframe,
  verboseOutput: config.verboseOutput,
  parameterOverrides: config.parameterOverrides,
  markets: markets.map((market) => ({
    symbol: market.watchedSymbol.symbol,
    timeframe: market.watchedSymbol.timeframe,
    priority: market.watchedSymbol.priority,
    strategyCode: market.watchedSymbol.strategy_code,
    rulesVersion: market.watchedSymbol.active_rules_version,
    parameterSetVersion: market.parameterSetVersion,
    spreadPointsAssumption: market.spreadPoints,
    candleCount: market.candles.length,
    executionCandleCount: market.executionCandles.length,
  })),
});

const buildCountsSummary = (metrics) => ({
  totalMarkets: metrics.totalMarkets,
  totalHistoricalCandlesLoaded: metrics.totalHistoricalCandlesLoaded,
  totalCandlesProcessed: metrics.totalCandlesProcessed,
  totalSetupsEvaluated: metrics.totalSetupsEvaluated,
  totalRejected: metrics.totalRejected,
  totalBorderline: metrics.totalBorderline,
  totalValidated: metrics.totalValidated,
  totalExecutionReady: metrics.totalExecutionReady,
  totalSimulatedTrades: metrics.totalSimulatedTrades,
  wins: metrics.wins,
  losses: metrics.losses,
  breakeven: metrics.breakeven,
});

const buildMetricsSummary = (metrics) => ({
  winRatePercent: metrics.winRatePercent,
  lossRatePercent: metrics.lossRatePercent,
  profitFactor: metrics.profitFactor,
  expectancy: metrics.expectancy,
  maxDrawdownAmount: metrics.maxDrawdownAmount,
  maxDrawdownPercent: metrics.maxDrawdownPercent,
  startingBalance: metrics.startingBalance,
  endingBalance: metrics.endingBalance,
  totalPnl: metrics.totalPnl,
  averageRiskReward: metrics.averageRiskReward,
  averageWin: metrics.averageWin,
  averageLoss: metrics.averageLoss,
  performanceBySymbol: metrics.performanceBySymbol,
  performanceByTimeframe: metrics.performanceByTimeframe,
  performanceBySession: metrics.performanceBySession,
  performanceByHour: metrics.performanceByHour,
  rejectionCountsBySymbolTimeframe: metrics.rejectionCountsBySymbolTimeframe,
  validationConversionRates: metrics.validationConversionRates,
});

const buildMarketsSummary = (configSnapshot) => ({
  totalMarkets: configSnapshot.markets.length,
  symbols: Array.from(new Set(configSnapshot.markets.map((market) => market.symbol))).sort(),
  timeframes: Array.from(new Set(configSnapshot.markets.map((market) => market.timeframe))).sort(),
  markets: configSnapshot.markets,
});

const buildSummary = ({ runId, createdAt, config, configSnapshot, metrics, rejectionBreakdown, borderlineBreakdown }) => ({
  runId,
  createdAt,
  mode: config.mode,
  strategyName: 'trend_pullback_v1',
  dateRange: {
    from: config.from,
    to: config.to,
  },
  marketsSummary: buildMarketsSummary(configSnapshot),
  configSnapshot,
  countsSummary: buildCountsSummary(metrics),
  metricsSummary: buildMetricsSummary(metrics),
  rejectionBreakdown,
  borderlineBreakdown,
});

const runBacktest = async (inputConfig = {}) => {
  const config = normalizeBacktestConfig(inputConfig);
  const watchedSymbols = filterWatchedSymbols(await repository.getActiveWatchedSymbols(null), config);
  if (!watchedSymbols.length) {
    throw new AppError('BACKTEST_NO_MARKETS', 'No active watched symbols matched the requested filters', 404, {
      symbols: config.symbols,
      timeframes: config.timeframes,
    });
  }

  const markets = [];
  for (const watchedSymbol of watchedSymbols) {
    markets.push(await loadMarket(watchedSymbol, config));
  }

  const runId = buildRunId(config.label || `${config.mode}-${config.symbols.join('-') || 'watchlist'}`);
  const createdAt = new Date().toISOString();
  const replayResult = await runReplayEngine({ markets, config });
  const metrics = buildMetrics({
    config,
    markets,
    steps: replayResult.steps,
    trades: replayResult.trades,
    endingBalance: replayResult.endingBalance,
  });
  const configSnapshot = buildConfigSnapshot({ config, markets, runId, createdAt });
  const rejectionBreakdown = metrics.topRejectionReasons;
  const borderlineBreakdown = metrics.topBorderlineReasons;
  const summary = buildSummary({
    runId,
    createdAt,
    config,
    configSnapshot,
    metrics,
    rejectionBreakdown,
    borderlineBreakdown,
  });

  const artifacts = await writeBacktestArtifacts({
    artifactsRoot: config.artifactsRoot,
    runId,
    verboseOutput: config.verboseOutput,
    summary,
    setups: replayResult.steps,
    trades: replayResult.trades,
    manifest: {
      runId,
      createdAt,
      mode: config.mode,
      strategyName: 'trend_pullback_v1',
      range: { from: config.from, to: config.to },
      totalMarkets: markets.length,
    },
    configSnapshot,
    metrics,
    rejectionBreakdown,
    borderlineBreakdown,
  });

  return {
    runId,
    config: configSnapshot,
    summary,
    metrics,
    paths: artifacts.paths,
  };
};

module.exports = {
  runBacktest,
};
