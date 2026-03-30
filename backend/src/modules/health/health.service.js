const db = require('../../config/db');
const env = require('../../config/env');
const mt5Client = require('../mt5/mt5.client');

const getHealth = async () => {
  let dbHealthy = false;
  let dbError = null;
  let mt5Healthy = false;
  let mt5Error = null;
  let mt5Details = null;

  try {
    dbHealthy = await db.isHealthy();
  } catch (error) {
    dbError = error.message;
  }

  try {
    mt5Details = await mt5Client.health();
    mt5Healthy = Boolean(mt5Details?.mt5_initialized);
  } catch (error) {
    mt5Error = error.message;
  }

  return {
    status: dbHealthy && mt5Healthy ? 'ok' : 'unhealthy',
    safety: {
      demoOnly: env.demoOnly,
      autoExecutionEnabled: require('../../config/runtime').getRuntimeState().autoExecutionEnabled,
      openAiEnabled: env.openAiEnabled,
      learningEnabled: env.learningEnabled,
      modelPromotionEnabled: env.modelPromotionEnabled,
    },
    database: {
      healthy: dbHealthy,
      error: dbError,
    },
    mt5: {
      healthy: mt5Healthy,
      error: mt5Error,
      details: mt5Details,
    },
  };
};

module.exports = {
  getHealth,
};
