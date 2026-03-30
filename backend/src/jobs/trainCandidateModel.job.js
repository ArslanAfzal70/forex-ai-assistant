const env = require('../config/env');
const logger = require('../utils/logger');
const training = require('../modules/learning/training');

const registerTrainCandidateModelJob = () => {
  if (!env.trainCandidateModelEnabled) {
    return null;
  }
  const run = async () => {
    if (!env.learningEnabled) {
      return;
    }
    try {
      await training.trainCandidateModel();
    } catch (error) {
      logger.error('trainCandidateModel job failed', { error: error.message });
    }
  };
  setInterval(run, env.trainCandidateModelIntervalSeconds * 1000);
  return { name: 'trainCandidateModel.job', run };
};

module.exports = { registerTrainCandidateModelJob };
