class AppError extends Error {
  constructor(code, message, status = 400, metadata = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.metadata = metadata;
  }
}

const toErrorResponse = (error) => {
  if (error instanceof AppError) {
    return {
      success: false,
      error_code: error.code,
      message: error.message,
      metadata: error.metadata,
    };
  }

  return {
    success: false,
    error_code: 'INTERNAL_SERVER_ERROR',
    message: 'Unexpected internal error',
  };
};

module.exports = {
  AppError,
  toErrorResponse,
};
