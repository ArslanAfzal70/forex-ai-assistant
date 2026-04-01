# Forex AI Trading Assistant v2

## 1. Purpose

This document describes the current v2 implementation in this repository.

The system is a local-first, demo-only MT5 trading assistant that:
- connects to a locally running MetaTrader 5 terminal on Windows
- fetches market and account data through a Python FastAPI bridge
- runs a rules-first strategy engine in Node.js
- can optionally call OpenAI only after rules pass
- can auto-execute on a demo account only
- persists the full trade lifecycle for analytics and future learning

This document is not a future wishlist. It reflects the current codebase and current rule flow.

## 2. Core Operating Principles

1. Demo-only execution is hard enforced.
2. Rules remain the primary decision engine.
3. AI is optional and secondary.
4. AI never overrides hard safety or hard risk rules.
5. Python only owns MT5 transport.
6. Node owns strategy logic, risk, persistence, execution gating, jobs, analytics, and learning orchestration.
7. Completed candles only are used for signal logic.
8. UTC is the canonical runtime timezone for scheduling and stored timestamps.
9. Only `validated` setups may auto-execute.
10. `borderline` setups are stored and auditable but do not auto-execute.

## 3. Current Architecture

```text
MT5 Terminal (Windows, Demo Account)
  -> Python FastAPI MT5 Service
  -> Node.js Backend
  -> PostgreSQL
  -> Telegram / Analytics / Learning Jobs
```

### 3.1 Python MT5 Service

Current responsibility:
- initialize and shut down MT5
- fetch symbol info
- fetch candles
- fetch account data
- fetch positions
- fetch order history and deal history
- place market orders
- close positions
- normalize MT5 responses into stable JSON for the Node backend

Current route surface:
- `/health`
- `/account`
- `/market/candles`
- `/positions`
- `/history/orders`
- `/history/deals`
- `/orders/market`
- `/orders/close-position`
- `/symbols/{symbol}`

Reference: [main.py](/c:/dev/forex-ai-assistant/mt5-python-service/app/main.py)

### 3.2 Node Backend

Current responsibility:
- scan scheduling
- strategy evaluation
- rules engine
- risk sizing and gating
- final execution gating
- demo order submission
- setup, order, position, closure, and snapshot persistence
- Telegram alerts
- analytics APIs
- learning dataset generation and evaluation orchestration

Current API surface:
- `GET /api/health`
- `POST /api/signals/scan`
- `POST /api/trades/execute`
- `GET /api/trades/open`
- `GET /api/trades/closed`
- `GET /api/account/snapshots`
- `POST /api/automation/toggle`
- analytics endpoints under `/api/analytics/*`

Reference: [app.js](/c:/dev/forex-ai-assistant/backend/src/app.js)

## 4. Current Runtime Scope

### 4.1 Watched Symbols and Timeframes

The current seeded watchlist is:
- EURUSD: M5, M15, H1
- GBPUSD: M5, M15, H1
- USDJPY: M5, M15, H1
- XAUUSD: M5, M15, H1

That is 12 watched markets in total.

Reference: [seed.sql](/c:/dev/forex-ai-assistant/database/seed.sql)

### 4.2 Current Strategy

Current active strategy:
- `trend_pullback_v1`

Current seeded versions:
- rules version: `tp_rules_v2`
- default parameter set: `tp_params_v1`
- XAU override parameter set: `tp_params_xau_v1`
- active model version: `none`

### 4.3 Session Model

Session detection is based on UTC hour:
- `london`: 07:00 to 15:59 UTC
- `newyork`: 13:00 to 21:59 UTC
- `asia`: 00:00 to 08:59 UTC
- `offhours`: everything else

Current default allowed sessions:
- `london,newyork`

Current default blocked hours:
- `21,22,23,0,1`

Reference: [time.js](/c:/dev/forex-ai-assistant/backend/src/utils/time.js)

## 5. Current Database Layout

Current public schema contains 16 base tables:
- `strategies`
- `watched_symbols`
- `trade_setups`
- `trade_setup_features`
- `trade_setup_rejection_reasons`
- `market_snapshots`
- `trade_orders`
- `trade_positions`
- `trade_closures`
- `trade_outcome_features`
- `account_snapshots`
- `ai_decision_logs`
- `learning_runs`
- `model_registry`
- `parameter_registry`
- `system_logs`

Current public schema contains 20 views:
- `analytics_closed_trades_enriched`
- `analytics_trade_summary`
- `analytics_by_symbol`
- `analytics_by_timeframe`
- `analytics_by_session`
- `analytics_by_hour_of_day`
- `analytics_by_setup_type`
- `analytics_by_strategy_version`
- `analytics_by_parameter_version`
- `analytics_by_model_version`
- `analytics_rejection_reason_frequency`
- `analytics_borderline_reason_frequency`
- `analytics_validation_conversion_v1`
- `analytics_ai_agreement_vs_outcome`
- `analytics_borderline_setups_performance`
- `analytics_equity_curve`
- `analytics_drawdown_curve`
- `training_dataset_supervised_v1`
- `rejection_dataset_v1`
- `symbol_session_metrics_v1`

References:
- [schema.sql](/c:/dev/forex-ai-assistant/database/schema.sql)
- [views.sql](/c:/dev/forex-ai-assistant/database/views.sql)

## 6. Runtime Defaults and Safety Baseline

The example env defaults are intentionally safe:
- `OPENAI_ENABLED=false`
- `AUTO_EXECUTION_ENABLED=false`
- `DEMO_ONLY=true`
- `LEARNING_ENABLED=false`
- `MODEL_PROMOTION_ENABLED=false`

A local runtime may override these values. For example, a local demo environment may enable `AUTO_EXECUTION_ENABLED=true` while still keeping `DEMO_ONLY=true`.

Reference: [backend/.env.example](/c:/dev/forex-ai-assistant/backend/.env.example)

## 7. Current Decision Pipeline

The live rules-first pipeline is:

1. Fetch symbol info, candles, account, open positions, and recent closure stats.
2. Resolve the applicable parameter set for the symbol and timeframe.
3. Build a strategy candidate from completed candles only.
4. Run hard safety, market-quality, exposure, and risk checks.
5. Classify the setup as `rejected`, `borderline`, or `validated`.
6. If AI is enabled, optionally review only after rules pass.
7. Re-check freshness and final execution conditions.
8. Auto-execute only if the setup is still `validated` and execution is allowed.
9. Persist setup, features, reasons, snapshots, orders, positions, and later closures.

References:
- [signals.service.js](/c:/dev/forex-ai-assistant/backend/src/modules/signals/signals.service.js)
- [rules.engine.js](/c:/dev/forex-ai-assistant/backend/src/modules/rules/rules.engine.js)
- [trades.service.js](/c:/dev/forex-ai-assistant/backend/src/modules/trades/trades.service.js)

## 8. Current `trend_pullback_v1` Strategy Logic

Reference: [trendPullbackV1.strategy.js](/c:/dev/forex-ai-assistant/backend/src/modules/strategies/trendPullbackV1.strategy.js)

### 8.1 Candle Usage

- At least 251 candles are fetched.
- The newest candle is treated as open and excluded from signal logic.
- At least 250 completed candles are required.
- Signal logic always runs on completed candles only.

### 8.2 Indicator Set

The current strategy computes:
- EMA20 on close
- EMA50 on close
- ATR(14)
- RSI(14)
- fractal swing highs and swing lows

### 8.3 Trend Evaluation

Trend evaluation is now graded, not binary.

#### Layer 1: directional bias

Bullish bias requires:
- `EMA20 > EMA50`
- latest completed close at or above EMA20, or only slightly below within `trend_close_tolerance_points`

Bearish bias requires:
- `EMA20 < EMA50`
- latest completed close at or below EMA20, or only slightly above within `trend_close_tolerance_points`

If directional bias is missing, the setup is rejected with `TREND_NOT_CLEAR`.

#### Layer 2: meaningful swing structure

Fractal swings are filtered to remove micro-noise using `swing_noise_filter_points`.

Structure is then scored as:
- `strong`: both recent meaningful swing high and swing low support continuation
- `moderate`: one supports continuation and the other is neutral or only mildly messy
- `weak`: EMA bias exists but swing structure is noisy
- `contradictory`: swings actively oppose the EMA bias

If structure is contradictory, the setup is rejected with `TREND_NOT_CLEAR`.

#### Layer 3: trend strength score

The strategy computes:
- `swing_structure_score`
- EMA alignment score
- close-bias score
- final `trend_strength_score`

This score influences `validated` versus `borderline` instead of causing premature rejection in many cases.

### 8.4 Pullback Detection

The strategy no longer requires the latest completed candle to touch the pullback zone.

It now searches a recent closed-candle window controlled by `pullback_confirmation_window_candles`.

For bullish setups, any recent closed candle may qualify if it touches within buffer:
- EMA20
- the meaningful bullish structure zone

For bearish setups, any recent closed candle may qualify if it touches within buffer:
- EMA20
- the meaningful bearish structure zone

Stored pullback diagnostics include:
- `zone_touch_detected`
- `zone_touch_candle_index`
- `zone_touched_at_candle_time`
- `ideal_zone_price`
- `pullback_touch_age_candles`

If no touch exists in the allowed window, the setup is rejected with `PULLBACK_ZONE_NOT_REACHED`.

### 8.5 Confirmation Classification

Confirmation is now graded:
- `strong`
- `moderate`
- `weak`
- `absent`

Strong confirmations currently include:
- bullish engulfing
- bearish engulfing
- bullish rejection wick
- bearish rejection wick
- strong bullish body breakout
- strong bearish body breakout

Moderate confirmations currently include:
- directional continuation body
- zone reaction candle
- inside-break style continuation

Weak confirmations currently include:
- smaller directional close
- softer rejection from the zone

Stored confirmation diagnostics include:
- `confirmation_type`
- `confirmation_strength_score`
- `confirmation_quality`
- `confirmation_candle_index`
- `confirmation_at_candle_time`

Only truly absent directional reaction is rejected as `CONFIRMATION_NOT_PRESENT`.

### 8.6 Entry, Stop, and Take Profit

Entry:
- buy uses current ask
- sell uses current bid

Stop loss:
- bullish uses the lower of confirmation-candle low and meaningful swing low, minus ATR buffer
- bearish uses the higher of confirmation-candle high and meaningful swing high, plus ATR buffer

Take profit:
- starts from the fixed RR target
- effective TP room is compared with nearby opposing structure

Stored pricing diagnostics include:
- `entry`
- `stop_loss`
- `take_profit`
- `stop_loss_points`
- `take_profit_points`
- `entry_distance_points`
- `effective_tp_room_points`
- `effective_risk_reward_ratio`
- `distance_to_support_points`
- `distance_to_resistance_points`
- `nearby_structure_limits_tp`

### 8.7 Entry Distance Handling

Entry distance is now graded:
- within `max_entry_distance_points`: normal
- above max but within `entry_distance_borderline_multiplier`: borderline stretched
- beyond that: hard reject as `ENTRY_TOO_FAR`

This reduces false rejections from modestly stretched but still tradable confirmations.

### 8.8 RR and Opposing Structure Handling

The strategy computes:
- fixed RR take-profit target
- effective room to nearby opposing structure

Behavior:
- if effective room cannot satisfy minimum RR: reject with `RR_BELOW_MINIMUM`
- if minimum RR is still met but target RR is constrained by structure: mark as borderline with `NEARBY_STRUCTURE_LIMITS_TP` and `RR_BELOW_TARGET`

### 8.9 Freshness and Expiry

Expiry now follows confirmation timing, not just simplistic detection timing.

A setup expires when:
- `expires_at` has passed
- too many completed candles have passed since confirmation
- price has drifted too far from the ideal zone

Stored timing fields include:
- `zone_touched_at_candle_time`
- `confirmation_at_candle_time`
- `detected_at`
- `expires_at`

## 9. Current Hard Reject Rules

The following remain hard rejects and were not weakened by the refinement:
- symbol not allowed
- timeframe not allowed
- watched symbol disabled
- strategy inactive
- account not demo when demo-only is enabled
- free margin percent below minimum
- account drawdown above maximum
- daily realized loss above maximum
- consecutive loss limit reached
- max open trades total reached
- max open trades per symbol reached
- duplicate same-direction position exists
- opposite position exists while hedging is disabled
- correlated exposure above maximum
- symbol not visible or not selectable
- invalid bid or ask
- symbol trade mode disallows trading
- spread above hard maximum
- ATR below minimum or above maximum
- session not allowed
- blocked UTC hour
- setup not built from completed candle logic
- entry cannot be derived
- stop loss cannot be derived
- take profit cannot be derived
- effective RR below minimum
- entry clearly too far from ideal zone
- setup already expired
- stop loss below broker minimum stop level
- stop loss above maximum stop width
- stop loss below minimum stop width
- risk plan invalid
- margin requirement exceeds free margin
- max trades per day reached
- duplicate submitted order
- final execution on non-demo account
- execution attempted for non-validated status

Reference: [rules.engine.js](/c:/dev/forex-ai-assistant/backend/src/modules/rules/rules.engine.js#L42)

## 10. Current Borderline Classification Rules

A setup becomes `borderline` when hard rejects do not exist but quality is imperfect.

Current borderline reasons include:
- `TREND_WEAK`
- `STRUCTURE_NOISY`
- `PULLBACK_TOUCH_OLD_BUT_VALID`
- `CLOSE_NEAR_EMA_TOLERANCE`
- `CONFIRMATION_MODERATE`
- `CONFIRMATION_WEAK`
- `ENTRY_STRETCHED`
- `NEARBY_STRUCTURE_LIMITS_TP`
- `RR_BELOW_TARGET`
- `SPREAD_NEAR_MAX`
- `ATR_NEAR_UPPER_BOUND`

Borderline setups are:
- persisted
- feature-extracted
- visible in analytics
- eligible for optional AI review
- not eligible for automatic execution

## 11. Current Status Model

Current setup statuses:
- `rejected`
- `borderline`
- `validated`
- `ai_rejected`
- `order_pending`
- `execution_rejected`
- `executed`
- `order_failed`
- `expired`

Current order statuses:
- `pending`
- `submitted`
- `failed`
- `filled`
- `cancelled`
- `reconciled`

Current position statuses:
- `open`
- `closed`
- `closed_pending_history`

Reference: [enums.js](/c:/dev/forex-ai-assistant/backend/src/utils/enums.js)

## 12. Current Parameter System

Reference: [strategyParams.js](/c:/dev/forex-ai-assistant/backend/src/utils/strategyParams.js)

### 12.1 Shared FX parameter set: `tp_params_v1`

Current seeded values:
- `min_risk_reward_ratio = 1.5`
- `target_risk_reward_ratio = 2.0`
- `max_spread_points = 25`
- `min_atr_points = 10`
- `max_atr_points = 250`
- `max_entry_distance_points = 30`
- `min_stop_loss_points = 50`
- `max_stop_loss_points = 500`
- `pullback_zone_buffer_points = 15`
- `atr_multiplier_for_sl_buffer = 0.25`
- `setup_expiry_candles = 3`
- `trend_close_tolerance_points = 5`
- `pullback_confirmation_window_candles = 3`
- `moderate_confirmation_threshold = 60`
- `strong_confirmation_threshold = 80`
- `trend_strength_valid_threshold = 45`
- `trend_strength_strong_threshold = 65`
- `entry_distance_borderline_multiplier = 1.25`
- `swing_noise_filter_points = 10`

### 12.2 XAUUSD parameter override: `tp_params_xau_v1`

Current seeded values:
- `min_risk_reward_ratio = 1.5`
- `target_risk_reward_ratio = 2.0`
- `max_spread_points = 80`
- `min_atr_points = 60`
- `max_atr_points = 4000`
- `max_entry_distance_points = 80`
- `min_stop_loss_points = 180`
- `max_stop_loss_points = 5000`
- `pullback_zone_buffer_points = 50`
- `atr_multiplier_for_sl_buffer = 0.25`
- `setup_expiry_candles = 3`
- `trend_close_tolerance_points = 20`
- `pullback_confirmation_window_candles = 3`
- `moderate_confirmation_threshold = 60`
- `strong_confirmation_threshold = 80`
- `trend_strength_valid_threshold = 45`
- `trend_strength_strong_threshold = 65`
- `entry_distance_borderline_multiplier = 1.25`
- `swing_noise_filter_points = 35`

These are resolved from DB first and fall back to env defaults if needed.

## 13. Current Execution Gating

Even after a setup is `validated`, execution is still blocked unless all final conditions pass:
- auto execution is enabled, unless the call is manual
- account still satisfies demo-only requirement
- setup status is still `validated`
- freshness still passes
- AI gate passes if AI review was required
- risk plan is valid
- order payload is valid
- duplicate submitted order does not already exist

Reference: [trades.service.js](/c:/dev/forex-ai-assistant/backend/src/modules/trades/trades.service.js)

## 14. Current Logging, Persistence, and Analytics Behavior

The system currently persists:
- every stored setup
- structured setup features
- structured hard reject reasons
- borderline flags in `context_json`
- market snapshots when enabled
- risk plan and rule evaluation context
- orders, positions, closures, and outcome features
- account snapshots
- AI decision logs when AI is enabled
- system logs

Analytics currently support:
- rejection frequency
- borderline reason frequency
- validation conversion by symbol and timeframe
- closed trade summaries
- symbol and timeframe performance
- session and hour performance
- equity and drawdown curves
- training and rejection datasets

References:
- [views.sql](/c:/dev/forex-ai-assistant/database/views.sql)
- [analytics.js](/c:/dev/forex-ai-assistant/backend/src/db/queries/analytics.js)

## 15. Current Monitoring Queries

Useful live checks:

```sql
SELECT status, COUNT(*)
FROM trade_setups
WHERE detected_at >= NOW() - INTERVAL '30 minutes'
GROUP BY status
ORDER BY status;
```

```sql
SELECT id, symbol, timeframe, status, setup_reason, parameter_set_version, detected_at
FROM trade_setups
ORDER BY id DESC
LIMIT 20;
```

```sql
SELECT id, setup_id, order_status, mt5_order_ticket, submitted_at, execution_error_message
FROM trade_orders
ORDER BY id DESC
LIMIT 20;
```

Interpretation:
- `rejected` only means the scanner is running but no executable setups formed yet
- `borderline` means the refinement is catching imperfect but still meaningful setups
- `validated` means the setup passed rules
- rows in `trade_orders` mean execution was attempted

## 16. Learning and AI Notes

Current learning architecture remains present but controlled:
- dataset building exists
- training orchestration exists
- evaluation and promotion hooks exist
- live rule changes are not automatic

Current AI behavior:
- AI is optional
- AI reviews only after rules pass
- AI cannot override hard rejects
- AI can influence execution only when enabled and only after a setup is already rule-approved

## 17. Summary of the Current Refinement

The current refined v2 implementation keeps hard protections intact while reducing over-rejection by:
- relaxing trend evaluation into directional bias plus structure scoring
- using a recent pullback-touch window instead of latest-candle-only touch
- grading confirmation quality instead of forcing textbook-only confirmations
- grading entry stretch instead of hard-rejecting every modest extension
- distinguishing minimum RR failure from nearby-structure TP compression
- moving many imperfect-but-acceptable setups into `borderline` instead of `rejected`
- keeping final execution strict and demo-only

This is the current operating model of the repository.

## 18. Offline Backtesting

The project now includes a separate backtesting module inside the backend.

Characteristics:
- reuses the live `trend_pullback_v1` strategy
- reuses the live rules engine and risk engine
- replays historical candles without lookahead bias
- simulates trades without sending live MT5 orders
- writes JSON artifacts only under `training-artifacts/backtests`
- uses compact output by default: `summary.json`, `setups.json`, and `trades.json`
- can write split helper files only when `BACKTEST_OUTPUT_VERBOSE=true`
- does not write backtest data into PostgreSQL

Reference: [docs/backtesting.md](/c:/dev/forex-ai-assistant/docs/backtesting.md)

