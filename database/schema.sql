DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'setup_status_enum') THEN
    CREATE TYPE setup_status_enum AS ENUM (
      'rejected',
      'borderline',
      'validated',
      'ai_rejected',
      'order_pending',
      'execution_rejected',
      'executed',
      'order_failed',
      'expired'
    );
  END IF;
END$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'order_status_enum') THEN
    CREATE TYPE order_status_enum AS ENUM (
      'pending',
      'submitted',
      'failed',
      'filled',
      'cancelled',
      'reconciled'
    );
  END IF;
END$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'position_status_enum') THEN
    CREATE TYPE position_status_enum AS ENUM (
      'open',
      'closed',
      'closed_pending_history'
    );
  END IF;
END$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'trade_outcome_enum') THEN
    CREATE TYPE trade_outcome_enum AS ENUM (
      'win',
      'loss',
      'breakeven'
    );
  END IF;
END$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'learning_run_status_enum') THEN
    CREATE TYPE learning_run_status_enum AS ENUM (
      'pending',
      'running',
      'completed',
      'failed',
      'skipped',
      'promoted'
    );
  END IF;
END$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'registry_status_enum') THEN
    CREATE TYPE registry_status_enum AS ENUM (
      'candidate',
      'active',
      'archived',
      'failed',
      'rejected',
      'evaluated'
    );
  END IF;
END$$;

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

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

CREATE TABLE IF NOT EXISTS trade_setups (
  id BIGSERIAL PRIMARY KEY,
  strategy_id BIGINT NOT NULL REFERENCES strategies(id),
  symbol VARCHAR(32) NOT NULL,
  timeframe VARCHAR(10) NOT NULL,
  setup_fingerprint VARCHAR(255) NOT NULL,
  market_direction VARCHAR(16) NOT NULL,
  status setup_status_enum NOT NULL,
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
CREATE INDEX IF NOT EXISTS idx_trade_setups_versions ON trade_setups(rules_version, parameter_set_version, model_version);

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
CREATE INDEX IF NOT EXISTS idx_trade_setup_features_session ON trade_setup_features(session_name, hour_of_day);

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
CREATE INDEX IF NOT EXISTS idx_trade_setup_rejection_reasons_reason_code ON trade_setup_rejection_reasons(reason_code);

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
CREATE INDEX IF NOT EXISTS idx_market_snapshots_symbol_timeframe ON market_snapshots(symbol, timeframe, snapshot_time DESC);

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
  history_order_json JSONB,
  mt5_order_ticket BIGINT,
  order_status order_status_enum NOT NULL,
  history_state VARCHAR(32),
  submitted_at TIMESTAMPTZ,
  history_done_at TIMESTAMPTZ,
  execution_error_code VARCHAR(128),
  execution_error_message TEXT,
  last_reconciled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_trade_orders_setup_id ON trade_orders(setup_id);
CREATE INDEX IF NOT EXISTS idx_trade_orders_status ON trade_orders(order_status);
CREATE INDEX IF NOT EXISTS idx_trade_orders_mt5_order_ticket ON trade_orders(mt5_order_ticket);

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
  position_status position_status_enum NOT NULL DEFAULT 'open',
  raw_position_json JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_trade_positions_symbol_status ON trade_positions(symbol, position_status);
CREATE INDEX IF NOT EXISTS idx_trade_positions_setup_id ON trade_positions(setup_id);

CREATE TABLE IF NOT EXISTS trade_closures (
  id BIGSERIAL PRIMARY KEY,
  position_id BIGINT NOT NULL REFERENCES trade_positions(id) ON DELETE CASCADE,
  mt5_deal_ticket BIGINT,
  close_price NUMERIC(18,8) NOT NULL,
  outcome trade_outcome_enum NOT NULL,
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
CREATE INDEX IF NOT EXISTS idx_trade_closures_mt5_deal_ticket ON trade_closures(mt5_deal_ticket);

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
CREATE INDEX IF NOT EXISTS idx_trade_outcome_features_setup_id ON trade_outcome_features(setup_id);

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
CREATE INDEX IF NOT EXISTS idx_ai_decision_logs_setup_id ON ai_decision_logs(setup_id);
CREATE INDEX IF NOT EXISTS idx_ai_decision_logs_created_at ON ai_decision_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS learning_runs (
  id BIGSERIAL PRIMARY KEY,
  run_type VARCHAR(64) NOT NULL,
  strategy_id BIGINT REFERENCES strategies(id),
  dataset_version VARCHAR(64),
  candidate_version VARCHAR(64),
  baseline_version VARCHAR(64),
  status learning_run_status_enum NOT NULL,
  metrics_json JSONB,
  notes TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_learning_runs_type_status ON learning_runs(run_type, status, started_at DESC);

CREATE TABLE IF NOT EXISTS model_registry (
  id BIGSERIAL PRIMARY KEY,
  strategy_id BIGINT REFERENCES strategies(id),
  model_version VARCHAR(64) NOT NULL UNIQUE,
  model_type VARCHAR(64) NOT NULL,
  training_dataset_version VARCHAR(64),
  feature_schema_version VARCHAR(64) NOT NULL,
  status registry_status_enum NOT NULL,
  metrics_json JSONB,
  artifact_path TEXT,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  promoted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_model_registry_strategy_status ON model_registry(strategy_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS parameter_registry (
  id BIGSERIAL PRIMARY KEY,
  strategy_id BIGINT REFERENCES strategies(id),
  parameter_set_version VARCHAR(64) NOT NULL UNIQUE,
  scope_symbol VARCHAR(32),
  scope_timeframe VARCHAR(10),
  params_json JSONB NOT NULL,
  metrics_json JSONB,
  status registry_status_enum NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  promoted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_parameter_registry_strategy_status ON parameter_registry(strategy_id, status, created_at DESC);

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

DROP TRIGGER IF EXISTS trg_strategies_updated_at ON strategies;
CREATE TRIGGER trg_strategies_updated_at BEFORE UPDATE ON strategies FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_watched_symbols_updated_at ON watched_symbols;
CREATE TRIGGER trg_watched_symbols_updated_at BEFORE UPDATE ON watched_symbols FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_trade_setups_updated_at ON trade_setups;
CREATE TRIGGER trg_trade_setups_updated_at BEFORE UPDATE ON trade_setups FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_trade_orders_updated_at ON trade_orders;
CREATE TRIGGER trg_trade_orders_updated_at BEFORE UPDATE ON trade_orders FOR EACH ROW EXECUTE FUNCTION set_updated_at();
DROP TRIGGER IF EXISTS trg_trade_positions_updated_at ON trade_positions;
CREATE TRIGGER trg_trade_positions_updated_at BEFORE UPDATE ON trade_positions FOR EACH ROW EXECUTE FUNCTION set_updated_at();
