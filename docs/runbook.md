# Runbook

## Prerequisites

- MetaTrader 5 on Windows logged into a demo account
- Python 3.11+
- Node.js 20+
- PostgreSQL 15+

## Start Order

1. Create `forex_ai` database.
2. Apply `database/schema.sql`, `database/views.sql`, and `database/seed.sql`.
3. Start `mt5-python-service` with `.env` configured for the local MT5 terminal.
4. Start `backend` with `.env` configured for local PostgreSQL.
5. Verify `GET /api/health`.
6. Keep `OPENAI_ENABLED=false` and `AUTO_EXECUTION_ENABLED=false` for first validation stage.

## Failure Rules

- If MT5 is unreachable, do not scan.
- If DB is down, do not execute.
- If Telegram fails, log and continue.
- If AI fails and `AI_FAIL_OPEN=false`, do not execute.
- If history sync misses a closure, the next sync must reconcile it from MT5 history.
