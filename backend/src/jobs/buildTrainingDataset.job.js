const env = require('../config/env');
const logger = require('../utils/logger');
const datasets = require('../modules/learning/datasets');

const registerBuildTrainingDatasetJob = () => {
  if (!env.buildTrainingDatasetEnabled) {
    return null;
  }
  const run = async () => {
    if (!env.learningEnabled) {
      return;
    }
    try {
      await datasets.buildTrainingDatasets();
    } catch (error) {
      logger.error('buildTrainingDataset job failed', { error: error.message });
    }
  };
  setInterval(run, env.buildTrainingDatasetIntervalSeconds * 1000);
  return { name: 'buildTrainingDataset.job', run };
};

module.exports = { registerBuildTrainingDatasetJob };
