const { query } = require('../../config/db');

const getSingle = async (viewName) => {
  const result = await query(`SELECT * FROM ${viewName}`);
  return result.rows[0] || null;
};

const getMany = async (viewName) => {
  const result = await query(`SELECT * FROM ${viewName}`);
  return result.rows;
};

module.exports = {
  getSummary: () => getSingle('analytics_trade_summary'),
  getBySymbol: () => getMany('analytics_by_symbol'),
  getByTimeframe: () => getMany('analytics_by_timeframe'),
  getBySession: () => getMany('analytics_by_session'),
  getByHourOfDay: () => getMany('analytics_by_hour_of_day'),
  getBySetupType: () => getMany('analytics_by_setup_type'),
  getByStrategyVersion: () => getMany('analytics_by_strategy_version'),
  getByParameterVersion: () => getMany('analytics_by_parameter_version'),
  getByModelVersion: () => getMany('analytics_by_model_version'),
  getRejectionFrequency: () => getMany('analytics_rejection_reason_frequency'),
  getBorderlineReasonFrequency: () => getMany('analytics_borderline_reason_frequency'),
  getValidationConversion: () => getMany('analytics_validation_conversion_v1'),
  getAiAgreementVsOutcome: () => getMany('analytics_ai_agreement_vs_outcome'),
  getBorderlinePerformance: () => getMany('analytics_borderline_setups_performance'),
  getEquityCurve: () => getMany('analytics_equity_curve'),
  getDrawdownCurve: () => getMany('analytics_drawdown_curve'),
  getTrainingDatasetRows: () => getMany('training_dataset_supervised_v1'),
  getRejectionDatasetRows: () => getMany('rejection_dataset_v1'),
  getSymbolSessionMetrics: () => getMany('symbol_session_metrics_v1'),
};
