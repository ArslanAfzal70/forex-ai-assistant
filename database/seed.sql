INSERT INTO strategies (
  code,
  name,
  description,
  is_active,
  active_rules_version,
  active_parameter_set_version,
  active_model_version
)
VALUES (
  'trend_pullback_v1',
  'Trend Pullback V1',
  'EMA20/EMA50 trend pullback with closed-candle confirmation and fixed-fractional risk sizing.',
  TRUE,
  'tp_rules_v2',
  'tp_params_v1',
  'none'
)
ON CONFLICT (code)
DO UPDATE SET
  is_active = EXCLUDED.is_active,
  active_rules_version = EXCLUDED.active_rules_version,
  active_parameter_set_version = EXCLUDED.active_parameter_set_version,
  active_model_version = EXCLUDED.active_model_version;

INSERT INTO parameter_registry (
  strategy_id,
  parameter_set_version,
  scope_symbol,
  scope_timeframe,
  params_json,
  metrics_json,
  status,
  is_active,
  promoted_at
)
SELECT
  s.id,
  'tp_params_v1',
  NULL,
  NULL,
  jsonb_build_object(
    'min_risk_reward_ratio', 1.5,
    'target_risk_reward_ratio', 2.0,
    'max_spread_points', 25,
    'min_atr_points', 10,
    'max_atr_points', 250,
    'max_entry_distance_points', 30,
    'min_stop_loss_points', 50,
    'max_stop_loss_points', 500,
    'pullback_zone_buffer_points', 15,
    'atr_multiplier_for_sl_buffer', 0.25,
    'setup_expiry_candles', 5,
    'trend_close_tolerance_points', 8,
    'pullback_confirmation_window_candles', 5,
    'moderate_confirmation_threshold', 48,
    'strong_confirmation_threshold', 70,
    'trend_strength_valid_threshold', 32,
    'trend_strength_strong_threshold', 54,
    'entry_distance_borderline_multiplier', 1.4,
    'swing_noise_filter_points', 8,
    'trend_bias_secondary_multiplier', 3.5,
    'pullback_zone_proximity_multiplier', 2.4,
    'pullback_shallow_buffer_multiplier', 3.3,
    'pullback_shallow_trend_threshold', 52,
    'rr_minimum_soft_buffer_ratio', 0.82
  ),
  jsonb_build_object('seeded', true),
  'active',
  TRUE,
  NOW()
FROM strategies s
WHERE s.code = 'trend_pullback_v1'
ON CONFLICT (parameter_set_version)
DO UPDATE SET
  params_json = EXCLUDED.params_json,
  metrics_json = EXCLUDED.metrics_json,
  status = EXCLUDED.status,
  is_active = EXCLUDED.is_active,
  promoted_at = EXCLUDED.promoted_at;

INSERT INTO parameter_registry (
  strategy_id,
  parameter_set_version,
  scope_symbol,
  scope_timeframe,
  params_json,
  metrics_json,
  status,
  is_active,
  promoted_at
)
SELECT
  s.id,
  'tp_params_xau_v1',
  'XAUUSD',
  NULL,
  jsonb_build_object(
    'min_risk_reward_ratio', 1.5,
    'target_risk_reward_ratio', 2.0,
    'max_spread_points', 80,
    'min_atr_points', 60,
    'max_atr_points', 4000,
    'max_entry_distance_points', 80,
    'min_stop_loss_points', 180,
    'max_stop_loss_points', 5000,
    'pullback_zone_buffer_points', 50,
    'atr_multiplier_for_sl_buffer', 0.25,
    'setup_expiry_candles', 5,
    'trend_close_tolerance_points', 28,
    'pullback_confirmation_window_candles', 5,
    'moderate_confirmation_threshold', 48,
    'strong_confirmation_threshold', 70,
    'trend_strength_valid_threshold', 32,
    'trend_strength_strong_threshold', 54,
    'entry_distance_borderline_multiplier', 1.4,
    'swing_noise_filter_points', 28,
    'trend_bias_secondary_multiplier', 3.2,
    'pullback_zone_proximity_multiplier', 2.3,
    'pullback_shallow_buffer_multiplier', 3.2,
    'pullback_shallow_trend_threshold', 52,
    'rr_minimum_soft_buffer_ratio', 0.82
  ),
  jsonb_build_object('seeded', true, 'symbol', 'XAUUSD'),
  'active',
  TRUE,
  NOW()
FROM strategies s
WHERE s.code = 'trend_pullback_v1'
ON CONFLICT (parameter_set_version)
DO UPDATE SET
  params_json = EXCLUDED.params_json,
  metrics_json = EXCLUDED.metrics_json,
  status = EXCLUDED.status,
  is_active = EXCLUDED.is_active,
  promoted_at = EXCLUDED.promoted_at;

INSERT INTO watched_symbols (
  symbol,
  timeframe,
  strategy_id,
  is_active,
  max_open_trades,
  priority,
  symbol_group,
  session_profile
)
SELECT
  seed.symbol,
  seed.timeframe,
  s.id,
  TRUE,
  1,
  seed.priority,
  seed.symbol_group,
  seed.session_profile
FROM strategies s
JOIN (
  VALUES
    ('EURUSD', 'M5', 10, 'usd_major', 'london_newyork'),
    ('EURUSD', 'M15', 20, 'usd_major', 'london_newyork'),
    ('EURUSD', 'H1', 30, 'usd_major', 'london_newyork'),
    ('GBPUSD', 'M5', 40, 'usd_major', 'london_newyork'),
    ('GBPUSD', 'M15', 50, 'usd_major', 'london_newyork'),
    ('GBPUSD', 'H1', 60, 'usd_major', 'london_newyork'),
    ('USDJPY', 'M5', 70, 'usd_major', 'asia_london'),
    ('USDJPY', 'M15', 80, 'usd_major', 'asia_london'),
    ('USDJPY', 'H1', 90, 'usd_major', 'asia_london'),
    ('XAUUSD', 'M5', 100, 'metals', 'london_newyork'),
    ('XAUUSD', 'M15', 110, 'metals', 'london_newyork'),
    ('XAUUSD', 'H1', 120, 'metals', 'london_newyork')
) AS seed(symbol, timeframe, priority, symbol_group, session_profile) ON TRUE
WHERE s.code = 'trend_pullback_v1'
ON CONFLICT (symbol, timeframe, strategy_id)
DO UPDATE SET
  is_active = EXCLUDED.is_active,
  max_open_trades = EXCLUDED.max_open_trades,
  priority = EXCLUDED.priority,
  symbol_group = EXCLUDED.symbol_group,
  session_profile = EXCLUDED.session_profile;



