# Architecture

## Services

- `mt5-python-service`: MT5 terminal initialization, market/account/history/order endpoints, normalized JSON only.
- `backend`: rules engine, risk engine, AI review, DB persistence, Telegram, scheduler jobs, analytics APIs.
- `database`: exact PostgreSQL schema, views, and seed SQL from the production spec.

## Flow

1. Scheduler loads active `watched_symbols`.
2. Backend requests symbol info, candles, account, and positions from the Python MT5 service.
3. `trend_pullback_v1` computes features.
4. Hard reject rules run first.
5. Borderline flags are attached only if hard rules pass.
6. AI review runs only after hard rules pass and only when the AI gate allows it.
7. Final execution gate runs in Node.
8. Orders are sent through Python to MT5 only after the Node gate passes.
9. Setups, orders, positions, closures, snapshots, AI logs, and system logs persist in PostgreSQL.

## Safety

- `DEMO_ONLY=true` enforced in Node before execution.
- `OPENAI_ENABLED=false` by default.
- `AUTO_EXECUTION_ENABLED=false` by default.
- No DB writes occur in the Python service.
- UTC timestamps are used across the stack.
