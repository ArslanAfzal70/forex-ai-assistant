const env = require('../config/env');
const logger = require('../utils/logger');
const optimizer = require('../modules/learning/optimizer');

const registerOptimizeParametersJob = () => {
  if (!env.optimizeParametersEnabled) {
    return null;
  }
  const run = async () => {
    if (!env.learningEnabled) {
      return;
    }
    try {
      await optimizer.optimizeParameters();
    } catch (error) {
      logger.error('optimizeParameters job failed', { error: error.message });
    }
  };
  setInterval(run, env.optimizeParametersIntervalSeconds * 1000);
  return { name: 'optimizeParameters.job', run };
};

module.exports = { registerOptimizeParametersJob };
