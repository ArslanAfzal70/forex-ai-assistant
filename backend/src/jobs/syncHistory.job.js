const env = require('../config/env');
const logger = require('../utils/logger');
const tradesService = require('../modules/trades/trades.service');

const registerSyncHistoryJob = () => {
  if (!env.syncHistoryEnabled) {
    return null;
  }
  const run = async () => {
    try {
      await tradesService.syncHistory();
    } catch (error) {
      logger.error('syncHistory job failed', { error: error.message });
    }
  };
  setInterval(run, env.syncHistoryIntervalSeconds * 1000);
  return { name: 'syncHistory.job', run };
};

module.exports = {
  registerSyncHistoryJob,
};
