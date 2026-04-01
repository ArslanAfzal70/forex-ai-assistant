CREATE OR REPLACE VIEW analytics_closed_trades_enriched AS
SELECT
  tc.id AS closure_id,
  tc.position_id,
  tc.mt5_deal_ticket,
  tc.outcome,
  tc.pnl_amount,
  tc.pnl_percent,
  tc.realized_risk_reward,
  tc.fees_amount,
  tc.closed_at,
  tp.symbol,
  tp.side,
  tp.volume,
  tp.open_price,
  tp.stop_loss,
  tp.take_profit,
  tp.opened_at,
  ts.id AS setup_id,
  ts.strategy_id,
  ts.timeframe,
  ts.borderline,
  ts.confirmation_type,
  ts.rules_version,
  ts.parameter_set_version,
  ts.model_version,
  COALESCE(tsf.session_name, ts.context_json ->> 'session') AS session_name,
  tsf.hour_of_day,
  tsf.day_of_week,
  adl.decision_review,
  adl.confidence_score,
  adl.quality,
  CASE
    WHEN adl.decision_review IS NULL THEN 'not_reviewed'
    WHEN adl.should_execute THEN 'approved'
    ELSE 'rejected'
  END AS ai_gate_result,
  tof.path_quality_label,
  tof.exit_efficiency_score
FROM trade_closures tc
JOIN trade_positions tp ON tp.id = tc.position_id
LEFT JOIN trade_setups ts ON ts.id = tp.setup_id
LEFT JOIN trade_setup_features tsf ON tsf.setup_id = ts.id
LEFT JOIN trade_outcome_features tof ON tof.position_id = tp.id
LEFT JOIN LATERAL (
  SELECT
    decision_review,
    confidence_score,
    quality,
    COALESCE((output_json ->> 'should_execute')::BOOLEAN, FALSE) AS should_execute
  FROM ai_decision_logs
  WHERE setup_id = ts.id
  ORDER BY created_at DESC
  LIMIT 1
) adl ON TRUE;

CREATE OR REPLACE VIEW analytics_trade_summary AS
SELECT
  COUNT(*) AS total_closed_trades,
  COUNT(*) FILTER (WHERE outcome = 'win') AS total_wins,
  COUNT(*) FILTER (WHERE outcome = 'loss') AS total_losses,
  COUNT(*) FILTER (WHERE outcome = 'breakeven') AS total_breakevens,
  ROUND(COALESCE((COUNT(*) FILTER (WHERE outcome = 'win')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 0), 2) AS win_rate_percent,
  ROUND(COALESCE(SUM(CASE WHEN pnl_amount > 0 THEN pnl_amount ELSE 0 END) / NULLIF(ABS(SUM(CASE WHEN pnl_amount < 0 THEN pnl_amount ELSE 0 END)), 0), 0), 4) AS profit_factor,
  ROUND(COALESCE(AVG(pnl_amount), 0), 4) AS expectancy,
  ROUND(COALESCE(AVG(realized_risk_reward), 0), 4) AS avg_realized_rr,
  ROUND(COALESCE(SUM(pnl_amount), 0), 2) AS total_pnl
FROM analytics_closed_trades_enriched;

CREATE OR REPLACE VIEW analytics_by_symbol AS
SELECT
  symbol,
  COUNT(*) AS total_closed_trades,
  COUNT(*) FILTER (WHERE outcome = 'win') AS wins,
  COUNT(*) FILTER (WHERE outcome = 'loss') AS losses,
  ROUND(COALESCE((COUNT(*) FILTER (WHERE outcome = 'win')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 0), 2) AS win_rate_percent,
  ROUND(COALESCE(SUM(pnl_amount), 0), 2) AS total_pnl,
  ROUND(COALESCE(AVG(pnl_amount), 0), 4) AS expectancy,
  ROUND(COALESCE(SUM(CASE WHEN pnl_amount > 0 THEN pnl_amount ELSE 0 END) / NULLIF(ABS(SUM(CASE WHEN pnl_amount < 0 THEN pnl_amount ELSE 0 END)), 0), 0), 4) AS profit_factor
FROM analytics_closed_trades_enriched
GROUP BY symbol
ORDER BY total_pnl DESC;

CREATE OR REPLACE VIEW analytics_by_timeframe AS
SELECT
  timeframe,
  COUNT(*) AS total_closed_trades,
  COUNT(*) FILTER (WHERE outcome = 'win') AS wins,
  COUNT(*) FILTER (WHERE outcome = 'loss') AS losses,
  ROUND(COALESCE((COUNT(*) FILTER (WHERE outcome = 'win')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 0), 2) AS win_rate_percent,
  ROUND(COALESCE(SUM(pnl_amount), 0), 2) AS total_pnl,
  ROUND(COALESCE(AVG(pnl_amount), 0), 4) AS expectancy,
  ROUND(COALESCE(SUM(CASE WHEN pnl_amount > 0 THEN pnl_amount ELSE 0 END) / NULLIF(ABS(SUM(CASE WHEN pnl_amount < 0 THEN pnl_amount ELSE 0 END)), 0), 0), 4) AS profit_factor
FROM analytics_closed_trades_enriched
GROUP BY timeframe
ORDER BY total_pnl DESC;

CREATE OR REPLACE VIEW analytics_by_session AS
SELECT
  COALESCE(session_name, 'unknown') AS session_name,
  COUNT(*) AS total_closed_trades,
  ROUND(COALESCE((COUNT(*) FILTER (WHERE outcome = 'win')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 0), 2) AS win_rate_percent,
  ROUND(COALESCE(SUM(pnl_amount), 0), 2) AS total_pnl,
  ROUND(COALESCE(AVG(pnl_amount), 0), 4) AS expectancy
FROM analytics_closed_trades_enriched
GROUP BY COALESCE(session_name, 'unknown')
ORDER BY total_pnl DESC;

CREATE OR REPLACE VIEW analytics_by_hour_of_day AS
SELECT
  COALESCE(hour_of_day, -1) AS hour_of_day,
  COUNT(*) AS total_closed_trades,
  ROUND(COALESCE((COUNT(*) FILTER (WHERE outcome = 'win')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 0), 2) AS win_rate_percent,
  ROUND(COALESCE(SUM(pnl_amount), 0), 2) AS total_pnl,
  ROUND(COALESCE(AVG(pnl_amount), 0), 4) AS expectancy
FROM analytics_closed_trades_enriched
GROUP BY COALESCE(hour_of_day, -1)
ORDER BY hour_of_day;

CREATE OR REPLACE VIEW analytics_by_setup_type AS
SELECT
  COALESCE(confirmation_type, 'unknown') AS setup_type,
  COUNT(*) AS total_closed_trades,
  ROUND(COALESCE((COUNT(*) FILTER (WHERE outcome = 'win')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 0), 2) AS win_rate_percent,
  ROUND(COALESCE(SUM(pnl_amount), 0), 2) AS total_pnl,
  ROUND(COALESCE(AVG(pnl_amount), 0), 4) AS expectancy
FROM analytics_closed_trades_enriched
GROUP BY COALESCE(confirmation_type, 'unknown')
ORDER BY total_pnl DESC;

CREATE OR REPLACE VIEW analytics_by_strategy_version AS
SELECT
  COALESCE(rules_version, 'unknown') AS rules_version,
  COUNT(*) AS total_closed_trades,
  ROUND(COALESCE((COUNT(*) FILTER (WHERE outcome = 'win')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 0), 2) AS win_rate_percent,
  ROUND(COALESCE(SUM(pnl_amount), 0), 2) AS total_pnl,
  ROUND(COALESCE(AVG(pnl_amount), 0), 4) AS expectancy
FROM analytics_closed_trades_enriched
GROUP BY COALESCE(rules_version, 'unknown')
ORDER BY total_pnl DESC;

CREATE OR REPLACE VIEW analytics_by_parameter_version AS
SELECT
  COALESCE(parameter_set_version, 'unknown') AS parameter_set_version,
  COUNT(*) AS total_closed_trades,
  ROUND(COALESCE((COUNT(*) FILTER (WHERE outcome = 'win')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 0), 2) AS win_rate_percent,
  ROUND(COALESCE(SUM(pnl_amount), 0), 2) AS total_pnl,
  ROUND(COALESCE(AVG(pnl_amount), 0), 4) AS expectancy
FROM analytics_closed_trades_enriched
GROUP BY COALESCE(parameter_set_version, 'unknown')
ORDER BY total_pnl DESC;

CREATE OR REPLACE VIEW analytics_by_model_version AS
SELECT
  COALESCE(model_version, 'none') AS model_version,
  COUNT(*) AS total_closed_trades,
  ROUND(COALESCE((COUNT(*) FILTER (WHERE outcome = 'win')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 0), 2) AS win_rate_percent,
  ROUND(COALESCE(SUM(pnl_amount), 0), 2) AS total_pnl,
  ROUND(COALESCE(AVG(pnl_amount), 0), 4) AS expectancy
FROM analytics_closed_trades_enriched
GROUP BY COALESCE(model_version, 'none')
ORDER BY total_pnl DESC;

CREATE OR REPLACE VIEW analytics_rejection_reason_frequency AS
SELECT
  reason_group,
  reason_code,
  COUNT(*) AS total_count,
  ROUND(COALESCE(AVG(numeric_value), 0), 4) AS avg_numeric_value,
  ROUND(COALESCE(AVG(threshold_value), 0), 4) AS avg_threshold_value
FROM trade_setup_rejection_reasons
GROUP BY reason_group, reason_code
ORDER BY total_count DESC, reason_group ASC, reason_code ASC;

CREATE OR REPLACE VIEW analytics_borderline_reason_frequency AS
SELECT
  COALESCE(flag ->> 'group', 'strategy_validation') AS reason_group,
  flag ->> 'code' AS reason_code,
  COUNT(*) AS total_count,
  ROUND(COALESCE(AVG(NULLIF(flag ->> 'numericValue', '')::NUMERIC), 0), 4) AS avg_numeric_value,
  ROUND(COALESCE(AVG(NULLIF(flag ->> 'thresholdValue', '')::NUMERIC), 0), 4) AS avg_threshold_value
FROM trade_setups ts
CROSS JOIN LATERAL jsonb_array_elements(COALESCE(ts.context_json -> 'borderlineFlags', '[]'::jsonb)) flag
GROUP BY COALESCE(flag ->> 'group', 'strategy_validation'), flag ->> 'code'
ORDER BY total_count DESC, reason_group ASC, reason_code ASC;

CREATE OR REPLACE VIEW analytics_validation_conversion_v1 AS
SELECT
  symbol,
  timeframe,
  COUNT(*) AS total_scans,
  COUNT(*) FILTER (WHERE status = 'rejected') AS rejected_count,
  COUNT(*) FILTER (WHERE status = 'borderline') AS borderline_count,
  COUNT(*) FILTER (WHERE status = 'validated') AS validated_count,
  COUNT(*) FILTER (WHERE status = 'ai_rejected') AS ai_rejected_count,
  COUNT(*) FILTER (WHERE status = 'executed') AS executed_count,
  COUNT(*) FILTER (WHERE status = 'order_failed') AS order_failed_count,
  ROUND(COALESCE((COUNT(*) FILTER (WHERE status = 'validated')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 0), 2) AS validated_rate_percent,
  ROUND(COALESCE((COUNT(*) FILTER (WHERE status = 'borderline')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 0), 2) AS borderline_rate_percent,
  ROUND(COALESCE((COUNT(*) FILTER (WHERE status = 'rejected')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 0), 2) AS rejected_rate_percent
FROM trade_setups
GROUP BY symbol, timeframe
ORDER BY symbol ASC, timeframe ASC;

CREATE OR REPLACE VIEW analytics_ai_agreement_vs_outcome AS
SELECT
  COALESCE(ai_gate_result, 'not_reviewed') AS ai_gate_result,
  COUNT(*) AS total_closed_trades,
  COUNT(*) FILTER (WHERE outcome = 'win') AS wins,
  COUNT(*) FILTER (WHERE outcome = 'loss') AS losses,
  ROUND(COALESCE((COUNT(*) FILTER (WHERE outcome = 'win')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 0), 2) AS win_rate_percent,
  ROUND(COALESCE(AVG(confidence_score), 0), 2) AS avg_confidence,
  ROUND(COALESCE(SUM(pnl_amount), 0), 2) AS total_pnl
FROM analytics_closed_trades_enriched
GROUP BY COALESCE(ai_gate_result, 'not_reviewed')
ORDER BY total_pnl DESC;

CREATE OR REPLACE VIEW analytics_borderline_setups_performance AS
SELECT
  borderline,
  COUNT(*) AS total_closed_trades,
  ROUND(COALESCE((COUNT(*) FILTER (WHERE outcome = 'win')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 0), 2) AS win_rate_percent,
  ROUND(COALESCE(SUM(pnl_amount), 0), 2) AS total_pnl,
  ROUND(COALESCE(AVG(pnl_amount), 0), 4) AS expectancy
FROM analytics_closed_trades_enriched
GROUP BY borderline
ORDER BY borderline DESC;

CREATE OR REPLACE VIEW analytics_equity_curve AS
WITH ordered AS (
  SELECT
    closure_id,
    closed_at,
    pnl_amount,
    SUM(pnl_amount) OVER (ORDER BY closed_at, closure_id) AS cumulative_pnl
  FROM analytics_closed_trades_enriched
)
SELECT
  closure_id,
  closed_at,
  pnl_amount,
  cumulative_pnl
FROM ordered
ORDER BY closed_at, closure_id;

CREATE OR REPLACE VIEW analytics_drawdown_curve AS
WITH equity AS (
  SELECT
    closure_id,
    closed_at,
    cumulative_pnl,
    MAX(cumulative_pnl) OVER (ORDER BY closed_at, closure_id) AS running_peak
  FROM analytics_equity_curve
)
SELECT
  closure_id,
  closed_at,
  cumulative_pnl,
  running_peak,
  ROUND(cumulative_pnl - running_peak, 4) AS drawdown_amount
FROM equity
ORDER BY closed_at, closure_id;

CREATE OR REPLACE VIEW training_dataset_supervised_v1 AS
SELECT
  ts.id AS setup_id,
  tp.id AS position_id,
  tc.id AS closure_id,
  ts.symbol,
  ts.timeframe,
  ts.borderline,
  ts.rules_version,
  ts.parameter_set_version,
  ts.model_version,
  ts.feature_schema_version,
  ts.detected_at,
  ts.entry_price,
  ts.stop_loss,
  ts.take_profit,
  ts.risk_reward_ratio,
  ts.spread_points,
  ts.atr_points,
  ts.trend_strength_score,
  ts.confirmation_type,
  COALESCE(ts.context_json #>> '{confirmation,quality}', 'unknown') AS confirmation_quality,
  COALESCE((ts.context_json #>> '{pullback,zoneTouchDetected}')::BOOLEAN, FALSE) AS zone_touch_detected,
  (ts.context_json #>> '{pullback,zoneTouchCandleIndex}')::INTEGER AS zone_touch_candle_index,
  (ts.context_json #>> '{confirmation,candleIndex}')::INTEGER AS confirmation_candle_index,
  COALESCE((ts.context_json #>> '{pullback,zoneTouchAgeCandles}')::INTEGER, 0) AS pullback_touch_age_candles,
  (ts.context_json #>> '{pricing,effectiveTpRoomPoints}')::NUMERIC AS effective_tp_room_points,
  (ts.context_json #>> '{pricing,effectiveRiskRewardRatio}')::NUMERIC AS effective_risk_reward_ratio,
  COALESCE((ts.context_json #>> '{pricing,nearbyStructureLimitsTp}')::BOOLEAN, FALSE) AS nearby_structure_limits_tp,
  tsf.trend_direction,
  tsf.session_name,
  tsf.hour_of_day,
  tsf.day_of_week,
  tsf.ema20,
  tsf.ema50,
  tsf.ema_distance_points,
  tsf.atr_value,
  tsf.atr_percentile,
  tsf.spread_percentile,
  tsf.candle_body_points,
  tsf.candle_upper_wick_points,
  tsf.candle_lower_wick_points,
  tsf.candle_range_points,
  tsf.pullback_depth_points,
  tsf.entry_distance_points,
  tsf.stop_loss_points,
  tsf.take_profit_points,
  tsf.distance_to_support_points,
  tsf.distance_to_resistance_points,
  tsf.distance_to_last_swing_low_points,
  tsf.distance_to_last_swing_high_points,
  tsf.swing_structure_score,
  tsf.momentum_score,
  tsf.volatility_regime,
  tsf.market_regime,
  tsf.confirmation_strength_score,
  tsf.entry_quality_score,
  tsf.confluence_score,
  tsf.nearby_news_risk,
  tsf.rule_pass_count,
  tsf.borderline_flag_count,
  tc.outcome,
  tc.pnl_amount,
  tc.pnl_percent,
  tc.realized_risk_reward,
  tof.outcome_label,
  tof.bars_in_trade,
  tof.max_favorable_excursion_points,
  tof.max_adverse_excursion_points,
  tof.max_favorable_excursion_rr,
  tof.max_adverse_excursion_rr,
  tof.tp_touched,
  tof.sl_touched,
  tof.almost_tp_boolean,
  tof.spread_at_close_points,
  tof.volatility_at_close,
  tof.exit_efficiency_score,
  tof.path_quality_label,
  adl.confidence_score AS ai_confidence_score,
  adl.quality AS ai_quality,
  adl.decision_review AS ai_decision_review,
  COALESCE((adl.output_json ->> 'should_execute')::BOOLEAN, FALSE) AS ai_should_execute,
  acct.balance AS account_balance_at_detection,
  acct.equity AS account_equity_at_detection,
  acct.drawdown_percent AS account_drawdown_at_detection
FROM trade_setups ts
JOIN trade_positions tp ON tp.setup_id = ts.id
JOIN trade_closures tc ON tc.position_id = tp.id
LEFT JOIN trade_setup_features tsf ON tsf.setup_id = ts.id
LEFT JOIN trade_outcome_features tof ON tof.position_id = tp.id
LEFT JOIN LATERAL (
  SELECT *
  FROM ai_decision_logs
  WHERE setup_id = ts.id
  ORDER BY created_at DESC
  LIMIT 1
) adl ON TRUE
LEFT JOIN LATERAL (
  SELECT *
  FROM account_snapshots
  WHERE snapshot_time <= ts.detected_at
  ORDER BY snapshot_time DESC
  LIMIT 1
) acct ON TRUE;
CREATE OR REPLACE VIEW rejection_dataset_v1 AS
SELECT
  ts.id AS setup_id,
  ts.symbol,
  ts.timeframe,
  ts.detected_at,
  ts.status,
  ts.rejection_stage,
  ts.rules_version,
  ts.parameter_set_version,
  ts.model_version,
  ts.feature_schema_version,
  COALESCE(ts.context_json #>> '{confirmation,quality}', 'unknown') AS confirmation_quality,
  COALESCE((ts.context_json #>> '{pullback,zoneTouchDetected}')::BOOLEAN, FALSE) AS zone_touch_detected,
  (ts.context_json #>> '{pullback,zoneTouchCandleIndex}')::INTEGER AS zone_touch_candle_index,
  (ts.context_json #>> '{confirmation,candleIndex}')::INTEGER AS confirmation_candle_index,
  COALESCE((ts.context_json #>> '{pullback,zoneTouchAgeCandles}')::INTEGER, 0) AS pullback_touch_age_candles,
  (ts.context_json #>> '{pricing,effectiveTpRoomPoints}')::NUMERIC AS effective_tp_room_points,
  (ts.context_json #>> '{pricing,effectiveRiskRewardRatio}')::NUMERIC AS effective_risk_reward_ratio,
  COALESCE((ts.context_json #>> '{pricing,nearbyStructureLimitsTp}')::BOOLEAN, FALSE) AS nearby_structure_limits_tp,
  tsf.session_name,
  tsf.hour_of_day,
  tsf.trend_direction,
  tsf.atr_percentile,
  tsf.spread_percentile,
  tsf.entry_distance_points,
  tsf.stop_loss_points,
  tsf.confluence_score,
  rr.reason_group,
  rr.reason_code,
  rr.numeric_value,
  rr.threshold_value,
  rr.reason_detail
FROM trade_setups ts
LEFT JOIN trade_setup_features tsf ON tsf.setup_id = ts.id
JOIN trade_setup_rejection_reasons rr ON rr.setup_id = ts.id
WHERE ts.status = 'rejected';
CREATE OR REPLACE VIEW symbol_session_metrics_v1 AS
SELECT
  symbol,
  COALESCE(session_name, 'unknown') AS session_name,
  COUNT(*) AS total_closed_trades,
  ROUND(COALESCE((COUNT(*) FILTER (WHERE outcome = 'win')::NUMERIC / NULLIF(COUNT(*), 0)) * 100, 0), 2) AS win_rate_percent,
  ROUND(COALESCE(AVG(pnl_amount), 0), 4) AS expectancy,
  ROUND(COALESCE(SUM(pnl_amount), 0), 2) AS total_pnl
FROM analytics_closed_trades_enriched
GROUP BY symbol, COALESCE(session_name, 'unknown')
ORDER BY symbol ASC, session_name ASC;

