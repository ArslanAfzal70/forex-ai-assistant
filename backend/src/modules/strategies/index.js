const { analyzeTrendPullbackV1 } = require('./trendPullbackV1.strategy');

const strategies = {
  trend_pullback_v1: analyzeTrendPullbackV1,
};

const getStrategy = (code) => strategies[code];

module.exports = {
  getStrategy,
};
