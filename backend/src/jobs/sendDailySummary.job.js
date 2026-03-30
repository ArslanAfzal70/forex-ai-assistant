const env = require('../config/env');
const logger = require('../utils/logger');
const analyticsService = require('../modules/analytics/analytics.service');
const telegramService = require('../modules/telegram/telegram.service');
const { utcDateKey } = require('../utils/time');

let lastSentDate = null;

const registerSendDailySummaryJob = () => {
  if (!env.dailySummaryEnabled) {
    return null;
  }
  const run = async () => {
    const now = new Date();
    const todayKey = utcDateKey(now);
    if (lastSentDate === todayKey || now.getUTCHours() !== env.dailySummaryHourUtc) {
      return;
    }
    try {
      const [summary, topSymbols, rejections, aiStats] = await Promise.all([
        analyticsService.getSummary(),
        analyticsService.getBySymbol(),
        analyticsService.getRejectionFrequency(),
        analyticsService.getAiAgreementVsOutcome(),
      ]);
      await telegramService.sendMessage(telegramService.formatDailySummary({ summary, topSymbols, rejections, aiStats }));
      lastSentDate = todayKey;
    } catch (error) {
      logger.error('sendDailySummary job failed', { error: error.message });
    }
  };
  setInterval(run, 60 * 1000);
  return { name: 'sendDailySummary.job', run };
};

module.exports = { registerSendDailySummaryJob };
