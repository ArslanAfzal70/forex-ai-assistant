# Forex AI Trading Assistant — Production Spec (Local-Only, Demo-Only)

## 1) Purpose

Build a **local-first, demo-only forex trading assistant** that:

- connects to **MetaTrader 5 (MT5)** running on Windows
- scans selected symbols/timeframes on schedule
- applies a **rules-first** strategy engine
- calls **OpenAI only after rules pass** for final scoring/explanation
- can auto-execute trades on a **demo account only**
- records the full trade lifecycle automatically
- calculates analytics such as win rate, profit factor, expectancy, and performance by symbol/timeframe
- stays cost-controlled through strict AI gates and environment switches

This system is **not** a prediction machine. It is:

- a **strategy execution engine**
- an **analytics engine**
- a **decision audit trail**
- a **safe demo automation sandbox**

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
   - Node backend handles rules, risk, AI, DB, Telegram, jobs.

7. **UTC everywhere**
   - All DB timestamps stored in UTC.

8. **Fail safe**
   - Safe defaults:
     - `OPENAI_ENABLED=false`
     - `AUTO_EXECUTION_ENABLED=false`
     - `DEMO_ONLY=true`

---

## 3) System Architecture

```text
MT5 Terminal (Windows, Demo Account)
        ↓
Python FastAPI MT5 Service
        ↓
Node.js Express Backend
        ↓
PostgreSQL
        ↓
Telegram Alerts
        ↓
Optional Local Dashboard (later)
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

#### C. PostgreSQL
Responsible for:
- strategy config
- watched symbols
- setups
- orders
- positions
- closures
- account snapshots
- AI logs
- system logs
- analytics views

---

## 4) Monorepo Structure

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
      jobs/
        scanMarkets.job.js
        syncPositions.job.js
        syncHistory.job.js
        snapshotAccount.job.js
        sendDailySummary.job.js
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

  dashboard/
    README.md
```

---

## 5) Phase 1 Scope

### Included
- local-only
- demo-only
- MT5 Python integration
- Postgres DB
- rules-first scan engine
- AI scoring/explanation
- Telegram alerts
- automatic demo execution
- automatic trade sync
- analytics APIs
- one initial strategy: `trend_pullback_v1`

### Excluded
- real-money trading
- cloud/VPS
- multi-user auth
- mobile app
- advanced ML training
- TradingView dependency
- broker abstraction beyond MT5

---

## 6) Exact Rule Engine Design

A setup goes through these stages:

1. **Load symbol config**
2. **Fetch market/account/position state**
3. **Compute strategy features**
4. **Apply hard reject rules**
5. **If pass → create candidate setup**
6. **If AI enabled and allowed → AI scoring**
7. **Apply final execution gate**
8. **If pass and automation enabled → execute demo order**
9. **Persist everything**
10. **Alert via Telegram**

### 6.1 Hard Reject Rules (Must All Pass)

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

### 6.2 Borderline Rules (AI May Review)
These do not auto-reject, but mark setup as `borderline=true`:
- RR slightly above minimum but below ideal
- trend strength weak but still valid
- spread near upper threshold
- confirmation candle present but weak body
- nearby resistance/support reduces TP room
- volatility near upper boundary

When `AI_ONLY_ON_BORDERLINE_SETUPS=true`, AI is called only for setups marked borderline.

### 6.3 Final Execution Gate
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

## 7) Exact Strategy Spec — `trend_pullback_v1`

This is the first and only required strategy for MVP.

### 7.1 Inputs
- symbol
- timeframe (M5, M15, H1)
- candles count: minimum 250
- EMA 20
- EMA 50
- ATR 14
- optional RSI 14 for diagnostics only

### 7.2 Trend Definition
Compute on the selected timeframe:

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

### 7.3 Swing Detection
Use a simple fractal-style approach:
- a swing high is a candle whose high is greater than highs of 2 candles left and 2 candles right
- a swing low is a candle whose low is lower than lows of 2 candles left and 2 candles right

Need at least two recent valid swing highs and two recent valid swing lows.

### 7.4 Pullback Zone Definition
#### Bullish
Valid pullback if latest completed candle low or close touches one of:
- EMA20 ± `PULLBACK_ZONE_BUFFER_POINTS`
- most recent bullish demand structure zone, defined as last swing low area ± buffer

#### Bearish
Valid pullback if latest completed candle high or close touches one of:
- EMA20 ± `PULLBACK_ZONE_BUFFER_POINTS`
- most recent bearish supply structure zone, defined as last swing high area ± buffer

If price has not reached pullback zone, reject.

### 7.5 Confirmation Candle
Confirmation is evaluated on the latest completed candle.

#### Bullish confirmation valid if one of:
- bullish engulfing candle
- rejection wick from pullback zone with bullish close
- strong bullish body candle closing above prior candle high

#### Bearish confirmation valid if one of:
- bearish engulfing candle
- rejection wick from pullback zone with bearish close
- strong bearish body candle closing below prior candle low

If no confirmation, reject.

### 7.6 Entry Price
Use market order at scan time based on current bid/ask:
- Buy entry = current ask
- Sell entry = current bid

The setup should be generated only after the confirmation candle has closed.

### 7.7 Stop Loss Formula
#### Bullish
- base SL = min(low of confirmation candle, latest swing low)
- final SL = base SL - (`ATR_MULTIPLIER_FOR_SL_BUFFER` * ATR)

#### Bearish
- base SL = max(high of confirmation candle, latest swing high)
- final SL = base SL + (`ATR_MULTIPLIER_FOR_SL_BUFFER` * ATR)

Convert SL to valid symbol precision.

### 7.8 Take Profit Formula
Primary:
- TP = entry + (RR target × risk points) for buy
- TP = entry - (RR target × risk points) for sell

Where:
- RR target = max(`MIN_RISK_REWARD_RATIO`, `TARGET_RISK_REWARD_RATIO`)

Optional secondary cap:
- if major opposing structure is closer than full RR target, mark setup borderline, not auto-reject

### 7.9 Setup Expiry
A validated setup expires if:
- more than `SETUP_EXPIRY_CANDLES` completed candles pass without execution
- or price moves away from ideal zone by more than `MAX_ENTRY_DISTANCE_POINTS`

### 7.10 Risk Sizing Formula
Use fixed fractional risk.

Inputs:
- account balance or equity (use env choice)
- max risk percent per trade
- stop loss points
- symbol tick value / contract info from MT5

Formula:
1. `risk_amount = account_base * (MAX_RISK_PER_TRADE_PERCENT / 100)`
2. `raw_lot = risk_amount / monetary_loss_per_lot_at_stop`
3. normalize `raw_lot` to symbol `volume_step`
4. clamp between `volume_min` and `volume_max`

If normalized lot becomes 0 or invalid, reject.

---

## 8) AI Usage Specification

### 8.1 When AI Is Allowed
AI may be called only if:
- `OPENAI_ENABLED=true`
- hard rules passed
- `AI_MAX_CALLS_PER_HOUR` not exceeded
- `AI_MAX_CALLS_PER_DAY` not exceeded
- setup status is `validated` or `borderline`
- setup is not a duplicate of a recently reviewed setup within `AI_DEDUP_WINDOW_MINUTES`

### 8.2 When AI Is Skipped
AI is skipped if:
- setup rejected by rules
- AI disabled
- rate limit reached
- setup not in valid/borderline state
- symbol/timeframe not in AI-allowed list
- same setup fingerprint already reviewed recently

### 8.3 AI Input Contract
AI input must be compact and structured. Send only:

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

### 8.4 AI Output Contract
AI must return structured JSON only:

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

### 8.5 AI Constraints
AI must never:
- place trades directly
- decide lot size without backend risk engine
- override hard rules
- bypass demo-only restriction
- bypass exposure limits
- convert a rejected setup into executable
- access raw huge candle arrays unless explicitly enabled

### 8.6 AI Decision Use
- `should_execute=true` only matters if all hard rules already passed
- `confidence_score` is compared against `AI_MIN_CONFIDENCE_TO_EXECUTE`
- if AI says `should_execute=false`, mark setup `ai_rejected`
- if AI fails, behavior depends on:
  - `AI_FAIL_OPEN=false` → reject execution but still store setup
  - `AI_FAIL_OPEN=true` → allow rules-only execution if explicitly configured

---

## 9) PostgreSQL Schema (Exact SQL)

## 9.1 `strategies`
```sql
CREATE TABLE IF NOT EXISTS strategies (
  id BIGSERIAL PRIMARY KEY,
  code VARCHAR(100) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

## 9.2 `watched_symbols`
```sql
CREATE TABLE IF NOT EXISTS watched_symbols (
  id BIGSERIAL PRIMARY KEY,
  symbol VARCHAR(32) NOT NULL,
  timeframe VARCHAR(10) NOT NULL,
  strategy_id BIGINT NOT NULL REFERENCES strategies(id),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  max_open_trades INTEGER NOT NULL DEFAULT 1,
  priority INTEGER NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(symbol, timeframe, strategy_id)
);
```

## 9.3 `trade_setups`
```sql
CREATE TABLE IF NOT EXISTS trade_setups (
  id BIGSERIAL PRIMARY KEY,
  strategy_id BIGINT NOT NULL REFERENCES strategies(id),
  symbol VARCHAR(32) NOT NULL,
  timeframe VARCHAR(10) NOT NULL,
  setup_fingerprint VARCHAR(255) NOT NULL,
  market_direction VARCHAR(16) NOT NULL,
  status VARCHAR(32) NOT NULL,
  borderline BOOLEAN NOT NULL DEFAULT FALSE,
  decision_source VARCHAR(32) NOT NULL DEFAULT 'rules',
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

## 9.4 `trade_orders`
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
CREATE INDEX IF NOT EXISTS idx_trade_orders_setup_id ON trade_orders(setup_id);
CREATE INDEX IF NOT EXISTS idx_trade_orders_status ON trade_orders(order_status);
```

## 9.5 `trade_positions`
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
CREATE INDEX IF NOT EXISTS idx_trade_positions_symbol_status ON trade_positions(symbol, position_status);
```

## 9.6 `trade_closures`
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
CREATE INDEX IF NOT EXISTS idx_trade_closures_outcome ON trade_closures(outcome);
CREATE INDEX IF NOT EXISTS idx_trade_closures_closed_at ON trade_closures(closed_at DESC);
```

## 9.7 `account_snapshots`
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
CREATE INDEX IF NOT EXISTS idx_account_snapshots_snapshot_time ON account_snapshots(snapshot_time DESC);
```

## 9.8 `ai_decision_logs`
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
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ai_decision_logs_setup_id ON ai_decision_logs(setup_id);
```

## 9.9 `system_logs`
```sql
CREATE TABLE IF NOT EXISTS system_logs (
  id BIGSERIAL PRIMARY KEY,
  service_name VARCHAR(64) NOT NULL,
  level VARCHAR(16) NOT NULL,
  message TEXT NOT NULL,
  metadata_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_system_logs_service_name ON system_logs(service_name);
CREATE INDEX IF NOT EXISTS idx_system_logs_created_at ON system_logs(created_at DESC);
```

---

## 10) Analytics Views (Exact SQL)

### 10.1 Summary View
```sql
CREATE OR REPLACE VIEW analytics_trade_summary AS
SELECT
  COUNT(tc.id) AS total_closed_trades,
  COUNT(*) FILTER (WHERE tc.outcome = 'win') AS total_wins,
  COUNT(*) FILTER (WHERE tc.outcome = 'loss') AS total_losses,
  COUNT(*) FILTER (WHERE tc.outcome = 'breakeven') AS total_breakevens,
  ROUND(
    (COUNT(*) FILTER (WHERE tc.outcome = 'win')::NUMERIC / NULLIF(COUNT(tc.id), 0)) * 100, 2
  ) AS win_rate_percent,
  ROUND(
    (COUNT(*) FILTER (WHERE tc.outcome = 'loss')::NUMERIC / NULLIF(COUNT(tc.id), 0)) * 100, 2
  ) AS loss_rate_percent,
  ROUND(
    COALESCE(SUM(CASE WHEN tc.pnl_amount > 0 THEN tc.pnl_amount ELSE 0 END), 0) /
    NULLIF(ABS(SUM(CASE WHEN tc.pnl_amount < 0 THEN tc.pnl_amount ELSE 0 END)), 0), 4
  ) AS profit_factor,
  ROUND(AVG(CASE WHEN tc.pnl_amount > 0 THEN tc.pnl_amount END), 2) AS avg_win_amount,
  ROUND(AVG(CASE WHEN tc.pnl_amount < 0 THEN ABS(tc.pnl_amount) END), 2) AS avg_loss_amount,
  ROUND(AVG(tc.realized_risk_reward), 4) AS avg_realized_rr
FROM trade_closures tc;
```

### 10.2 By Symbol View
```sql
CREATE OR REPLACE VIEW analytics_by_symbol AS
SELECT
  tp.symbol,
  COUNT(tc.id) AS total_closed_trades,
  COUNT(*) FILTER (WHERE tc.outcome = 'win') AS wins,
  COUNT(*) FILTER (WHERE tc.outcome = 'loss') AS losses,
  ROUND(
    (COUNT(*) FILTER (WHERE tc.outcome = 'win')::NUMERIC / NULLIF(COUNT(tc.id), 0)) * 100, 2
  ) AS win_rate_percent,
  ROUND(SUM(tc.pnl_amount), 2) AS total_pnl
FROM trade_positions tp
JOIN trade_closures tc ON tc.position_id = tp.id
GROUP BY tp.symbol
ORDER BY total_pnl DESC;
```

### 10.3 By Timeframe View
```sql
CREATE OR REPLACE VIEW analytics_by_timeframe AS
SELECT
  ts.timeframe,
  COUNT(tc.id) AS total_closed_trades,
  COUNT(*) FILTER (WHERE tc.outcome = 'win') AS wins,
  COUNT(*) FILTER (WHERE tc.outcome = 'loss') AS losses,
  ROUND(
    (COUNT(*) FILTER (WHERE tc.outcome = 'win')::NUMERIC / NULLIF(COUNT(tc.id), 0)) * 100, 2
  ) AS win_rate_percent,
  ROUND(SUM(tc.pnl_amount), 2) AS total_pnl
FROM trade_setups ts
JOIN trade_positions tp ON tp.setup_id = ts.id
JOIN trade_closures tc ON tc.position_id = tp.id
GROUP BY ts.timeframe
ORDER BY total_pnl DESC;
```

### 10.4 Expectancy Formula (Node-side or SQL Query)
Use:
```text
expectancy = (win_rate_decimal * avg_win_amount) - (loss_rate_decimal * avg_loss_amount)
```

---

## 11) MT5 Python Service Contract

### Required Endpoints

#### `GET /health`
Returns service status and MT5 connection state.

Response:
```json
{
  "status": "ok",
  "mt5_initialized": true
}
```

#### `GET /account`
Returns normalized account info:
```json
{
  "login": 123456,
  "server": "Broker-Demo",
  "trade_mode": "demo",
  "balance": 10000.0,
  "equity": 10020.5,
  "margin": 125.0,
  "free_margin": 9895.5,
  "profit": 20.5,
  "currency": "USD"
}
```

#### `GET /symbols/{symbol}`
Returns symbol info:
- digits
- point
- trade_mode
- volume_min
- volume_max
- volume_step
- trade_stops_level
- spread
- tick value / contract details as available

#### `GET /market/candles?symbol=EURUSD&timeframe=M15&count=300`
Response:
```json
{
  "symbol": "EURUSD",
  "timeframe": "M15",
  "candles": [
    {
      "time": "2026-03-21T08:00:00Z",
      "open": 1.0821,
      "high": 1.0830,
      "low": 1.0818,
      "close": 1.0827,
      "tick_volume": 1234
    }
  ]
}
```

#### `GET /positions`
Returns normalized open positions.

#### `GET /history/orders?from=...&to=...`
Returns historical order records.

#### `GET /history/deals?from=...&to=...`
Returns historical deal/closure records.

#### `POST /orders/market`
Request:
```json
{
  "symbol": "EURUSD",
  "side": "buy",
  "volume": 0.05,
  "stop_loss": 1.0828,
  "take_profit": 1.0870,
  "deviation_points": 20,
  "magic_number": 900001,
  "comment": "trend_pullback_v1 setup 123"
}
```

Response:
```json
{
  "success": true,
  "mt5_order_ticket": 123456789,
  "mt5_position_ticket": 123456790,
  "retcode": 10009,
  "message": "Request executed",
  "raw": {}
}
```

#### `POST /orders/close`
Request:
```json
{
  "position_ticket": 123456790,
  "deviation_points": 20
}
```

### Python Service Implementation Rules
- normalize all floats to symbol digits where applicable
- map MT5 timeframe strings to MT5 constants
- do not contain business rules
- do not write to Postgres
- return stable error JSON format:
```json
{
  "success": false,
  "error_code": "MT5_INIT_FAILED",
  "message": "Unable to initialize MT5 terminal"
}
```

---

## 12) Node Backend Contract

### Required Endpoints

#### `GET /api/health`
- backend health
- DB health
- Python service reachability

#### `POST /api/signals/scan`
Manually trigger scan cycle.

#### `POST /api/trades/execute`
Execute a specific validated setup manually.

#### `GET /api/trades/open`
Return open positions from DB.

#### `GET /api/trades/closed`
Return closures from DB.

#### `GET /api/analytics/summary`
Return summary analytics.

#### `GET /api/analytics/by-symbol`
Return symbol-wise metrics.

#### `GET /api/analytics/by-timeframe`
Return timeframe-wise metrics.

#### `GET /api/analytics/equity-curve`
Return account snapshot history.

#### `GET /api/account/snapshots`
Return recent account snapshots.

#### `POST /api/automation/toggle`
Enable/disable auto execution.

### Node Rules
- all DB writes here
- all final trade gates here
- all AI calls here
- scheduler jobs here
- block live accounts when `DEMO_ONLY=true`

---

## 13) Scheduler Jobs

### 13.1 `scanMarkets.job`
Runs every `SCAN_INTERVAL_SECONDS`.

Flow:
1. load active `watched_symbols`
2. for each symbol/timeframe:
   - fetch symbol info
   - fetch latest candles
   - fetch account info
   - fetch open positions
   - compute indicators/features
   - run strategy rules
   - if rejected → optionally store rejected setup if `STORE_REJECTED_SETUPS=true`
   - if validated/borderline → store setup
   - if AI allowed → call AI and store AI log
   - run final execution gate
   - if executable → place order via Python service
   - store order result
   - alert Telegram

### 13.2 `syncPositions.job`
Runs every `SYNC_POSITIONS_INTERVAL_SECONDS`.

Flow:
- fetch current open positions from MT5
- upsert `trade_positions`
- close DB positions that no longer exist only after history confirms closure

### 13.3 `syncHistory.job`
Runs every `SYNC_HISTORY_INTERVAL_SECONDS`.

Flow:
- fetch order history range
- fetch deal history range
- map deals to `trade_positions`
- create/update `trade_closures`
- update `trade_positions.position_status='closed'`

### 13.4 `snapshotAccount.job`
Runs every `ACCOUNT_SNAPSHOT_INTERVAL_SECONDS`.

Flow:
- fetch account info
- calculate drawdown
- insert `account_snapshots`

### 13.5 `sendDailySummary.job`
Runs once daily if enabled.

Flow:
- compute analytics summary
- send Telegram summary
- optional AI summary if enabled and within daily budget

---

## 14) Environment Variables (Complete)

## 14.1 Root `.env.example`
```env
APP_NAME=forex-ai-assistant
APP_ENV=local
APP_TIMEZONE=UTC
LOG_LEVEL=info
```

## 14.2 Python Service `.env.example`
```env
PYTHON_SERVICE_HOST=127.0.0.1
PYTHON_SERVICE_PORT=8001
PYTHON_LOG_LEVEL=info

MT5_LOGIN=
MT5_PASSWORD=
MT5_SERVER=
MT5_PATH=C:\Program Files\MetaTrader 5\terminal64.exe
MT5_TIMEOUT_MS=60000
MT5_ENABLE_AUTO_RECONNECT=true
MT5_SHUTDOWN_ON_EXIT=true

MT5_ALLOWED_SYMBOLS=EURUSD,GBPUSD,USDJPY,XAUUSD
MT5_ALLOWED_TIMEFRAMES=M5,M15,H1
```

## 14.3 Node Backend `.env.example`
```env
PORT=8000
NODE_ENV=development
APP_TIMEZONE=UTC
LOG_LEVEL=info

DATABASE_URL=postgresql://postgres:postgres@localhost:5432/forex_ai
PYTHON_MT5_SERVICE_URL=http://127.0.0.1:8001

TELEGRAM_ENABLED=true
TELEGRAM_BOT_TOKEN=
TELEGRAM_CHAT_ID=

OPENAI_ENABLED=false
OPENAI_API_KEY=
OPENAI_MODEL=
OPENAI_TIMEOUT_MS=30000
AI_FAIL_OPEN=false
AI_ONLY_ON_VALID_SETUPS=true
AI_ONLY_ON_BORDERLINE_SETUPS=false
AI_MAX_CALLS_PER_HOUR=10
AI_MAX_CALLS_PER_DAY=50
AI_MIN_CONFIDENCE_TO_EXECUTE=70
AI_DEDUP_WINDOW_MINUTES=30
AI_STORE_RAW_INPUT=true
AI_STORE_RAW_OUTPUT=true

AUTO_EXECUTION_ENABLED=false
DEMO_ONLY=true
ALLOW_MANUAL_EXECUTION_API=true
ALLOW_AUTO_CLOSE=false
HEDGING_ENABLED=false

SCAN_ENABLED=true
SCAN_INTERVAL_SECONDS=60
SYNC_POSITIONS_ENABLED=true
SYNC_POSITIONS_INTERVAL_SECONDS=30
SYNC_HISTORY_ENABLED=true
SYNC_HISTORY_INTERVAL_SECONDS=120
ACCOUNT_SNAPSHOT_ENABLED=true
ACCOUNT_SNAPSHOT_INTERVAL_SECONDS=300
DAILY_SUMMARY_ENABLED=true
DAILY_SUMMARY_HOUR_UTC=18

RULE_ENGINE_ENABLED=true
RISK_ENGINE_ENABLED=true
ANALYTICS_ENABLED=true
STORE_REJECTED_SETUPS=true

ALLOWED_SYMBOLS=EURUSD,GBPUSD,USDJPY,XAUUSD
ALLOWED_TIMEFRAMES=M5,M15,H1
DEFAULT_STRATEGY_CODE=trend_pullback_v1

MAX_OPEN_TRADES_TOTAL=3
MAX_OPEN_TRADES_PER_SYMBOL=1
MAX_TRADES_PER_DAY=10
MAX_CONSECUTIVE_LOSSES_PER_DAY=3
MAX_DAILY_LOSS_PERCENT=3
MAX_ACCOUNT_DRAWDOWN_PERCENT=10
MAX_RISK_PER_TRADE_PERCENT=1
MAX_CORRELATED_EXPOSURE_PERCENT=2

MIN_RISK_REWARD_RATIO=2.0
TARGET_RISK_REWARD_RATIO=2.0
MAX_SPREAD_POINTS=30
MIN_ATR_POINTS=10
MAX_ATR_POINTS=250
MIN_FREE_MARGIN_PERCENT=30
MIN_STOP_LOSS_POINTS=30
MAX_STOP_LOSS_POINTS=500
MAX_ENTRY_DISTANCE_POINTS=50
PULLBACK_ZONE_BUFFER_POINTS=20
SETUP_EXPIRY_CANDLES=5
ATR_MULTIPLIER_FOR_SL_BUFFER=0.25

ALLOWED_SESSIONS=london,newyork
BLOCKED_HOURS_UTC=21,22,23,0,1

ORDER_DEVIATION_POINTS=20
ORDER_MAGIC_NUMBER=900001

DB_WRITE_SETUPS=true
DB_WRITE_ORDERS=true
DB_WRITE_POSITIONS=true
DB_WRITE_CLOSURES=true
DB_WRITE_ACCOUNT_SNAPSHOTS=true
DB_WRITE_AI_LOGS=true
DB_WRITE_SYSTEM_LOGS=true

ENABLE_HEALTHCHECK_ROUTES=true
ENABLE_SWAGGER=false
```

### Safe Defaults
These must be both in env examples and code defaults:
- `OPENAI_ENABLED=false`
- `AUTO_EXECUTION_ENABLED=false`
- `DEMO_ONLY=true`

---

## 15) Seed Data

`seed.sql` must create:

### Strategy
```sql
INSERT INTO strategies (code, name, description, is_active)
VALUES (
  'trend_pullback_v1',
  'Trend Pullback V1',
  'EMA20/EMA50 trend with pullback and confirmation candle strategy',
  TRUE
)
ON CONFLICT (code) DO NOTHING;
```

### Watched Symbols
Seed these symbol/timeframe pairs:
- EURUSD M15
- GBPUSD M15
- USDJPY M15
- XAUUSD M15

Use active strategy id for `trend_pullback_v1`.

---

## 16) Telegram Alerts

Send alerts for:
- setup detected
- setup rejected by AI (optional)
- trade executed
- trade execution failed
- trade closed
- daily summary
- risk warning (daily loss threshold near hit)

### Example — Trade Executed
```text
DEMO BUY EXECUTED
Strategy: trend_pullback_v1
Symbol: EURUSD
TF: M15
Entry: 1.08420
SL: 1.08280
TP: 1.08700
RR: 2.00
Confidence: 78
Setup ID: 123
Reason: Bullish trend, pullback into EMA20/demand, bullish confirmation candle
```

### Example — Trade Closed
```text
TRADE CLOSED
Symbol: EURUSD
Outcome: WIN
PnL: +24.50
Realized RR: 2.03
Closed At: 2026-03-21T10:15:00Z
```

---

## 17) Error Handling Rules

### If Python MT5 service is down
- do not scan
- log error
- expose unhealthy `/api/health`
- send Telegram operational alert if configured

### If MT5 initialize fails
- return structured error from Python
- Node logs and skips execution

### If DB is down
- no trade execution should occur
- fail safe and alert

### If Telegram fails
- do not block trading flow
- log error

### If AI fails
- if `AI_FAIL_OPEN=false`, reject execution and store setup
- if `AI_FAIL_OPEN=true`, continue rules-only only if explicitly configured

### If order_send fails
- save broker response
- mark order status failed
- send Telegram failure alert

### If sync job misses closure
- next sync must reconcile via history range
- never assume missing open position means closed until confirmed by history

---

## 18) Local Run Instructions

### Prerequisites
Install locally:
- MetaTrader 5
- Python 3.11+
- Node.js 20+
- PostgreSQL 15+

### Database
Create DB:
```sql
CREATE DATABASE forex_ai;
```

### MT5
- install MT5 on Windows
- log in to a demo account
- verify terminal path for `.env`

### Python service
```bash
cd mt5-python-service
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

### Node backend
```bash
cd backend
npm install
copy .env.example .env
npm run dev
```

### DB schema
Run:
- `database/schema.sql`
- `database/views.sql`
- `database/seed.sql`

### Recommended activation plan
#### Stage 1
- `OPENAI_ENABLED=false`
- `AUTO_EXECUTION_ENABLED=false`
- verify health, account, candles, DB, analytics

#### Stage 2
- enable Telegram
- verify setup storage and alerts

#### Stage 3
- enable OpenAI with low limits
- verify AI logs and compact prompts

#### Stage 4
- enable demo auto execution
- verify order placement and closure sync

---

## 19) Build Order for Codex

Codex should build in this exact order:

1. create monorepo structure
2. create Python FastAPI MT5 service
3. create Node Express backend
4. create exact Postgres schema and views
5. create migrations/seeds or SQL files
6. create scheduler jobs
7. create Telegram integration
8. create AI integration behind env switches
9. create strategy rules module `trend_pullback_v1`
10. create analytics queries and endpoints
11. create local run scripts
12. ensure project is runnable locally

---

## 20) Codex Prompt

Use this exact prompt with Codex:

```text
Read this README.md as the source of truth and generate the complete local-ready monorepo exactly as specified.

Build:
- Python FastAPI service for MT5 terminal integration
- Node.js Express backend for orchestration
- PostgreSQL schema, views, and seed data
- scheduler jobs
- Telegram alerts
- AI integration as final intelligence layer only
- rules-first strategy engine
- exact strategy trend_pullback_v1
- demo-only enforcement
- safe env defaults
- robust validation and logging

Important architecture rules:
- Python service only communicates with MT5 and returns normalized JSON
- Node backend owns business logic, AI calls, risk engine, and all DB writes
- AI is called only after hard rules pass
- AI can never override hard rules
- auto execution must remain disabled by default
- demo-only restriction must be enforced in backend before every execution
- all timestamps stored in UTC
- project must be ready to run locally on Windows with MT5 and PostgreSQL

Deliver:
- complete folder structure
- production-style code
- env examples
- SQL files
- run instructions
- seed data
- health checks
- endpoints exactly as defined in README
```

---

## 21) Final Deliverables Required from Codex

Codex output must include:
1. complete monorepo
2. Python FastAPI MT5 service
3. Node Express backend
4. Postgres schema SQL
5. analytics views SQL
6. seed SQL
7. scheduler jobs
8. trend_pullback_v1 implementation
9. risk engine
10. AI module with structured JSON handling
11. Telegram module
12. healthcheck endpoints
13. run scripts
14. README setup instructions

---

## 22) Final Goal

Build a **safe, local, demo-only, rules-first forex trading assistant** that:

- checks all hard rules before any AI call
- uses AI only for compact final intelligence scoring
- auto-records every setup, order, position, and closure
- calculates win/loss metrics automatically
- stays cost-controlled
- is easy to improve later without rewriting the architecture
