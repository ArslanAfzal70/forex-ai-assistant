const env = require('../config/env');
const logger = require('../utils/logger');
const analyticsService = require('../modules/analytics/analytics.service');
const telegramService = require('../modules/telegram/telegram.service');

const registerSendDailySummaryJob = () => {
  if (!env.dailySummaryEnabled) {
    return null;
  }
  const run = async () => {
    const now = new Date();
    if (now.getUTCHours() !== env.dailySummaryHourUtc || now.getUTCMinutes() !== 0) {
      return;
    }
    try {
      const summary = await analyticsService.getSummary();
      await telegramService.sendMessage([
        'DAILY SUMMARY',
        `Closed Trades: ${summary.total_closed_trades || 0}`,
        `Wins: ${summary.total_wins || 0}`,
        `Losses: ${summary.total_losses || 0}`,
        `Win Rate: ${summary.win_rate_percent || 0}%`,
        `Profit Factor: ${summary.profit_factor || 0}`,
        `Expectancy: ${summary.expectancy || 0}`,
      ].join('\n'));
    } catch (error) {
      logger.error('sendDailySummary job failed', { error: error.message });
    }
  };
  setInterval(run, 60 * 1000);
  return { name: 'sendDailySummary.job', run };
};

module.exports = {
  registerSendDailySummaryJob,
};
