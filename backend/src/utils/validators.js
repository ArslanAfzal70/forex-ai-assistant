const { AppError } = require('./errors');

const ensure = (condition, code, message, status = 400, metadata = {}) => {
  if (!condition) {
    throw new AppError(code, message, status, metadata);
  }
};

const validateManualExecutionRequest = (body) => {
  ensure(body && Number.isFinite(Number(body.setupId)), 'INVALID_REQUEST', 'setupId is required', 422);
  return { setupId: Number(body.setupId) };
};

const validateAutomationToggleRequest = (body) => {
  ensure(body && typeof body.enabled === 'boolean', 'INVALID_REQUEST', 'enabled must be boolean', 422);
  return { enabled: body.enabled };
};

module.exports = {
  ensure,
  validateManualExecutionRequest,
  validateAutomationToggleRequest,
};
