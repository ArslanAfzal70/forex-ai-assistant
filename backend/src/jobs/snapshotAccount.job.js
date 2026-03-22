const env = require('../config/env');
const logger = require('../utils/logger');
const accountService = require('../modules/account/account.service');

const registerSnapshotAccountJob = () => {
  if (!env.accountSnapshotEnabled) {
    return null;
  }
  const run = async () => {
    try {
      await accountService.snapshotAccount();
    } catch (error) {
      logger.error('snapshotAccount job failed', { error: error.message });
    }
  };
  setInterval(run, env.accountSnapshotIntervalSeconds * 1000);
  return { name: 'snapshotAccount.job', run };
};

module.exports = {
  registerSnapshotAccountJob,
};
