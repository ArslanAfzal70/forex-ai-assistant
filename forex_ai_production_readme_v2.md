# Forex AI Trading Assistant — Production Spec v2 (Local-Only, Demo-Only, Learning-Ready)

## 1) Purpose

Build a **local-first, demo-only forex trading assistant** that:

- connects to **MetaTrader 5 (MT5)** running on Windows
- scans selected symbols and timeframes on schedule
- applies a **rules-first** strategy engine
- calls **OpenAI only after rules pass** for compact review and explanation
- can auto-execute trades on a **demo account only**
- records the full trade lifecycle automatically
- stores enough structured data for future **training, replay, optimization, and custom model building**
- can run on a laptop whenever services are started
- can improve over time through **controlled offline learning**, not uncontrolled live self-modification

This system is **not** a magic prediction engine. It is:

- a **strategy execution engine**
- a **risk-controlled demo trading sandbox**
- a **decision audit system**
- a **data collection pipeline**
- a **future model training foundation**

---

## 2) Non-Negotiable Principles

1. **Demo only**
   - The backend must hard-block execution if the MT5 account is not a demo account.

2. **Rules first**
   - AI must never be the primary scanner or primary validator.

3. **AI second**
   - AI is called only after hard rules pass, and only for valid or borderline-valid setups.

4. **AI never overrides hard rules**
   - If a hard rule fails, no AI call should be made.
   - If AI says "buy" but a hard rule failed earlier, trade stays rejected.

5. **Cost control**
   - AI usage must be gated by env switches, hourly limits, daily limits, and rules-based filtering.

6. **Node owns business logic and DB writes**
   - Python service only talks to MT5 and returns normalized data.
   - Node backend handles rules, risk, AI, DB, Telegram, jobs, learning orchestration, and analytics.

7. **UTC everywhere**
   - All DB timestamps stored in UTC.

8. **Fail safe**
   - Safe defaults:
     - `OPENAI_ENABLED=false`
     - `AUTO_EXECUTION_ENABLED=false`
     - `DEMO_ONLY=true`
     - `LEARNING_ENABLED=false`
     - `MODEL_PROMOTION_ENABLED=false`

9. **No uncontrolled self-modification**
   - The bot must never change execution rules live based only on recent wins/losses.
   - Any learning output must go through **offline evaluation, promotion rules, versioning, and rollback support**.

10. **Every decision must be explainable**
    - Every scan, rejection, validation, AI review, execution attempt, and closure must leave a machine-readable audit trail.

---

## 3) System Architecture

```text
MT5 Terminal (Windows, Demo Account)
        ↓
Python FastAPI MT5 Service
        ↓
Node.js Backend
        ↓
PostgreSQL
        ↓
Telegram Alerts
        ↓
Optional Dashboard
        ↓
Offline Learning / Training Jobs
```

### Responsibilities

#### A. Python MT5 Service
Responsible for:
- MT5 terminal connect/init/shutdown
- candles/ticks fetch
- symbol info
- account info
- positions
- order history
- deal history
- place market order
- close position
- normalize raw MT5 responses into stable JSON for Node

#### B. Node Backend
Responsible for:
- strategy scan scheduler
- rules engine
- risk engine
- AI scoring
- execution gating
- order request flow
- DB persistence
- trade lifecycle sync
- Telegram alerts
- analytics queries/APIs
- feature extraction
- replay dataset building
- model training orchestration
- optimizer orchestration
- promotion/rollback logic

#### C. PostgreSQL
Responsible for:
- strategy config
- watched symbols
- setups
- structured setup features
- market snapshots
- orders
- positions
- closures
- structured outcome features
- account snapshots
- AI logs
- system logs
- learning runs
- model registry
- parameter registry
- analytics views

---

## 4) Architecture Philosophy for Learning

The system must improve through the following loop:

1. **Scan markets**
2. **Apply hard rules**
3. **Optionally ask AI for compact review**
4. **Execute only when fully allowed**
5. **Store all structured pre-trade and post-trade data**
6. **Build replay/training datasets offline**
7. **Train/evaluate candidate models or tuned parameters offline**
8. **Compare candidate vs current version**
9. **Promote only if candidate is measurably better**
10. **Keep full version history and rollback support**

### Important
The system should **collect data continuously**, but should **not retrain and change live behavior continuously inside the scan loop**.

---

## 5) Monorepo Structure

```text
forex-ai-assistant/
  README.md
  .gitignore
  .env.example

  mt5-python-service/
    app/
      main.py
      config.py
      mt5_client.py
      dependencies.py
      routes/
        health.py
        market.py
        account.py
        positions.py
        history.py
        orders.py
        symbols.py
      services/
        market_service.py
        account_service.py
        position_service.py
        history_service.py
        order_service.py
        symbol_service.py
      schemas/
        common.py
        market.py
        account.py
        positions.py
        orders.py
        history.py
        symbols.py
      utils/
        logger.py
        mapper.py
        errors.py
        timeframe.py
        numbers.py
    requirements.txt
    .env.example

  backend/
    src/
      app.js
      server.js
      config/
        env.js
        db.js
      modules/
        health/
        mt5/
        rules/
        risk/
        strategies/
        signals/
        trades/
        analytics/
        telegram/
        ai/
        account/
        logs/
        learning/
          featureBuilder/
          labeler/
          replay/
          datasets/
          training/
          evaluation/
          optimizer/
          registry/
          promotion/
      jobs/
        scanMarkets.job.js
        syncPositions.job.js
        syncHistory.job.js
        snapshotAccount.job.js
        sendDailySummary.job.js
        buildTrainingDataset.job.js
        evaluateCandidateModel.job.js
        trainCandidateModel.job.js
        promoteCandidateModel.job.js
        optimizeParameters.job.js
      db/
        migrations/
        seeds/
        queries/
      utils/
        logger.js
        time.js
        math.js
        validators.js
        enums.js
    package.json
    .env.example

  database/
    schema.sql
    views.sql
    seed.sql

  docs/
    architecture.md
    api-contracts.md
    strategy-spec.md
    prompts.md
    runbook.md
    learning-spec.md
    model-promotion-spec.md

  dashboard/
    README.md

  training-artifacts/
    datasets/
    models/
    evaluations/
    parameter-sets/
```

---

## 6) Phase Scope

### Phase 1 — MVP
Included:
- local-only
- demo-only
- MT5 Python integration
- PostgreSQL DB
- rules-first scan engine
- AI scoring/explanation
- Telegram alerts
- automatic demo execution
- automatic trade sync
- analytics APIs
- one initial strategy: `trend_pullback_v1`

Excluded:
- real-money trading
- cloud/VPS
- multi-user auth
- mobile app
- advanced ML-based execution
- broker abstraction beyond MT5

### Phase 2 — Learning-Ready
Included:
- structured feature storage
- structured rejection reasons
- structured outcome labels
- market snapshot persistence
- dataset builder jobs
- candidate parameter optimization
- candidate model training
- offline evaluation
- model registry
- parameter registry
- promotion rules
- rollback support

### Phase 3 — Optional Advanced Intelligence
Possible later:
- learned trade quality classifier
- probability-of-win model
- symbol/session-specific parameter sets
- learned execution threshold tuning
- anomaly detection
- sequence-based models only after enough data exists

---

## 7) Rule Engine Design

A setup goes through these stages:

1. Load symbol config
2. Fetch market/account/position state
3. Compute strategy features
4. Apply hard reject rules
5. If pass → create candidate setup
6. If AI enabled and allowed → AI scoring
7. Apply final execution gate
8. If pass and automation enabled → execute demo order
9. Persist all structured records
10. Alert via Telegram
11. Later, label outcome and feed learning pipeline

### 7.1 Hard Reject Rules (Must All Pass)

#### A. Symbol & Config Rules
Reject if:
- symbol is not in `ALLOWED_SYMBOLS`
- timeframe is not in `ALLOWED_TIMEFRAMES`
- symbol is disabled in `watched_symbols`
- strategy is inactive
- candle count fetched is below minimum required

#### B. MT5 & Account Safety Rules
Reject if:
- MT5 service is unreachable
- MT5 terminal not initialized
- account info unavailable
- account is not demo and `DEMO_ONLY=true`
- free margin percent < `MIN_FREE_MARGIN_PERCENT`
- account drawdown percent > `MAX_ACCOUNT_DRAWDOWN_PERCENT`
- daily realized loss percent > `MAX_DAILY_LOSS_PERCENT`
- max consecutive losses today > `MAX_CONSECUTIVE_LOSSES_PER_DAY`

#### C. Position Exposure Rules
Reject if:
- open trades count >= `MAX_OPEN_TRADES_TOTAL`
- open trades on symbol >= `MAX_OPEN_TRADES_PER_SYMBOL`
- there is already an open position in same direction and duplicates are not allowed
- there is already an opposite position and hedging is disabled
- total exposure across correlated symbols > `MAX_CORRELATED_EXPOSURE_PERCENT`

#### D. Market Quality Rules
Reject if:
- market closed for symbol
- symbol trading mode disallows trading
- spread points > `MAX_SPREAD_POINTS`
- ATR below `MIN_ATR_POINTS`
- ATR above `MAX_ATR_POINTS`
- slippage/deviation setting invalid
- session not allowed
- current hour is in blocked hours
- candle is incomplete when strategy requires candle close confirmation

#### E. Strategy Validation Rules
Reject if:
- trend direction not clear
- pullback zone not reached
- confirmation candle not present
- stop loss cannot be derived
- take profit cannot be derived
- planned RR < `MIN_RISK_REWARD_RATIO`
- entry distance from ideal zone > `MAX_ENTRY_DISTANCE_POINTS`
- setup age > `SETUP_EXPIRY_CANDLES`
- stop loss points < broker minimum stop level
- stop loss points > `MAX_STOP_LOSS_POINTS`
- stop loss points < `MIN_STOP_LOSS_POINTS`

#### F. Risk Rules
Reject if:
- calculated risk amount > `MAX_RISK_PER_TRADE_PERCENT`
- calculated lot size < symbol min volume
- calculated lot size > symbol max volume
- calculated lot size not aligned to volume step
- required margin exceeds free margin
- daily trade count >= `MAX_TRADES_PER_DAY`

### 7.2 Borderline Rules (AI May Review)
These do not auto-reject, but mark setup as `borderline=true`:
- RR slightly above minimum but below ideal
- trend strength weak but still valid
- spread near upper threshold
- confirmation candle present but weak body
- nearby resistance/support reduces TP room
- volatility near upper boundary

When `AI_ONLY_ON_BORDERLINE_SETUPS=true`, AI is called only for setups marked borderline.

### 7.3 Final Execution Gate
A setup can be executed only if:
- hard rules passed
- `AUTO_EXECUTION_ENABLED=true`
- `DEMO_ONLY=true`
- account confirmed demo
- setup status = `validated`
- AI is disabled OR AI review passed threshold
- risk engine returned valid lot size
- order payload passed broker constraints
- no duplicate order for same setup already submitted

---

## 8) Strategy Spec — `trend_pullback_v1`

This is the first required strategy for MVP.

### 8.1 Inputs
- symbol
- timeframe (`M5`, `M15`, `H1`)
- minimum candle count: `250`
- EMA 20
- EMA 50
- ATR 14
- optional RSI 14 for diagnostics only

### 8.2 Trend Definition

#### Bullish Trend
Bullish if all are true:
- EMA20 > EMA50
- last confirmed swing high > previous swing high
- last confirmed swing low > previous swing low
- close of latest completed candle > EMA20

#### Bearish Trend
Bearish if all are true:
- EMA20 < EMA50
- last confirmed swing high < previous swing high
- last confirmed swing low < previous swing low
- close of latest completed candle < EMA20

If neither bullish nor bearish, reject setup.

### 8.3 Swing Detection
Use fractal-style approach:
- swing high = candle high greater than highs of 2 candles left and 2 candles right
- swing low = candle low lower than lows of 2 candles left and 2 candles right

Need at least two recent valid swing highs and two recent swing lows.

### 8.4 Pullback Zone Definition

#### Bullish
Valid pullback if latest completed candle low or close touches one of:
- EMA20 ± `PULLBACK_ZONE_BUFFER_POINTS`
- most recent bullish demand structure zone ± buffer

#### Bearish
Valid pullback if latest completed candle high or close touches one of:
- EMA20 ± `PULLBACK_ZONE_BUFFER_POINTS`
- most recent bearish supply structure zone ± buffer

If price has not reached pullback zone, reject.

### 8.5 Confirmation Candle

#### Bullish confirmation valid if one of:
- bullish engulfing candle
- rejection wick from pullback zone with bullish close
- strong bullish body candle closing above prior candle high

#### Bearish confirmation valid if one of:
- bearish engulfing candle
- rejection wick from pullback zone with bearish close
- strong bearish body candle closing below prior candle low

If no confirmation, reject.

### 8.6 Entry Price
Use market order at scan time based on current bid/ask:
- buy entry = current ask
- sell entry = current bid

Generate setup only after confirmation candle has closed.

### 8.7 Stop Loss Formula

#### Bullish
- base SL = min(low of confirmation candle, latest swing low)
- final SL = base SL - (`ATR_MULTIPLIER_FOR_SL_BUFFER` * ATR)

#### Bearish
- base SL = max(high of confirmation candle, latest swing high)
- final SL = base SL + (`ATR_MULTIPLIER_FOR_SL_BUFFER` * ATR)

### 8.8 Take Profit Formula
Primary:
- TP = entry + (RR target × risk points) for buy
- TP = entry - (RR target × risk points) for sell

Where:
- RR target = max(`MIN_RISK_REWARD_RATIO`, `TARGET_RISK_REWARD_RATIO`)

Optional:
- if major opposing structure is closer than full RR target, mark setup borderline

### 8.9 Setup Expiry
A validated setup expires if:
- more than `SETUP_EXPIRY_CANDLES` completed candles pass without execution
- or price moves away from ideal zone by more than `MAX_ENTRY_DISTANCE_POINTS`

### 8.10 Risk Sizing Formula
Use fixed fractional risk:
1. `risk_amount = account_base * (MAX_RISK_PER_TRADE_PERCENT / 100)`
2. `raw_lot = risk_amount / monetary_loss_per_lot_at_stop`
3. normalize to symbol `volume_step`
4. clamp between `volume_min` and `volume_max`

If normalized lot becomes 0 or invalid, reject.

---

## 9) AI Usage Specification

### 9.1 AI Role
AI is a **secondary reviewer and explainer**, not the primary strategy engine.

Use AI for:
- compact quality review
- explanation
- borderline setup review
- optional daily summary narrative
- optional post-trade reflection narrative

Do not use AI for:
- raw scanning of all candles all day
- live self-learning
- lot size decisions
- overriding hard rules
- bypassing demo-only restriction
- direct order placement

### 9.2 When AI Is Allowed
AI may be called only if:
- `OPENAI_ENABLED=true`
- hard rules passed
- `AI_MAX_CALLS_PER_HOUR` not exceeded
- `AI_MAX_CALLS_PER_DAY` not exceeded
- setup status is `validated` or `borderline`
- setup is not duplicate within `AI_DEDUP_WINDOW_MINUTES`

### 9.3 AI Input Contract

```json
{
  "strategy": "trend_pullback_v1",
  "symbol": "EURUSD",
  "timeframe": "M15",
  "trend_direction": "bullish",
  "entry_price": 1.0842,
  "stop_loss": 1.0828,
  "take_profit": 1.0870,
  "risk_reward_ratio": 2.0,
  "spread_points": 12,
  "atr_points": 34,
  "session": "london",
  "trend_strength_score": 78,
  "confirmation_type": "bullish_engulfing",
  "distance_to_resistance_points": 85,
  "distance_to_support_points": 22,
  "borderline_flags": ["near_resistance"],
  "notes": "Pullback into EMA20 and prior demand zone"
}
```

### 9.4 AI Output Contract

```json
{
  "decision_review": "buy",
  "confidence_score": 78,
  "quality": "medium",
  "summary": "Bullish pullback setup is valid with acceptable RR. Nearby resistance reduces upside slightly.",
  "reasons": [
    "Trend aligned",
    "Confirmation candle valid",
    "RR meets threshold"
  ],
  "risks": [
    "Nearby resistance",
    "Moderate momentum"
  ],
  "should_execute": true
}
```

### 9.5 AI Failure Behavior
- If `AI_FAIL_OPEN=false` → reject execution but still store setup and error log
- If `AI_FAIL_OPEN=true` → allow rules-only execution only if explicitly enabled

---

## 10) Learning & Improvement Architecture

## 10.1 Goal
The system must improve with time through **data collection + offline learning + controlled promotion**, not through uncontrolled live self-editing.

## 10.2 Learning Layers

### Layer A — Data Collection
Store:
- all setups
- all rejected setups
- all structured pre-trade features
- all market snapshots used at decision time
- all AI decisions
- all execution details
- all post-trade outcomes
- all account/risk context

### Layer B — Labeling
After a trade closes, derive labels such as:
- win/loss/breakeven
- realized RR
- max favorable excursion (MFE)
- max adverse excursion (MAE)
- bars until close
- close path quality
- whether TP was nearly reached before reversal
- whether trade was cut by spread spike or volatility regime

### Layer C — Dataset Builder
Periodic jobs must produce:
- supervised training dataset
- parameter optimization dataset
- rejection analysis dataset
- symbol/session performance dataset

### Layer D — Candidate Generation
The system may generate:
- candidate parameter sets
- candidate execution thresholds
- candidate learned models

### Layer E — Evaluation
Before promotion, compare candidate vs active version on:
- win rate
- expectancy
- profit factor
- drawdown
- max losing streak
- trade count stability
- symbol/session robustness
- recent-period holdout performance

### Layer F — Promotion Rules
Promote only if candidate:
- beats active baseline by defined thresholds
- does not violate drawdown limits
- has enough sample size
- performs acceptably on recent holdout data
- is saved with full metadata and rollback support

---

## 11) PostgreSQL Schema (Core + Learning-Ready Additions)

Below is the required schema direction. Keep exact types close to this unless implementation constraints require tiny adjustments.

## 11.1 `strategies`
```sql
CREATE TABLE IF NOT EXISTS strategies (
  id BIGSERIAL PRIMARY KEY,
  code VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  active_rules_version VARCHAR(64),
  active_parameter_set_version VARCHAR(64),
  active_model_version VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

## 11.2 `watched_symbols`
```sql
CREATE TABLE IF NOT EXISTS watched_symbols (
  id BIGSERIAL PRIMARY KEY,
  symbol VARCHAR(32) NOT NULL,
  timeframe VARCHAR(10) NOT NULL,
  strategy_id BIGINT NOT NULL REFERENCES strategies(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  max_open_trades INTEGER NOT NULL DEFAULT 1,
  priority INTEGER NOT NULL DEFAULT 100,
  symbol_group VARCHAR(64),
  session_profile VARCHAR(64),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(symbol, timeframe, strategy_id)
);
```

## 11.3 `trade_setups`
```sql
CREATE TABLE IF NOT EXISTS trade_setups (
  id BIGSERIAL PRIMARY KEY,
  strategy_id BIGINT NOT NULL REFERENCES strategies(id),
  symbol VARCHAR(32) NOT NULL,
  timeframe VARCHAR(10) NOT NULL,
  setup_fingerprint VARCHAR(255) NOT NULL,
  market_direction VARCHAR(16) NOT NULL,
  status VARCHAR(32) NOT NULL,
  rejection_stage VARCHAR(64),
  borderline BOOLEAN NOT NULL DEFAULT FALSE,
  decision_source VARCHAR(32) NOT NULL DEFAULT 'rules',
  rules_version VARCHAR(64),
  parameter_set_version VARCHAR(64),
  model_version VARCHAR(64),
  feature_schema_version VARCHAR(64) NOT NULL DEFAULT 'v1',
  entry_price NUMERIC(18,8),
  stop_loss NUMERIC(18,8),
  take_profit NUMERIC(18,8),
  risk_reward_ratio NUMERIC(10,4),
  spread_points NUMERIC(10,2),
  atr_points NUMERIC(10,2),
  trend_strength_score NUMERIC(10,2),
  confirmation_type VARCHAR(64),
  setup_reason TEXT,
  context_json JSONB,
  ai_called BOOLEAN NOT NULL DEFAULT FALSE,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(setup_fingerprint)
);
CREATE INDEX IF NOT EXISTS idx_trade_setups_symbol_timeframe ON trade_setups(symbol, timeframe);
CREATE INDEX IF NOT EXISTS idx_trade_setups_status ON trade_setups(status);
CREATE INDEX IF NOT EXISTS idx_trade_setups_detected_at ON trade_setups(detected_at DESC);
```

## 11.4 `trade_setup_features`
This table is critical. Do not rely only on `context_json`.

```sql
CREATE TABLE IF NOT EXISTS trade_setup_features (
  id BIGSERIAL PRIMARY KEY,
  setup_id BIGINT NOT NULL UNIQUE REFERENCES trade_setups(id) ON DELETE CASCADE,
  trend_direction VARCHAR(16),
  session_name VARCHAR(32),
  hour_of_day INTEGER,
  day_of_week INTEGER,
  ema20 NUMERIC(18,8),
  ema50 NUMERIC(18,8),
  ema_distance_points NUMERIC(10,2),
  atr_value NUMERIC(18,8),
  atr_percentile NUMERIC(10,4),
  spread_percentile NUMERIC(10,4),
  candle_body_points NUMERIC(10,2),
  candle_upper_wick_points NUMERIC(10,2),
  candle_lower_wick_points NUMERIC(10,2),
  candle_range_points NUMERIC(10,2),
  pullback_depth_points NUMERIC(10,2),
  entry_distance_points NUMERIC(10,2),
  stop_loss_points NUMERIC(10,2),
  take_profit_points NUMERIC(10,2),
  distance_to_support_points NUMERIC(10,2),
  distance_to_resistance_points NUMERIC(10,2),
  distance_to_last_swing_low_points NUMERIC(10,2),
  distance_to_last_swing_high_points NUMERIC(10,2),
  swing_structure_score NUMERIC(10,2),
  momentum_score NUMERIC(10,2),
  volatility_regime VARCHAR(32),
  market_regime VARCHAR(32),
  confirmation_strength_score NUMERIC(10,2),
  entry_quality_score NUMERIC(10,2),
  confluence_score NUMERIC(10,2),
  nearby_news_risk BOOLEAN,
  rule_pass_count INTEGER,
  borderline_flag_count INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

## 11.5 `trade_setup_rejection_reasons`
```sql
CREATE TABLE IF NOT EXISTS trade_setup_rejection_reasons (
  id BIGSERIAL PRIMARY KEY,
  setup_id BIGINT NOT NULL REFERENCES trade_setups(id) ON DELETE CASCADE,
  reason_code VARCHAR(100) NOT NULL,
  reason_group VARCHAR(64) NOT NULL,
  reason_detail TEXT,
  numeric_value NUMERIC(18,8),
  threshold_value NUMERIC(18,8),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_trade_setup_rejection_reasons_setup_id ON trade_setup_rejection_reasons(setup_id);
```

## 11.6 `market_snapshots`
Store the exact market state used at decision time.

```sql
CREATE TABLE IF NOT EXISTS market_snapshots (
  id BIGSERIAL PRIMARY KEY,
  setup_id BIGINT NOT NULL UNIQUE REFERENCES trade_setups(id) ON DELETE CASCADE,
  symbol VARCHAR(32) NOT NULL,
  timeframe VARCHAR(10) NOT NULL,
  snapshot_time TIMESTAMPTZ NOT NULL,
  last_price NUMERIC(18,8),
  bid NUMERIC(18,8),
  ask NUMERIC(18,8),
  spread_points NUMERIC(10,2),
  candles_json JSONB NOT NULL,
  indicators_json JSONB,
  structure_json JSONB,
  symbol_info_json JSONB,
  account_state_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

## 11.7 `trade_orders`
```sql
CREATE TABLE IF NOT EXISTS trade_orders (
  id BIGSERIAL PRIMARY KEY,
  setup_id BIGINT NOT NULL REFERENCES trade_setups(id) ON DELETE CASCADE,
  requested_side VARCHAR(8) NOT NULL,
  requested_volume NUMERIC(18,8) NOT NULL,
  requested_entry NUMERIC(18,8),
  requested_stop_loss NUMERIC(18,8),
  requested_take_profit NUMERIC(18,8),
  deviation_points INTEGER NOT NULL DEFAULT 20,
  magic_number BIGINT,
  request_payload_json JSONB,
  broker_response_json JSONB,
  mt5_order_ticket BIGINT,
  order_status VARCHAR(32) NOT NULL,
  submitted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

## 11.8 `trade_positions`
```sql
CREATE TABLE IF NOT EXISTS trade_positions (
  id BIGSERIAL PRIMARY KEY,
  setup_id BIGINT REFERENCES trade_setups(id) ON DELETE SET NULL,
  mt5_position_ticket BIGINT NOT NULL UNIQUE,
  symbol VARCHAR(32) NOT NULL,
  side VARCHAR(8) NOT NULL,
  volume NUMERIC(18,8) NOT NULL,
  open_price NUMERIC(18,8) NOT NULL,
  stop_loss NUMERIC(18,8),
  take_profit NUMERIC(18,8),
  current_profit NUMERIC(18,2),
  opened_at TIMESTAMPTZ NOT NULL,
  last_synced_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  position_status VARCHAR(32) NOT NULL DEFAULT 'open',
  raw_position_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

## 11.9 `trade_closures`
```sql
CREATE TABLE IF NOT EXISTS trade_closures (
  id BIGSERIAL PRIMARY KEY,
  position_id BIGINT NOT NULL REFERENCES trade_positions(id) ON DELETE CASCADE,
  mt5_deal_ticket BIGINT,
  close_price NUMERIC(18,8) NOT NULL,
  outcome VARCHAR(16) NOT NULL,
  close_reason VARCHAR(32),
  pnl_amount NUMERIC(18,2) NOT NULL,
  pnl_percent NUMERIC(10,4),
  realized_risk_reward NUMERIC(10,4),
  fees_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  closed_at TIMESTAMPTZ NOT NULL,
  raw_closure_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(position_id)
);
```

## 11.10 `trade_outcome_features`
This table is also critical for training.

```sql
CREATE TABLE IF NOT EXISTS trade_outcome_features (
  id BIGSERIAL PRIMARY KEY,
  position_id BIGINT NOT NULL UNIQUE REFERENCES trade_positions(id) ON DELETE CASCADE,
  setup_id BIGINT REFERENCES trade_setups(id) ON DELETE SET NULL,
  outcome_label VARCHAR(32) NOT NULL,
  bars_in_trade INTEGER,
  max_favorable_excursion_points NUMERIC(10,2),
  max_adverse_excursion_points NUMERIC(10,2),
  max_favorable_excursion_rr NUMERIC(10,4),
  max_adverse_excursion_rr NUMERIC(10,4),
  tp_touched BOOLEAN,
  sl_touched BOOLEAN,
  almost_tp_boolean BOOLEAN,
  almost_tp_threshold_points NUMERIC(10,2),
  spread_at_close_points NUMERIC(10,2),
  volatility_at_close NUMERIC(10,4),
  exit_efficiency_score NUMERIC(10,2),
  path_quality_label VARCHAR(32),
  closure_path_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

## 11.11 `account_snapshots`
```sql
CREATE TABLE IF NOT EXISTS account_snapshots (
  id BIGSERIAL PRIMARY KEY,
  account_login BIGINT,
  balance NUMERIC(18,2) NOT NULL,
  equity NUMERIC(18,2) NOT NULL,
  margin NUMERIC(18,2) NOT NULL,
  free_margin NUMERIC(18,2) NOT NULL,
  profit NUMERIC(18,2) NOT NULL,
  drawdown_percent NUMERIC(10,4) NOT NULL DEFAULT 0,
  snapshot_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

## 11.12 `ai_decision_logs`
```sql
CREATE TABLE IF NOT EXISTS ai_decision_logs (
  id BIGSERIAL PRIMARY KEY,
  setup_id BIGINT NOT NULL REFERENCES trade_setups(id) ON DELETE CASCADE,
  model_name VARCHAR(128) NOT NULL,
  prompt_version VARCHAR(64) NOT NULL,
  input_json JSONB,
  output_json JSONB,
  decision_review VARCHAR(16),
  confidence_score NUMERIC(10,2),
  quality VARCHAR(32),
  explanation TEXT,
  token_estimate_input INTEGER,
  token_estimate_output INTEGER,
  latency_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

## 11.13 `learning_runs`
```sql
CREATE TABLE IF NOT EXISTS learning_runs (
  id BIGSERIAL PRIMARY KEY,
  run_type VARCHAR(64) NOT NULL,
  strategy_id BIGINT REFERENCES strategies(id),
  dataset_version VARCHAR(64),
  candidate_version VARCHAR(64),
  baseline_version VARCHAR(64),
  status VARCHAR(32) NOT NULL,
  metrics_json JSONB,
  notes TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
```

## 11.14 `model_registry`
```sql
CREATE TABLE IF NOT EXISTS model_registry (
  id BIGSERIAL PRIMARY KEY,
  strategy_id BIGINT REFERENCES strategies(id),
  model_version VARCHAR(64) NOT NULL UNIQUE,
  model_type VARCHAR(64) NOT NULL,
  training_dataset_version VARCHAR(64),
  feature_schema_version VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL,
  metrics_json JSONB,
  artifact_path TEXT,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  promoted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

## 11.15 `parameter_registry`
```sql
CREATE TABLE IF NOT EXISTS parameter_registry (
  id BIGSERIAL PRIMARY KEY,
  strategy_id BIGINT REFERENCES strategies(id),
  parameter_set_version VARCHAR(64) NOT NULL UNIQUE,
  scope_symbol VARCHAR(32),
  scope_timeframe VARCHAR(10),
  params_json JSONB NOT NULL,
  metrics_json JSONB,
  status VARCHAR(32) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  promoted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

## 11.16 `system_logs`
```sql
CREATE TABLE IF NOT EXISTS system_logs (
  id BIGSERIAL PRIMARY KEY,
  service_name VARCHAR(64) NOT NULL,
  level VARCHAR(16) NOT NULL,
  message TEXT NOT NULL,
  metadata_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

---

## 12) Analytics and Training Views

Required analytics should include:
- summary metrics
- by symbol
- by timeframe
- by session
- by hour of day
- by strategy version
- by parameter set version
- by model version
- rejection reason frequency
- AI agreement vs outcome
- borderline setups performance
- expectancy
- equity curve
- drawdown curve

Also add dataset views or materialized views for:
- `training_dataset_supervised_v1`
- `rejection_dataset_v1`
- `symbol_session_metrics_v1`

---

## 13) Scheduler Jobs

## 13.1 `scanMarkets.job`
Runs every `SCAN_INTERVAL_SECONDS`.

Flow:
1. load active `watched_symbols`
2. fetch symbol info, candles, account info, positions
3. compute indicators/features
4. run strategy rules
5. persist setup
6. persist structured features
7. persist rejection reasons if any
8. persist market snapshot
9. if AI allowed → call AI and store AI log
10. run final execution gate
11. if executable → place order via Python service
12. store order result
13. send Telegram alert

## 13.2 `syncPositions.job`
Runs every `SYNC_POSITIONS_INTERVAL_SECONDS`.

## 13.3 `syncHistory.job`
Runs every `SYNC_HISTORY_INTERVAL_SECONDS`.

Flow:
- fetch deals/history
- update closures
- create/update `trade_outcome_features`

## 13.4 `snapshotAccount.job`
Runs every `ACCOUNT_SNAPSHOT_INTERVAL_SECONDS`.

## 13.5 `sendDailySummary.job`
Runs daily if enabled.

## 13.6 `buildTrainingDataset.job`
Runs daily or weekly.

Flow:
- pull closed trades and rejected setups
- join setup features, outcome features, AI logs, account context
- build reproducible dataset version
- save dataset metadata

## 13.7 `trainCandidateModel.job`
Runs manually or on schedule if enough new data exists.

Flow:
- load latest approved dataset
- train candidate classifier or scoring model
- save artifact to `training-artifacts/models`
- register in `model_registry`

## 13.8 `evaluateCandidateModel.job`
Runs after training.

Flow:
- compare candidate vs active baseline
- compute metrics on holdout periods
- write to `learning_runs`

## 13.9 `optimizeParameters.job`
Runs weekly or manually.

Flow:
- test candidate parameter sets by symbol/timeframe/session
- register candidates in `parameter_registry`

## 13.10 `promoteCandidateModel.job`
Runs manually or guarded schedule.

Flow:
- check promotion thresholds
- activate candidate only if all thresholds pass
- keep previous active version for rollback

---

## 14) Model Strategy Recommendation

For this project, do **not** start with deep learning.

Start with:
- rules-first engine
- adaptive parameter sets
- optional structured-data classifier later

Recommended first learned model types:
- XGBoost
- LightGBM
- CatBoost
- Logistic regression baseline

Recommended first predictions:
- `probability_tp_before_sl`
- `should_execute`
- `trade_quality_score`

Do not start with:
- reinforcement learning
- large deep sequence models
- end-to-end "AI decides everything"

---

## 15) Versioning Rules

Every setup and trade should be traceable to:
- `rules_version`
- `parameter_set_version`
- `model_version`
- `prompt_version`
- `feature_schema_version`

This is mandatory for correct evaluation and rollback.

---

## 16) Environment Variables

### Core Safety
```env
NODE_ENV=development
APP_PORT=3000
PYTHON_MT5_SERVICE_URL=http://127.0.0.1:8000

DEMO_ONLY=true
AUTO_EXECUTION_ENABLED=false
OPENAI_ENABLED=false
LEARNING_ENABLED=false
MODEL_PROMOTION_ENABLED=false
STORE_REJECTED_SETUPS=true
STORE_MARKET_SNAPSHOTS=true
```

### MT5 / Broker / Trading
```env
ALLOWED_SYMBOLS=EURUSD,GBPUSD,USDJPY,XAUUSD
ALLOWED_TIMEFRAMES=M5,M15,H1
SCAN_INTERVAL_SECONDS=60
SYNC_POSITIONS_INTERVAL_SECONDS=15
SYNC_HISTORY_INTERVAL_SECONDS=60
ACCOUNT_SNAPSHOT_INTERVAL_SECONDS=60

MAX_OPEN_TRADES_TOTAL=3
MAX_OPEN_TRADES_PER_SYMBOL=1
MAX_TRADES_PER_DAY=5
MAX_RISK_PER_TRADE_PERCENT=1.0
MAX_DAILY_LOSS_PERCENT=3.0
MAX_ACCOUNT_DRAWDOWN_PERCENT=8.0
MAX_CONSECUTIVE_LOSSES_PER_DAY=3
MIN_FREE_MARGIN_PERCENT=60
MAX_CORRELATED_EXPOSURE_PERCENT=2.0
MIN_RISK_REWARD_RATIO=1.5
TARGET_RISK_REWARD_RATIO=2.0
MAX_SPREAD_POINTS=25
MIN_ATR_POINTS=10
MAX_ATR_POINTS=250
MAX_ENTRY_DISTANCE_POINTS=30
MIN_STOP_LOSS_POINTS=50
MAX_STOP_LOSS_POINTS=500
PULLBACK_ZONE_BUFFER_POINTS=15
ATR_MULTIPLIER_FOR_SL_BUFFER=0.25
SETUP_EXPIRY_CANDLES=3
```

### AI
```env
OPENAI_MODEL=gpt-5-mini
AI_ONLY_ON_BORDERLINE_SETUPS=true
AI_FAIL_OPEN=false
AI_MIN_CONFIDENCE_TO_EXECUTE=70
AI_MAX_CALLS_PER_HOUR=30
AI_MAX_CALLS_PER_DAY=200
AI_DEDUP_WINDOW_MINUTES=30
PROMPT_VERSION=tp_v2
```

### Learning
```env
TRAINING_MIN_CLOSED_TRADES=200
TRAINING_MIN_NEW_TRADES_SINCE_LAST_RUN=50
TRAINING_DATASET_VERSION=auto
FEATURE_SCHEMA_VERSION=v1
ACTIVE_RULES_VERSION=tp_rules_v2
ACTIVE_PARAMETER_SET_VERSION=tp_params_v1
ACTIVE_MODEL_VERSION=none
PROMOTION_MIN_EXPECTANCY_LIFT_PERCENT=5
PROMOTION_MIN_PROFIT_FACTOR_LIFT=0.10
PROMOTION_MAX_DRAWDOWN_WORSENING_PERCENT=0.50
PROMOTION_MIN_SAMPLE_SIZE=100
```

---

## 17) Local Runtime Expectation

This project is allowed to run locally on a laptop.

When laptop/services are running, the system can:
- scan markets
- place demo trades
- record data
- sync history
- build future training data

When laptop is off, sleeping, disconnected, or MT5 is closed:
- scanning stops
- trading stops
- syncing stops
- learning jobs stop

For always-on behavior later, migrate to VPS or dedicated machine.

---

## 18) What “Keep Learning” Means in This Project

In this project, “keep learning” means:

- keep collecting richer data
- keep labeling outcomes
- keep comparing what worked vs failed
- keep proposing better thresholds or models
- keep promoting only validated improvements

It does **not** mean:
- immediate live self-rewriting logic after each trade
- AI changing execution rules without testing
- unreviewed model updates in live execution

---

## 19) Build Priorities for Codex

Build in this order:

1. Python MT5 service
2. Node backend core
3. PostgreSQL migrations
4. rule engine + risk engine
5. trade lifecycle sync
6. Telegram alerts
7. AI secondary review
8. structured feature storage
9. market snapshot storage
10. outcome labeling
11. analytics endpoints
12. dataset builder jobs
13. model/parameter registry
14. evaluation/promotion jobs
15. dashboard later

---

## 20) Final Implementation Standard

The finished system must satisfy all of the following:

- local-first
- demo-only enforced
- rules-first enforced
- AI-secondary enforced
- fully auditable
- training-ready from day one
- versioned
- rollback-friendly
- safe by default
- extensible toward learned models later

That is the required production direction.

