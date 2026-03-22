const analyticsQueries = require('../../db/queries/analytics');
const repository = require('../../db/queries/repository');

const getSummary = async () => {
  const summary = (await analyticsQueries.getSummary()) || {};
  const winRateDecimal = Number(summary.win_rate_percent || 0) / 100;
  const lossRateDecimal = Number(summary.loss_rate_percent || 0) / 100;
  const avgWinAmount = Number(summary.avg_win_amount || 0);
  const avgLossAmount = Number(summary.avg_loss_amount || 0);

  return {
    ...summary,
    expectancy: Number(((winRateDecimal * avgWinAmount) - (lossRateDecimal * avgLossAmount)).toFixed(4)),
  };
};

const getBySymbol = async () => analyticsQueries.getBySymbol();
const getByTimeframe = async () => analyticsQueries.getByTimeframe();
const getEquityCurve = async () => repository.getAccountSnapshots(null, 1000);

module.exports = {
  getSummary,
  getBySymbol,
  getByTimeframe,
  getEquityCurve,
};
