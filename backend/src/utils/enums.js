module.exports = {
  setupStatuses: {
    REJECTED: 'rejected',
    VALIDATED: 'validated',
    BORDERLINE: 'borderline',
    AI_REJECTED: 'ai_rejected',
    EXECUTED: 'executed',
    EXECUTION_REJECTED: 'execution_rejected',
    ORDER_FAILED: 'order_failed',
  },
  orderStatuses: {
    PENDING: 'pending',
    SUBMITTED: 'submitted',
    FAILED: 'failed',
  },
  positionStatuses: {
    OPEN: 'open',
    CLOSED: 'closed',
  },
  decisionSources: {
    RULES: 'rules',
    AI: 'ai',
    RULES_AND_AI: 'rules_ai',
  },
  serviceNames: {
    BACKEND: 'backend',
    MT5: 'mt5-python-service',
    AI: 'ai',
    TELEGRAM: 'telegram',
    JOBS: 'jobs',
  },
};
