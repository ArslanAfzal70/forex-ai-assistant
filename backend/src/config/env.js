const path = require('path');
const dotenv = require('dotenv');

const backendRoot = path.resolve(__dirname, '..', '..');
const projectRoot = path.resolve(backendRoot, '..');

dotenv.config({ path: path.resolve(backendRoot, '.env') });

const parseBoolean = (value, fallback) => {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
};

const parseNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parseList = (value, fallback = []) => {
  if (!value) {
    return [...fallback];
  }
  return String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
};

const env = {
  backendRoot,
  projectRoot,
  trainingArtifactsRoot: process.env.TRAINING_ARTIFACTS_ROOT || path.resolve(projectRoot, 'training-artifacts'),
  backtestOutputVerbose: parseBoolean(process.env.BACKTEST_OUTPUT_VERBOSE, false),
  port: parseNumber(process.env.APP_PORT || process.env.PORT, 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  appTimezone: process.env.APP_TIMEZONE || 'UTC',
  logLevel: process.env.LOG_LEVEL || 'info',
  databaseUrl: process.env.DATABASE_URL || 'postgresql://postgres:postgres@127.0.0.1:5432/forex_ai',
  pythonMt5ServiceUrl: process.env.PYTHON_MT5_SERVICE_URL || 'http://127.0.0.1:8000',

  demoOnly: parseBoolean(process.env.DEMO_ONLY, true),
  autoExecutionEnabled: parseBoolean(process.env.AUTO_EXECUTION_ENABLED, false),
  openAiEnabled: parseBoolean(process.env.OPENAI_ENABLED, false),
  learningEnabled: parseBoolean(process.env.LEARNING_ENABLED, false),
  modelPromotionEnabled: parseBoolean(process.env.MODEL_PROMOTION_ENABLED, false),
  allowManualExecutionApi: parseBoolean(process.env.ALLOW_MANUAL_EXECUTION_API, true),
  hedgingEnabled: parseBoolean(process.env.HEDGING_ENABLED, false),
  storeRejectedSetups: parseBoolean(process.env.STORE_REJECTED_SETUPS, true),
  storeMarketSnapshots: parseBoolean(process.env.STORE_MARKET_SNAPSHOTS, true),

  telegramEnabled: parseBoolean(process.env.TELEGRAM_ENABLED, false),
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',
  telegramChatId: process.env.TELEGRAM_CHAT_ID || '',

  openAiApiKey: process.env.OPENAI_API_KEY || '',
  openAiModel: process.env.OPENAI_MODEL || 'gpt-5-mini',
  openAiTimeoutMs: parseNumber(process.env.OPENAI_TIMEOUT_MS, 30000),
  aiFailOpen: parseBoolean(process.env.AI_FAIL_OPEN, false),
  aiOnlyOnBorderlineSetups: parseBoolean(process.env.AI_ONLY_ON_BORDERLINE_SETUPS, true),
  aiMinConfidenceToExecute: parseNumber(process.env.AI_MIN_CONFIDENCE_TO_EXECUTE, 70),
  aiMaxCallsPerHour: parseNumber(process.env.AI_MAX_CALLS_PER_HOUR, 30),
  aiMaxCallsPerDay: parseNumber(process.env.AI_MAX_CALLS_PER_DAY, 200),
  aiDedupWindowMinutes: parseNumber(process.env.AI_DEDUP_WINDOW_MINUTES, 30),
  promptVersion: process.env.PROMPT_VERSION || 'tp_v2',
  dailySummaryAiEnabled: parseBoolean(process.env.DAILY_SUMMARY_AI_ENABLED, false),

  scanEnabled: parseBoolean(process.env.SCAN_ENABLED, true),
  scanIntervalSeconds: parseNumber(process.env.SCAN_INTERVAL_SECONDS, 60),
  syncPositionsEnabled: parseBoolean(process.env.SYNC_POSITIONS_ENABLED, true),
  syncPositionsIntervalSeconds: parseNumber(process.env.SYNC_POSITIONS_INTERVAL_SECONDS, 15),
  syncHistoryEnabled: parseBoolean(process.env.SYNC_HISTORY_ENABLED, true),
  syncHistoryIntervalSeconds: parseNumber(process.env.SYNC_HISTORY_INTERVAL_SECONDS, 60),
  accountSnapshotEnabled: parseBoolean(process.env.ACCOUNT_SNAPSHOT_ENABLED, true),
  accountSnapshotIntervalSeconds: parseNumber(process.env.ACCOUNT_SNAPSHOT_INTERVAL_SECONDS, 60),
  dailySummaryEnabled: parseBoolean(process.env.DAILY_SUMMARY_ENABLED, true),
  dailySummaryHourUtc: parseNumber(process.env.DAILY_SUMMARY_HOUR_UTC, 18),
  buildTrainingDatasetEnabled: parseBoolean(process.env.BUILD_TRAINING_DATASET_ENABLED, true),
  buildTrainingDatasetIntervalSeconds: parseNumber(process.env.BUILD_TRAINING_DATASET_INTERVAL_SECONDS, 86400),
  trainCandidateModelEnabled: parseBoolean(process.env.TRAIN_CANDIDATE_MODEL_ENABLED, true),
  trainCandidateModelIntervalSeconds: parseNumber(process.env.TRAIN_CANDIDATE_MODEL_INTERVAL_SECONDS, 86400),
  evaluateCandidateModelEnabled: parseBoolean(process.env.EVALUATE_CANDIDATE_MODEL_ENABLED, true),
  evaluateCandidateModelIntervalSeconds: parseNumber(process.env.EVALUATE_CANDIDATE_MODEL_INTERVAL_SECONDS, 86400),
  promoteCandidateModelEnabled: parseBoolean(process.env.PROMOTE_CANDIDATE_MODEL_ENABLED, true),
  promoteCandidateModelIntervalSeconds: parseNumber(process.env.PROMOTE_CANDIDATE_MODEL_INTERVAL_SECONDS, 86400),
  optimizeParametersEnabled: parseBoolean(process.env.OPTIMIZE_PARAMETERS_ENABLED, true),
  optimizeParametersIntervalSeconds: parseNumber(process.env.OPTIMIZE_PARAMETERS_INTERVAL_SECONDS, 604800),

  allowedSymbols: parseList(process.env.ALLOWED_SYMBOLS, ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD']).map((item) => item.toUpperCase()),
  allowedTimeframes: parseList(process.env.ALLOWED_TIMEFRAMES, ['M5', 'M15', 'H1']).map((item) => item.toUpperCase()),
  allowedSessions: parseList(process.env.ALLOWED_SESSIONS, ['london', 'newyork']).map((item) => item.toLowerCase()),
  blockedHoursUtc: parseList(process.env.BLOCKED_HOURS_UTC, ['21', '22', '23', '0', '1'])
    .map((item) => parseInt(item, 10))
    .filter(Number.isFinite),

  maxOpenTradesTotal: parseNumber(process.env.MAX_OPEN_TRADES_TOTAL, 3),
  maxOpenTradesPerSymbol: parseNumber(process.env.MAX_OPEN_TRADES_PER_SYMBOL, 1),
  maxTradesPerDay: parseNumber(process.env.MAX_TRADES_PER_DAY, 5),
  maxRiskPerTradePercent: parseNumber(process.env.MAX_RISK_PER_TRADE_PERCENT, 1.0),
  maxDailyLossPercent: parseNumber(process.env.MAX_DAILY_LOSS_PERCENT, 3.0),
  maxAccountDrawdownPercent: parseNumber(process.env.MAX_ACCOUNT_DRAWDOWN_PERCENT, 8.0),
  maxConsecutiveLossesPerDay: parseNumber(process.env.MAX_CONSECUTIVE_LOSSES_PER_DAY, 3),
  minFreeMarginPercent: parseNumber(process.env.MIN_FREE_MARGIN_PERCENT, 60),
  maxCorrelatedExposurePercent: parseNumber(process.env.MAX_CORRELATED_EXPOSURE_PERCENT, 2.0),
  minRiskRewardRatio: parseNumber(process.env.MIN_RISK_REWARD_RATIO, 1.5),
  targetRiskRewardRatio: parseNumber(process.env.TARGET_RISK_REWARD_RATIO, 2.0),
  maxSpreadPoints: parseNumber(process.env.MAX_SPREAD_POINTS, 25),
  minAtrPoints: parseNumber(process.env.MIN_ATR_POINTS, 10),
  maxAtrPoints: parseNumber(process.env.MAX_ATR_POINTS, 250),
  maxEntryDistancePoints: parseNumber(process.env.MAX_ENTRY_DISTANCE_POINTS, 30),
  minStopLossPoints: parseNumber(process.env.MIN_STOP_LOSS_POINTS, 50),
  maxStopLossPoints: parseNumber(process.env.MAX_STOP_LOSS_POINTS, 500),
  pullbackZoneBufferPoints: parseNumber(process.env.PULLBACK_ZONE_BUFFER_POINTS, 15),
  atrMultiplierForSlBuffer: parseNumber(process.env.ATR_MULTIPLIER_FOR_SL_BUFFER, 0.25),
  setupExpiryCandles: parseNumber(process.env.SETUP_EXPIRY_CANDLES, 5),
  trendCloseTolerancePoints: parseNumber(process.env.TREND_CLOSE_TOLERANCE_POINTS, 8),
  pullbackConfirmationWindowCandles: parseNumber(process.env.PULLBACK_CONFIRMATION_WINDOW_CANDLES, 5),
  moderateConfirmationThreshold: parseNumber(process.env.MODERATE_CONFIRMATION_THRESHOLD, 48),
  strongConfirmationThreshold: parseNumber(process.env.STRONG_CONFIRMATION_THRESHOLD, 70),
  trendStrengthValidThreshold: parseNumber(process.env.TREND_STRENGTH_VALID_THRESHOLD, 32),
  trendStrengthStrongThreshold: parseNumber(process.env.TREND_STRENGTH_STRONG_THRESHOLD, 54),
  entryDistanceBorderlineMultiplier: parseNumber(process.env.ENTRY_DISTANCE_BORDERLINE_MULTIPLIER, 1.4),
  swingNoiseFilterPoints: parseNumber(process.env.SWING_NOISE_FILTER_POINTS, 8),
  trendBiasSecondaryMultiplier: parseNumber(process.env.TREND_BIAS_SECONDARY_MULTIPLIER, 3.5),
  pullbackZoneProximityMultiplier: parseNumber(process.env.PULLBACK_ZONE_PROXIMITY_MULTIPLIER, 2.4),
  pullbackShallowBufferMultiplier: parseNumber(process.env.PULLBACK_SHALLOW_BUFFER_MULTIPLIER, 3.3),
  pullbackShallowTrendThreshold: parseNumber(process.env.PULLBACK_SHALLOW_TREND_THRESHOLD, 52),
  rrMinimumSoftBufferRatio: parseNumber(process.env.RR_MINIMUM_SOFT_BUFFER_RATIO, 0.82),
  orderDeviationPoints: parseNumber(process.env.ORDER_DEVIATION_POINTS, 20),
  orderMagicNumber: parseNumber(process.env.ORDER_MAGIC_NUMBER, 900001),
  scanCandleCount: parseNumber(process.env.SCAN_CANDLE_COUNT, 300),
  marketSnapshotCandleCount: parseNumber(process.env.MARKET_SNAPSHOT_CANDLE_COUNT, 300),
  historyLookbackDays: parseNumber(process.env.HISTORY_LOOKBACK_DAYS, 30),
  riskAccountBase: String(process.env.RISK_ACCOUNT_BASE || 'balance').toLowerCase(),

  trainingMinClosedTrades: parseNumber(process.env.TRAINING_MIN_CLOSED_TRADES, 200),
  trainingMinNewTradesSinceLastRun: parseNumber(process.env.TRAINING_MIN_NEW_TRADES_SINCE_LAST_RUN, 50),
  trainingDatasetVersion: process.env.TRAINING_DATASET_VERSION || 'auto',
  featureSchemaVersion: process.env.FEATURE_SCHEMA_VERSION || 'v1',
  activeRulesVersion: process.env.ACTIVE_RULES_VERSION || 'tp_rules_v2',
  activeParameterSetVersion: process.env.ACTIVE_PARAMETER_SET_VERSION || 'tp_params_v1',
  activeModelVersion: process.env.ACTIVE_MODEL_VERSION || 'none',
  promotionMinExpectancyLiftPercent: parseNumber(process.env.PROMOTION_MIN_EXPECTANCY_LIFT_PERCENT, 5),
  promotionMinProfitFactorLift: parseNumber(process.env.PROMOTION_MIN_PROFIT_FACTOR_LIFT, 0.1),
  promotionMaxDrawdownWorseningPercent: parseNumber(process.env.PROMOTION_MAX_DRAWDOWN_WORSENING_PERCENT, 0.5),
  promotionMinSampleSize: parseNumber(process.env.PROMOTION_MIN_SAMPLE_SIZE, 100),
};

module.exports = env;





