const env = require('../config/env');
const logger = require('../utils/logger');
const tradesService = require('../modules/trades/trades.service');

const registerSyncPositionsJob = () => {
  if (!env.syncPositionsEnabled) {
    return null;
  }
  const run = async () => {
    try {
      await tradesService.syncPositions();
    } catch (error) {
      logger.error('syncPositions job failed', { error: error.message });
    }
  };
  setInterval(run, env.syncPositionsIntervalSeconds * 1000);
  return { name: 'syncPositions.job', run };
};

module.exports = {
  registerSyncPositionsJob,
};
