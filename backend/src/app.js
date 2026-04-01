const express = require('express');
const healthService = require('./modules/health/health.service');
const signalsService = require('./modules/signals/signals.service');
const tradesService = require('./modules/trades/trades.service');
const analyticsService = require('./modules/analytics/analytics.service');
const accountService = require('./modules/account/account.service');
const runtime = require('./config/runtime');
const { toErrorResponse } = require('./utils/errors');
const { validateAutomationToggleRequest, validateManualExecutionRequest } = require('./utils/validators');

const createApp = () => {
  const app = express();
  app.use(express.json());

  app.get('/api/health', async (_req, res, next) => {
    try { res.json(await healthService.getHealth()); } catch (error) { next(error); }
  });

  app.post('/api/signals/scan', async (_req, res, next) => {
    try { res.json({ success: true, results: await signalsService.scanMarkets() }); } catch (error) { next(error); }
  });

  app.post('/api/trades/execute', async (req, res, next) => {
    try {
      const { setupId } = validateManualExecutionRequest(req.body);
      res.json({ success: true, result: await tradesService.executeSetup(setupId, { manual: true }) });
    } catch (error) { next(error); }
  });

  app.get('/api/trades/open', async (_req, res, next) => {
    try { res.json({ success: true, data: await tradesService.getOpenPositions() }); } catch (error) { next(error); }
  });

  app.get('/api/trades/closed', async (_req, res, next) => {
    try { res.json({ success: true, data: await tradesService.getClosedTrades() }); } catch (error) { next(error); }
  });

  app.get('/api/account/snapshots', async (_req, res, next) => {
    try { res.json({ success: true, data: await accountService.getSnapshots() }); } catch (error) { next(error); }
  });

  app.post('/api/automation/toggle', async (req, res, next) => {
    try {
      const { enabled } = validateAutomationToggleRequest(req.body);
      res.json({ success: true, autoExecutionEnabled: runtime.setAutoExecutionEnabled(enabled) });
    } catch (error) { next(error); }
  });

  const analyticsRoutes = [
    ['summary', analyticsService.getSummary],
    ['by-symbol', analyticsService.getBySymbol],
    ['by-timeframe', analyticsService.getByTimeframe],
    ['by-session', analyticsService.getBySession],
    ['by-hour', analyticsService.getByHourOfDay],
    ['by-setup-type', analyticsService.getBySetupType],
    ['by-strategy-version', analyticsService.getByStrategyVersion],
    ['by-parameter-version', analyticsService.getByParameterVersion],
    ['by-model-version', analyticsService.getByModelVersion],
    ['rejections', analyticsService.getRejectionFrequency],
    ['borderline-reasons', analyticsService.getBorderlineReasonFrequency],
    ['validation-conversion', analyticsService.getValidationConversion],
    ['ai-agreement', analyticsService.getAiAgreementVsOutcome],
    ['borderline', analyticsService.getBorderlinePerformance],
    ['equity-curve', analyticsService.getEquityCurve],
    ['drawdown-curve', analyticsService.getDrawdownCurve],
    ['symbol-session', analyticsService.getSymbolSessionMetrics],
  ];

  for (const [path, handler] of analyticsRoutes) {
    app.get(`/api/analytics/${path}`, async (_req, res, next) => {
      try { res.json({ success: true, data: await handler() }); } catch (error) { next(error); }
    });
  }

  app.use((error, _req, res, _next) => {
    res.status(error.status || 500).json(toErrorResponse(error));
  });

  return app;
};

module.exports = { createApp };

