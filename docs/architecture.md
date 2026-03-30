# Architecture

## Services

- `mt5-python-service`: MT5 initialization, symbol/account/position/history retrieval, market order placement, position close, and normalized JSON responses only.
- `backend`: strategy scan scheduler, rules engine, risk sizing, AI gating, execution decisions, PostgreSQL writes, lifecycle sync, Telegram alerts, analytics APIs, dataset building, model training/evaluation, parameter optimization, and promotion logic.
- `database`: PostgreSQL schema, views, seeds, and backend-local migration copies for the v2 runtime.
- `training-artifacts`: local datasets, model artifacts, evaluations, and parameter-set artifacts written by offline jobs.

## Runtime Flow

1. `scanMarkets.job` loads active `watched_symbols`.
2. Backend fetches symbol info, candles, account state, and positions from the MT5 service.
3. `trend_pullback_v1` computes structured setup data.
4. Hard rules run first. Borderline flags apply only if hard rules pass.
5. Backend persists setup, setup features, rejection reasons, and market snapshot.
6. AI review runs only after hard rules pass and only when the AI gate allows it.
7. Final execution gate runs in Node and enforces demo-only, duplicate prevention, risk validity, and AI requirements.
8. Orders are sent to MT5 only after the Node gate passes.
9. `syncPositions.job` and `syncHistory.job` reconcile positions, orders, closures, and outcome features.
10. Offline learning jobs build datasets, train/evaluate candidates, optimize parameters, and promote only guarded candidates.

## Safety

- `DEMO_ONLY=true` blocks execution on non-demo accounts.
- `OPENAI_ENABLED=false` by default.
- `AUTO_EXECUTION_ENABLED=false` by default.
- `LEARNING_ENABLED=false` by default.
- `MODEL_PROMOTION_ENABLED=false` by default.
- Python performs no DB writes and owns no business rules.
- UTC timestamps are stored everywhere.
