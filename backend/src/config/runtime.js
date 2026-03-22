const env = require('./env');

let autoExecutionEnabled = env.autoExecutionEnabled;

const getRuntimeState = () => ({
  autoExecutionEnabled,
});

const setAutoExecutionEnabled = (enabled) => {
  autoExecutionEnabled = Boolean(enabled);
  return autoExecutionEnabled;
};

module.exports = {
  getRuntimeState,
  setAutoExecutionEnabled,
};
