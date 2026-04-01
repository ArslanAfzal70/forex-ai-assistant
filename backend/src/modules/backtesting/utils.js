const path = require('path');
const env = require('../../config/env');
const { AppError } = require('../../utils/errors');
const { timeframeSeconds } = require('../../utils/time');

const supportedModes = new Set(['strict_production', 'diagnostic', 'research']);

const parseList = (value = '') => String(value || '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);

const parseScalar = (value) => {
  if (value === undefined || value === null) {
    return value;
  }
  const normalized = String(value).trim();
  if (normalized === '') {
    return normalized;
  }
  if (['true', 'false'].includes(normalized.toLowerCase())) {
    return normalized.toLowerCase() === 'true';
  }
  const numeric = Number(normalized);
  if (Number.isFinite(numeric)) {
    return numeric;
  }
  return normalized;
};

const safeSlug = (value = '') => String(value || '')
  .trim()
  .toLowerCase()
  .replace(/[^a-z0-9_-]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 40);

const buildRunId = (label = '') => {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const suffix = safeSlug(label);
  return suffix ? `bt-${stamp}-${suffix}` : `bt-${stamp}`;
};

const normalizeMode = (value = 'diagnostic') => {
  const mode = String(value || 'diagnostic').trim().toLowerCase();
  if (!supportedModes.has(mode)) {
    throw new AppError('INVALID_BACKTEST_MODE', `Unsupported backtest mode: ${value}`, 422, {
      supportedModes: Array.from(supportedModes),
    });
  }
  return mode;
};

const parseCliArgs = (argv = []) => {
  const config = {
    mode: 'diagnostic',
    symbols: [],
    timeframes: [],
    from: null,
    to: null,
    maxBars: null,
    initialBalance: 100000,
    slippagePoints: 0,
    spreadPoints: null,
    researchAllowBorderline: false,
    verboseOutput: env.backtestOutputVerbose,
    label: '',
    parameterOverrides: {},
  };

  for (const rawArg of argv) {
    if (!rawArg.startsWith('--')) {
      continue;
    }
    const arg = rawArg.slice(2);
    const [key, ...rest] = arg.split('=');
    const rawValue = rest.length ? rest.join('=') : 'true';

    if (key.startsWith('param.')) {
      config.parameterOverrides[key.slice(6)] = parseScalar(rawValue);
      continue;
    }

    switch (key) {
      case 'symbols':
        config.symbols = parseList(rawValue).map((item) => item.toUpperCase());
        break;
      case 'timeframes':
        config.timeframes = parseList(rawValue).map((item) => item.toUpperCase());
        break;
      case 'from':
        config.from = rawValue;
        break;
      case 'to':
        config.to = rawValue;
        break;
      case 'mode':
        config.mode = rawValue;
        break;
      case 'max-bars':
        config.maxBars = Number(rawValue);
        break;
      case 'initial-balance':
        config.initialBalance = Number(rawValue);
        break;
      case 'slippage-points':
        config.slippagePoints = Number(rawValue);
        break;
      case 'spread-points':
        config.spreadPoints = Number(rawValue);
        break;
      case 'research-allow-borderline':
        config.researchAllowBorderline = parseScalar(rawValue) === true;
        break;
      case 'verbose-output':
        config.verboseOutput = parseScalar(rawValue) === true;
        break;
      case 'label':
        config.label = rawValue;
        break;
      default:
        break;
    }
  }

  return normalizeBacktestConfig(config);
};

const normalizeBacktestConfig = (config = {}) => {
  if (!config.from || !config.to) {
    throw new AppError('BACKTEST_RANGE_REQUIRED', 'Backtest requires both from and to ISO timestamps', 422);
  }

  const from = new Date(config.from);
  const to = new Date(config.to);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    throw new AppError('BACKTEST_RANGE_INVALID', 'Backtest from/to must be valid ISO timestamps', 422);
  }
  if (from >= to) {
    throw new AppError('BACKTEST_RANGE_INVALID', 'Backtest from must be earlier than to', 422);
  }

  return {
    mode: normalizeMode(config.mode),
    symbols: Array.isArray(config.symbols) ? config.symbols.map((item) => String(item).toUpperCase()) : [],
    timeframes: Array.isArray(config.timeframes) ? config.timeframes.map((item) => String(item).toUpperCase()) : [],
    from: from.toISOString(),
    to: to.toISOString(),
    maxBars: Number.isFinite(Number(config.maxBars)) && Number(config.maxBars) > 0 ? Number(config.maxBars) : null,
    initialBalance: Number.isFinite(Number(config.initialBalance)) && Number(config.initialBalance) > 0 ? Number(config.initialBalance) : 100000,
    slippagePoints: Number.isFinite(Number(config.slippagePoints)) ? Number(config.slippagePoints) : 0,
    spreadPoints: config.spreadPoints === null || config.spreadPoints === undefined || config.spreadPoints === '' ? null : (Number.isFinite(Number(config.spreadPoints)) ? Number(config.spreadPoints) : null),
    researchAllowBorderline: Boolean(config.researchAllowBorderline),
    verboseOutput: Boolean(config.verboseOutput),
    label: String(config.label || '').trim(),
    parameterOverrides: config.parameterOverrides || {},
    executionTimeframe: 'M5',
    artifactsRoot: path.resolve(env.trainingArtifactsRoot, 'backtests'),
  };
};

const mergeParameters = (base = {}, overrides = {}) => ({ ...base, ...overrides });

const buildSyntheticOpenCandle = (latestClosedCandle, nextOpenTime) => ({
  time: nextOpenTime,
  open: latestClosedCandle.close,
  high: latestClosedCandle.close,
  low: latestClosedCandle.close,
  close: latestClosedCandle.close,
  tick_volume: 0,
});

const buildStrategyCandlesForReplay = (candles, closedIndex, eventTimeIso) => {
  const closedCandles = candles.slice(0, closedIndex + 1);
  const latestClosed = closedCandles.at(-1);
  return [...closedCandles, buildSyntheticOpenCandle(latestClosed, eventTimeIso)];
};

const upperBacktestStatus = (value = 'rejected') => String(value || 'rejected').toUpperCase();

const maybeTimeKey = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const createSignalEvents = ({ candles, timeframe, minimumClosedCandles = 250 }) => {
  const events = [];
  for (let closedIndex = minimumClosedCandles - 1; closedIndex < candles.length - 1; closedIndex += 1) {
    const evaluationTime = maybeTimeKey(candles[closedIndex + 1]?.time);
    if (!evaluationTime) {
      continue;
    }
    events.push({
      closedIndex,
      evaluationTime,
      closedCandleTime: candles[closedIndex].time,
      nextOpenTime: candles[closedIndex + 1].time,
      timeframeSeconds: timeframeSeconds(timeframe),
    });
  }
  return events;
};

module.exports = {
  supportedModes,
  parseCliArgs,
  normalizeBacktestConfig,
  buildRunId,
  mergeParameters,
  buildStrategyCandlesForReplay,
  upperBacktestStatus,
  createSignalEvents,
  safeSlug,
};
