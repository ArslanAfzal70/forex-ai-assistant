const env = require('../config/env');
const logger = require('../utils/logger');
const promotion = require('../modules/learning/promotion');

const registerPromoteCandidateModelJob = () => {
  if (!env.promoteCandidateModelEnabled) {
    return null;
  }
  const run = async () => {
    if (!env.learningEnabled) {
      return;
    }
    try {
      await promotion.promoteCandidateModel();
    } catch (error) {
      logger.error('promoteCandidateModel job failed', { error: error.message });
    }
  };
  setInterval(run, env.promoteCandidateModelIntervalSeconds * 1000);
  return { name: 'promoteCandidateModel.job', run };
};

module.exports = { registerPromoteCandidateModelJob };
