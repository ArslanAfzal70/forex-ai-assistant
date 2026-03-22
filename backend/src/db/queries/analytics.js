const { query } = require('../../config/db');

const getSummary = async () => {
  const result = await query('SELECT * FROM analytics_trade_summary');
  return result.rows[0] || null;
};

const getBySymbol = async () => {
  const result = await query('SELECT * FROM analytics_by_symbol');
  return result.rows;
};

const getByTimeframe = async () => {
  const result = await query('SELECT * FROM analytics_by_timeframe');
  return result.rows;
};

module.exports = {
  getSummary,
  getBySymbol,
  getByTimeframe,
};
