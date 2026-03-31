# API Contracts

## MT5 Python Service

- `GET /health`
- `GET /account`
- `GET /symbols/{symbol}`
- `GET /market/candles?symbol=XAUUSD&timeframe=M15&count=300`
- `GET /market/candles?symbol=XAUUSD&timeframe=M15&from=...&to=...`
- `GET /positions`
- `GET /positions?symbol=XAUUSD`
- `GET /history/orders?from=...&to=...`
- `GET /history/deals?from=...&to=...`
- `POST /orders/market`
- `POST /orders/close`

Errors return normalized JSON:

```json
{
  "success": false,
  "error_code": "MT5_INIT_FAILED",
  "message": "Unable to initialize MT5 terminal"
}
```

## Node Backend

- `GET /api/health`
- `POST /api/signals/scan`
- `POST /api/trades/execute`
- `GET /api/trades/open`
- `GET /api/trades/closed`
- `GET /api/account/snapshots`
- `POST /api/automation/toggle`
- `GET /api/analytics/summary`
- `GET /api/analytics/by-symbol`
- `GET /api/analytics/by-timeframe`
- `GET /api/analytics/by-session`
- `GET /api/analytics/by-hour`
- `GET /api/analytics/by-setup-type`
- `GET /api/analytics/by-strategy-version`
- `GET /api/analytics/by-parameter-version`
- `GET /api/analytics/by-model-version`
- `GET /api/analytics/rejections`
- `GET /api/analytics/ai-agreement`
- `GET /api/analytics/borderline`
- `GET /api/analytics/equity-curve`
- `GET /api/analytics/drawdown-curve`
- `GET /api/analytics/symbol-session`

