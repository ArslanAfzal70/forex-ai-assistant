const repository = require('../../db/queries/repository');
const mt5Client = require('../mt5/mt5.client');
const { nowUtc } = require('../../utils/time');

const calculateDrawdownPercent = (account) => {
  if (!account?.balance) {
    return 0;
  }
  return Math.max(0, ((account.balance - account.equity) / account.balance) * 100);
};

const fetchAccount = async () => mt5Client.getAccount();

const snapshotAccount = async () => {
  const account = await fetchAccount();
  const snapshot = await repository.insertAccountSnapshot(null, {
    accountLogin: account.login,
    balance: account.balance,
    equity: account.equity,
    margin: account.margin,
    freeMargin: account.free_margin,
    profit: account.profit,
    drawdownPercent: calculateDrawdownPercent(account),
    snapshotTime: nowUtc().toISOString(),
  });
  return { account, snapshot };
};

const getSnapshots = async (limit = 200) => repository.getAccountSnapshots(null, limit);

module.exports = {
  calculateDrawdownPercent,
  fetchAccount,
  snapshotAccount,
  getSnapshots,
};
