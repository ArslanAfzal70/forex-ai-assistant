class AppError extends Error {
  constructor(code, message, status = 400, metadata = {}) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = status;
    this.metadata = metadata;
  }
}

const asAppError = (error, fallbackCode = 'INTERNAL_SERVER_ERROR', fallbackStatus = 500) => {
  if (error instanceof AppError) {
    return error;
  }

  return new AppError(
    fallbackCode,
    error?.message || 'Unexpected internal error',
    fallbackStatus,
    error?.metadata || {},
  );
};

const toErrorResponse = (error) => {
  const normalized = asAppError(error);
  return {
    success: false,
    error_code: normalized.code,
    message: normalized.message,
    metadata: normalized.metadata,
  };
};

module.exports = {
  AppError,
  asAppError,
  toErrorResponse,
};
