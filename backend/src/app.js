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
    try {
      res.json(await healthService.getHealth());
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/signals/scan', async (_req, res, next) => {
    try {
      res.json({ success: true, results: await signalsService.scanMarkets() });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/trades/execute', async (req, res, next) => {
    try {
      const { setupId } = validateManualExecutionRequest(req.body);
      res.json({ success: true, result: await tradesService.executeSetup(setupId, { manual: true }) });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/trades/open', async (_req, res, next) => {
    try {
      res.json({ success: true, data: await tradesService.getOpenPositions() });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/trades/closed', async (_req, res, next) => {
    try {
      res.json({ success: true, data: await tradesService.getClosedTrades() });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/analytics/summary', async (_req, res, next) => {
    try {
      res.json({ success: true, data: await analyticsService.getSummary() });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/analytics/by-symbol', async (_req, res, next) => {
    try {
      res.json({ success: true, data: await analyticsService.getBySymbol() });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/analytics/by-timeframe', async (_req, res, next) => {
    try {
      res.json({ success: true, data: await analyticsService.getByTimeframe() });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/analytics/equity-curve', async (_req, res, next) => {
    try {
      res.json({ success: true, data: await analyticsService.getEquityCurve() });
    } catch (error) {
      next(error);
    }
  });

  app.get('/api/account/snapshots', async (_req, res, next) => {
    try {
      res.json({ success: true, data: await accountService.getSnapshots() });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/automation/toggle', async (req, res, next) => {
    try {
      const { enabled } = validateAutomationToggleRequest(req.body);
      const current = runtime.setAutoExecutionEnabled(enabled);
      res.json({ success: true, autoExecutionEnabled: current });
    } catch (error) {
      next(error);
    }
  });

  app.use((error, _req, res, _next) => {
    const payload = toErrorResponse(error);
    res.status(error.status || 500).json(payload);
  });

  return app;
};

module.exports = {
  createApp,
};
