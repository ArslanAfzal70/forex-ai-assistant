const analyticsQueries = require('../../../db/queries/analytics');

const buildReplay = async (filters = {}) => {
  const rows = await analyticsQueries.getTrainingDatasetRows();
  return rows
    .filter((row) => (!filters.symbol || row.symbol === filters.symbol) && (!filters.timeframe || row.timeframe === filters.timeframe))
    .sort((left, right) => new Date(left.detected_at) - new Date(right.detected_at))
    .map((row) => ({
      setupId: row.setup_id,
      positionId: row.position_id,
      symbol: row.symbol,
      timeframe: row.timeframe,
      detectedAt: row.detected_at,
      outcome: row.outcome,
      pnlAmount: row.pnl_amount,
      rulesVersion: row.rules_version,
      parameterSetVersion: row.parameter_set_version,
      modelVersion: row.model_version,
    }));
};

module.exports = {
  buildReplay,
};
