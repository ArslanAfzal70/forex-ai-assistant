const db = require('../../config/db');
const mt5Client = require('../mt5/mt5.client');

const getHealth = async () => {
  let dbHealthy = false;
  let dbError = null;
  let mt5 = null;
  let mt5Healthy = false;
  let mt5Error = null;

  try {
    dbHealthy = await db.isHealthy();
  } catch (error) {
    dbError = error.message;
  }

  try {
    mt5 = await mt5Client.health();
    mt5Healthy = Boolean(mt5?.mt5_initialized);
  } catch (error) {
    mt5Error = error.message;
  }

  return {
    status: dbHealthy && mt5Healthy ? 'ok' : 'unhealthy',
    database: {
      healthy: dbHealthy,
      error: dbError,
    },
    mt5: {
      healthy: mt5Healthy,
      error: mt5Error,
      details: mt5,
    },
  };
};

module.exports = {
  getHealth,
};
