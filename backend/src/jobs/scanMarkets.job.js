const env = require('../config/env');
const logger = require('../utils/logger');
const signalsService = require('../modules/signals/signals.service');
const telegramService = require('../modules/telegram/telegram.service');

const registerScanMarketsJob = () => {
  if (!env.scanEnabled) {
    return null;
  }
  const run = async () => {
    try {
      await signalsService.scanMarkets();
    } catch (error) {
      logger.error('scanMarkets job failed', { error: error.message });
      await telegramService.sendMessage(`Operational alert: scanMarkets job failed. ${error.message}`);
    }
  };
  setInterval(run, env.scanIntervalSeconds * 1000);
  return { name: 'scanMarkets.job', run };
};

module.exports = {
  registerScanMarketsJob,
};
