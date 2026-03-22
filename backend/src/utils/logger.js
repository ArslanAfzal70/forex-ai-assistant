const env = require('../config/env');

const levels = ['debug', 'info', 'warn', 'error'];
const threshold = levels.indexOf(env.logLevel.toLowerCase());

const shouldLog = (level) => levels.indexOf(level) >= Math.max(threshold, 0);

const write = (level, message, metadata = {}) => {
  if (!shouldLog(level)) {
    return;
  }
  const payload = {
    timestamp: new Date().toISOString(),
    level,
    message,
    metadata,
  };
  console.log(JSON.stringify(payload));
};

module.exports = {
  debug: (message, metadata) => write('debug', message, metadata),
  info: (message, metadata) => write('info', message, metadata),
  warn: (message, metadata) => write('warn', message, metadata),
  error: (message, metadata) => write('error', message, metadata),
};
