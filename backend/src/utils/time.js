const timeframeSecondsMap = {
  M1: 60,
  M5: 300,
  M15: 900,
  M30: 1800,
  H1: 3600,
  H4: 14400,
  D1: 86400,
};

const nowUtc = () => new Date();
const toDate = (value = nowUtc()) => (value instanceof Date ? new Date(value) : new Date(value));
const toIso = (value = nowUtc()) => toDate(value).toISOString();

const startOfUtcDay = (value = nowUtc()) => {
  const instance = toDate(value);
  instance.setUTCHours(0, 0, 0, 0);
  return instance;
};

const endOfUtcDay = (value = nowUtc()) => {
  const instance = toDate(value);
  instance.setUTCHours(23, 59, 59, 999);
  return instance;
};

const timeframeSeconds = (timeframe) => timeframeSecondsMap[String(timeframe).toUpperCase()] || 0;
const timeframeMinutes = (timeframe) => timeframeSeconds(timeframe) / 60;

const completedCandlesBetween = (from, to, timeframe) => {
  const seconds = timeframeSeconds(timeframe);
  if (!seconds) {
    return 0;
  }
  const diffSeconds = Math.max(0, (toDate(to).getTime() - toDate(from).getTime()) / 1000);
  return Math.floor(diffSeconds / seconds);
};

const detectSession = (value = nowUtc()) => {
  const hour = toDate(value).getUTCHours();
  if (hour >= 7 && hour < 16) {
    return 'london';
  }
  if (hour >= 13 && hour < 22) {
    return 'newyork';
  }
  if (hour >= 0 && hour < 9) {
    return 'asia';
  }
  return 'offhours';
};

const utcDateKey = (value = nowUtc()) => toIso(startOfUtcDay(value)).slice(0, 10);

module.exports = {
  nowUtc,
  toDate,
  toIso,
  startOfUtcDay,
  endOfUtcDay,
  timeframeSeconds,
  timeframeMinutes,
  completedCandlesBetween,
  detectSession,
  utcDateKey,
};
