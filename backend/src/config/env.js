const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const parseBoolean = (value, fallback) => {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }
  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase());
};

const parseNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const parseList = (value, fallback = []) => {
  if (!value) {
    return fallback;
  }
  return String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
};

const env = {
  port: parseNumber(process.env.PORT, 8000),
  nodeEnv: process.env.NODE_ENV || 'development',
  appTimezone: process.env.APP_TIMEZONE || 'UTC',
  logLevel: process.env.LOG_LEVEL || 'info',
  databaseUrl: process.env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/forex_ai',
  pythonMt5ServiceUrl: process.env.PYTHON_MT5_SERVICE_URL || 'http://127.0.0.1:8001',
  telegramEnabled: parseBoolean(process.env.TELEGRAM_ENABLED, true),
  telegramBotToken: process.env.TELEGRAM_BOT_TOKEN || '',
  telegramChatId: process.env.TELEGRAM_CHAT_ID || '',
  openAiEnabled: parseBoolean(process.env.OPENAI_ENABLED, false),
  openAiApiKey: process.env.OPENAI_API_KEY || '',
  openAiModel: process.env.OPENAI_MODEL || '',
  openAiTimeoutMs: parseNumber(process.env.OPENAI_TIMEOUT_MS, 30000),
  aiFailOpen: parseBoolean(process.env.AI_FAIL_OPEN, false),
  aiOnlyOnValidSetups: parseBoolean(process.env.AI_ONLY_ON_VALID_SETUPS, true),
  aiOnlyOnBorderlineSetups: parseBoolean(process.env.AI_ONLY_ON_BORDERLINE_SETUPS, false),
  aiMaxCallsPerHour: parseNumber(process.env.AI_MAX_CALLS_PER_HOUR, 10),
  aiMaxCallsPerDay: parseNumber(process.env.AI_MAX_CALLS_PER_DAY, 50),
  aiMinConfidenceToExecute: parseNumber(process.env.AI_MIN_CONFIDENCE_TO_EXECUTE, 70),
  aiDedupWindowMinutes: parseNumber(process.env.AI_DEDUP_WINDOW_MINUTES, 30),
  aiStoreRawInput: parseBoolean(process.env.AI_STORE_RAW_INPUT, true),
  aiStoreRawOutput: parseBoolean(process.env.AI_STORE_RAW_OUTPUT, true),
  autoExecutionEnabled: parseBoolean(process.env.AUTO_EXECUTION_ENABLED, false),
  demoOnly: parseBoolean(process.env.DEMO_ONLY, true),
  allowManualExecutionApi: parseBoolean(process.env.ALLOW_MANUAL_EXECUTION_API, true),
  allowAutoClose: parseBoolean(process.env.ALLOW_AUTO_CLOSE, false),
  hedgingEnabled: parseBoolean(process.env.HEDGING_ENABLED, false),
  scanEnabled: parseBoolean(process.env.SCAN_ENABLED, true),
  scanIntervalSeconds: parseNumber(process.env.SCAN_INTERVAL_SECONDS, 60),
  syncPositionsEnabled: parseBoolean(process.env.SYNC_POSITIONS_ENABLED, true),
  syncPositionsIntervalSeconds: parseNumber(process.env.SYNC_POSITIONS_INTERVAL_SECONDS, 30),
  syncHistoryEnabled: parseBoolean(process.env.SYNC_HISTORY_ENABLED, true),
  syncHistoryIntervalSeconds: parseNumber(process.env.SYNC_HISTORY_INTERVAL_SECONDS, 120),
  accountSnapshotEnabled: parseBoolean(process.env.ACCOUNT_SNAPSHOT_ENABLED, true),
  accountSnapshotIntervalSeconds: parseNumber(process.env.ACCOUNT_SNAPSHOT_INTERVAL_SECONDS, 300),
  dailySummaryEnabled: parseBoolean(process.env.DAILY_SUMMARY_ENABLED, true),
  dailySummaryHourUtc: parseNumber(process.env.DAILY_SUMMARY_HOUR_UTC, 18),
  ruleEngineEnabled: parseBoolean(process.env.RULE_ENGINE_ENABLED, true),
  riskEngineEnabled: parseBoolean(process.env.RISK_ENGINE_ENABLED, true),
  analyticsEnabled: parseBoolean(process.env.ANALYTICS_ENABLED, true),
  storeRejectedSetups: parseBoolean(process.env.STORE_REJECTED_SETUPS, true),
  allowedSymbols: parseList(process.env.ALLOWED_SYMBOLS, ['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD']).map((item) => item.toUpperCase()),
  allowedTimeframes: parseList(process.env.ALLOWED_TIMEFRAMES, ['M5', 'M15', 'H1']).map((item) => item.toUpperCase()),
  defaultStrategyCode: process.env.DEFAULT_STRATEGY_CODE || 'trend_pullback_v1',
  maxOpenTradesTotal: parseNumber(process.env.MAX_OPEN_TRADES_TOTAL, 3),
  maxOpenTradesPerSymbol: parseNumber(process.env.MAX_OPEN_TRADES_PER_SYMBOL, 1),
  maxTradesPerDay: parseNumber(process.env.MAX_TRADES_PER_DAY, 10),
  maxConsecutiveLossesPerDay: parseNumber(process.env.MAX_CONSECUTIVE_LOSSES_PER_DAY, 3),
  maxDailyLossPercent: parseNumber(process.env.MAX_DAILY_LOSS_PERCENT, 3),
  maxAccountDrawdownPercent: parseNumber(process.env.MAX_ACCOUNT_DRAWDOWN_PERCENT, 10),
  maxRiskPerTradePercent: parseNumber(process.env.MAX_RISK_PER_TRADE_PERCENT, 1),
  maxCorrelatedExposurePercent: parseNumber(process.env.MAX_CORRELATED_EXPOSURE_PERCENT, 2),
  minRiskRewardRatio: parseNumber(process.env.MIN_RISK_REWARD_RATIO, 2),
  targetRiskRewardRatio: parseNumber(process.env.TARGET_RISK_REWARD_RATIO, 2),
  maxSpreadPoints: parseNumber(process.env.MAX_SPREAD_POINTS, 30),
  minAtrPoints: parseNumber(process.env.MIN_ATR_POINTS, 10),
  maxAtrPoints: parseNumber(process.env.MAX_ATR_POINTS, 250),
  minFreeMarginPercent: parseNumber(process.env.MIN_FREE_MARGIN_PERCENT, 30),
  minStopLossPoints: parseNumber(process.env.MIN_STOP_LOSS_POINTS, 30),
  maxStopLossPoints: parseNumber(process.env.MAX_STOP_LOSS_POINTS, 500),
  maxEntryDistancePoints: parseNumber(process.env.MAX_ENTRY_DISTANCE_POINTS, 50),
  pullbackZoneBufferPoints: parseNumber(process.env.PULLBACK_ZONE_BUFFER_POINTS, 20),
  setupExpiryCandles: parseNumber(process.env.SETUP_EXPIRY_CANDLES, 5),
  atrMultiplierForSlBuffer: parseNumber(process.env.ATR_MULTIPLIER_FOR_SL_BUFFER, 0.25),
  allowedSessions: parseList(process.env.ALLOWED_SESSIONS, ['london', 'newyork']).map((item) => item.toLowerCase()),
  blockedHoursUtc: parseList(process.env.BLOCKED_HOURS_UTC, ['21', '22', '23', '0', '1']).map((item) => Number(item)),
  orderDeviationPoints: parseNumber(process.env.ORDER_DEVIATION_POINTS, 20),
  orderMagicNumber: parseNumber(process.env.ORDER_MAGIC_NUMBER, 900001),
  dbWriteSetups: parseBoolean(process.env.DB_WRITE_SETUPS, true),
  dbWriteOrders: parseBoolean(process.env.DB_WRITE_ORDERS, true),
  dbWritePositions: parseBoolean(process.env.DB_WRITE_POSITIONS, true),
  dbWriteClosures: parseBoolean(process.env.DB_WRITE_CLOSURES, true),
  dbWriteAccountSnapshots: parseBoolean(process.env.DB_WRITE_ACCOUNT_SNAPSHOTS, true),
  dbWriteAiLogs: parseBoolean(process.env.DB_WRITE_AI_LOGS, true),
  dbWriteSystemLogs: parseBoolean(process.env.DB_WRITE_SYSTEM_LOGS, true),
  enableHealthcheckRoutes: parseBoolean(process.env.ENABLE_HEALTHCHECK_ROUTES, true),
  enableSwagger: parseBoolean(process.env.ENABLE_SWAGGER, false),
  riskAccountBase: (process.env.RISK_ACCOUNT_BASE || 'balance').toLowerCase(),
};

module.exports = env;
