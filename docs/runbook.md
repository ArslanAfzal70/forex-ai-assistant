# Runbook

## Prerequisites

- MetaTrader 5 on Windows logged into a demo account
- Python 3.11+
- Node.js 20+
- PostgreSQL 15+

## Start Order

1. Create the `forex_ai` database.
2. Apply `database/schema.sql`, `database/views.sql`, and `database/seed.sql`.
3. Start `mt5-python-service` on `127.0.0.1:8000` with a demo account configured.
4. Start `backend` on `127.0.0.1:3000`.
5. Verify `GET /api/health`.
6. Keep `OPENAI_ENABLED=false`, `AUTO_EXECUTION_ENABLED=false`, `LEARNING_ENABLED=false`, and `MODEL_PROMOTION_ENABLED=false` during first validation.

## Failure Rules

- If MT5 is unreachable or not initialized, do not scan or execute.
- If DB is down, do not execute.
- If AI fails and `AI_FAIL_OPEN=false`, store the failure and block execution.
- If Telegram fails, log and continue.
- If a setup expires after detection, mark it expired before execution.
- `syncHistory.job` must reconcile both order history and deal history.

## Backtesting

Run backtests from ackend with:

`ash
npm run backtest -- --from=2026-03-01T00:00:00Z --to=2026-03-31T23:59:59Z --mode=diagnostic
`

Detailed usage and artifact layout are documented in [docs/backtesting.md](/c:/dev/forex-ai-assistant/docs/backtesting.md).
