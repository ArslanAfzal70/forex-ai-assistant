const analyticsQueries = require('../../db/queries/analytics');

module.exports = {
  getSummary: () => analyticsQueries.getSummary(),
  getBySymbol: () => analyticsQueries.getBySymbol(),
  getByTimeframe: () => analyticsQueries.getByTimeframe(),
  getBySession: () => analyticsQueries.getBySession(),
  getByHourOfDay: () => analyticsQueries.getByHourOfDay(),
  getBySetupType: () => analyticsQueries.getBySetupType(),
  getByStrategyVersion: () => analyticsQueries.getByStrategyVersion(),
  getByParameterVersion: () => analyticsQueries.getByParameterVersion(),
  getByModelVersion: () => analyticsQueries.getByModelVersion(),
  getRejectionFrequency: () => analyticsQueries.getRejectionFrequency(),
  getBorderlineReasonFrequency: () => analyticsQueries.getBorderlineReasonFrequency(),
  getValidationConversion: () => analyticsQueries.getValidationConversion(),
  getAiAgreementVsOutcome: () => analyticsQueries.getAiAgreementVsOutcome(),
  getBorderlinePerformance: () => analyticsQueries.getBorderlinePerformance(),
  getEquityCurve: () => analyticsQueries.getEquityCurve(),
  getDrawdownCurve: () => analyticsQueries.getDrawdownCurve(),
  getSymbolSessionMetrics: () => analyticsQueries.getSymbolSessionMetrics(),
};
