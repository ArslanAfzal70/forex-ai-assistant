const env = require('../config/env');
const logger = require('../utils/logger');
const evaluation = require('../modules/learning/evaluation');

const registerEvaluateCandidateModelJob = () => {
  if (!env.evaluateCandidateModelEnabled) {
    return null;
  }
  const run = async () => {
    if (!env.learningEnabled) {
      return;
    }
    try {
      await evaluation.evaluateCandidateModel();
    } catch (error) {
      logger.error('evaluateCandidateModel job failed', { error: error.message });
    }
  };
  setInterval(run, env.evaluateCandidateModelIntervalSeconds * 1000);
  return { name: 'evaluateCandidateModel.job', run };
};

module.exports = { registerEvaluateCandidateModelJob };
