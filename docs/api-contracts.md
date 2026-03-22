# API Contracts

## MT5 Python Service

- `GET /health`
- `GET /account`
- `GET /symbols/{symbol}`
- `GET /market/candles?symbol=EURUSD&timeframe=M15&count=300`
- `GET /positions`
- `GET /history/orders?from=...&to=...`
- `GET /history/deals?from=...&to=...`
- `POST /orders/market`
- `POST /orders/close`

Errors return:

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
- `GET /api/analytics/summary`
- `GET /api/analytics/by-symbol`
- `GET /api/analytics/by-timeframe`
- `GET /api/analytics/equity-curve`
- `GET /api/account/snapshots`
- `POST /api/automation/toggle`
