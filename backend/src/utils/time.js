const timeframeSecondsMap = {
  M5: 300,
  M15: 900,
  H1: 3600,
};

const nowUtc = () => new Date();

const startOfUtcDay = (date = nowUtc()) => {
  const instance = new Date(date);
  instance.setUTCHours(0, 0, 0, 0);
  return instance;
};

const endOfUtcDay = (date = nowUtc()) => {
  const instance = new Date(date);
  instance.setUTCHours(23, 59, 59, 999);
  return instance;
};

const toIso = (value) => new Date(value).toISOString();

const timeframeSeconds = (timeframe) => timeframeSecondsMap[String(timeframe).toUpperCase()] || 0;

const timeframeMinutes = (timeframe) => timeframeSeconds(timeframe) / 60;

const detectSession = (date = nowUtc()) => {
  const hour = date.getUTCHours();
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

module.exports = {
  nowUtc,
  startOfUtcDay,
  endOfUtcDay,
  toIso,
  timeframeSeconds,
  timeframeMinutes,
  detectSession,
};
