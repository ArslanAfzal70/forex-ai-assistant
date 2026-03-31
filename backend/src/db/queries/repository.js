const { query } = require('../../config/db');

const exec = (client) => client || { query };
const asJson = (value) => (value === undefined || value === null ? null : JSON.stringify(value));

const getActiveWatchedSymbols = async (client) => {
  const result = await exec(client).query(`
    SELECT
      ws.id,
      ws.symbol,
      ws.timeframe,
      ws.strategy_id,
      ws.is_active,
      ws.max_open_trades,
      ws.priority,
      ws.symbol_group,
      ws.session_profile,
      s.code AS strategy_code,
      s.name AS strategy_name,
      s.description AS strategy_description,
      s.is_active AS strategy_is_active,
      COALESCE(s.active_rules_version, 'tp_rules_v2') AS active_rules_version,
      COALESCE(s.active_parameter_set_version, 'tp_params_v1') AS active_parameter_set_version,
      COALESCE(s.active_model_version, 'none') AS active_model_version
    FROM watched_symbols ws
    JOIN strategies s ON s.id = ws.strategy_id
    WHERE ws.is_active = TRUE
      AND s.is_active = TRUE
    ORDER BY ws.priority ASC, ws.symbol ASC, ws.timeframe ASC
  `);
  return result.rows;
};

const getStrategyByCode = async (client, code) => {
  const result = await exec(client).query('SELECT * FROM strategies WHERE code = $1 LIMIT 1', [code]);
  return result.rows[0] || null;
};

const getStrategyById = async (client, id) => {
  const result = await exec(client).query('SELECT * FROM strategies WHERE id = $1 LIMIT 1', [id]);
  return result.rows[0] || null;
};

const getApplicableParameterSet = async (client, strategyId, symbol = null, timeframe = null) => {
  const result = await exec(client).query(`
    SELECT *
    FROM parameter_registry
    WHERE strategy_id = $1
      AND is_active = TRUE
      AND (scope_symbol IS NULL OR scope_symbol = $2)
      AND (scope_timeframe IS NULL OR scope_timeframe = $3)
    ORDER BY
      CASE WHEN scope_symbol IS NULL THEN 1 ELSE 0 END,
      CASE WHEN scope_timeframe IS NULL THEN 1 ELSE 0 END,
      created_at DESC
    LIMIT 1
  `, [strategyId, symbol, timeframe]);
  return result.rows[0] || null;
};

const insertTradeSetup = async (client, payload) => {
  const result = await exec(client).query(`
    INSERT INTO trade_setups (
      strategy_id,
      symbol,
      timeframe,
      setup_fingerprint,
      market_direction,
      status,
      rejection_stage,
      borderline,
      decision_source,
      rules_version,
      parameter_set_version,
      model_version,
      feature_schema_version,
      entry_price,
      stop_loss,
      take_profit,
      risk_reward_ratio,
      spread_points,
      atr_points,
      trend_strength_score,
      confirmation_type,
      setup_reason,
      context_json,
      ai_called,
      detected_at,
      expires_at,
      created_at,
      updated_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,NOW(),NOW()
    )
    ON CONFLICT (setup_fingerprint)
    DO UPDATE SET
      status = EXCLUDED.status,
      rejection_stage = EXCLUDED.rejection_stage,
      borderline = EXCLUDED.borderline,
      decision_source = EXCLUDED.decision_source,
      rules_version = EXCLUDED.rules_version,
      parameter_set_version = EXCLUDED.parameter_set_version,
      model_version = EXCLUDED.model_version,
      feature_schema_version = EXCLUDED.feature_schema_version,
      entry_price = EXCLUDED.entry_price,
      stop_loss = EXCLUDED.stop_loss,
      take_profit = EXCLUDED.take_profit,
      risk_reward_ratio = EXCLUDED.risk_reward_ratio,
      spread_points = EXCLUDED.spread_points,
      atr_points = EXCLUDED.atr_points,
      trend_strength_score = EXCLUDED.trend_strength_score,
      confirmation_type = EXCLUDED.confirmation_type,
      setup_reason = EXCLUDED.setup_reason,
      context_json = EXCLUDED.context_json,
      ai_called = EXCLUDED.ai_called,
      detected_at = EXCLUDED.detected_at,
      expires_at = EXCLUDED.expires_at,
      updated_at = NOW()
    RETURNING *
  `, [
    payload.strategyId,
    payload.symbol,
    payload.timeframe,
    payload.setupFingerprint,
    payload.marketDirection,
    payload.status,
    payload.rejectionStage,
    payload.borderline,
    payload.decisionSource,
    payload.rulesVersion,
    payload.parameterSetVersion,
    payload.modelVersion,
    payload.featureSchemaVersion,
    payload.entryPrice,
    payload.stopLoss,
    payload.takeProfit,
    payload.riskRewardRatio,
    payload.spreadPoints,
    payload.atrPoints,
    payload.trendStrengthScore,
    payload.confirmationType,
    payload.setupReason,
    asJson(payload.contextJson),
    payload.aiCalled,
    payload.detectedAt,
    payload.expiresAt,
  ]);
  return result.rows[0];
};

const getTradeSetupById = async (client, setupId) => {
  const result = await exec(client).query('SELECT * FROM trade_setups WHERE id = $1 LIMIT 1', [setupId]);
  return result.rows[0] || null;
};

const updateTradeSetup = async (client, setupId, patch) => {
  const current = await getTradeSetupById(client, setupId);
  if (!current) {
    return null;
  }
  const result = await exec(client).query(`
    UPDATE trade_setups
    SET
      status = COALESCE($2, status),
      rejection_stage = COALESCE($3, rejection_stage),
      borderline = COALESCE($4, borderline),
      decision_source = COALESCE($5, decision_source),
      rules_version = COALESCE($6, rules_version),
      parameter_set_version = COALESCE($7, parameter_set_version),
      model_version = COALESCE($8, model_version),
      feature_schema_version = COALESCE($9, feature_schema_version),
      entry_price = COALESCE($10, entry_price),
      stop_loss = COALESCE($11, stop_loss),
      take_profit = COALESCE($12, take_profit),
      risk_reward_ratio = COALESCE($13, risk_reward_ratio),
      spread_points = COALESCE($14, spread_points),
      atr_points = COALESCE($15, atr_points),
      trend_strength_score = COALESCE($16, trend_strength_score),
      confirmation_type = COALESCE($17, confirmation_type),
      setup_reason = COALESCE($18, setup_reason),
      context_json = $19,
      ai_called = COALESCE($20, ai_called),
      expires_at = COALESCE($21, expires_at),
      updated_at = NOW()
    WHERE id = $1
    RETURNING *
  `, [
    setupId,
    patch.status ?? null,
    patch.rejectionStage ?? null,
    typeof patch.borderline === 'boolean' ? patch.borderline : null,
    patch.decisionSource ?? null,
    patch.rulesVersion ?? null,
    patch.parameterSetVersion ?? null,
    patch.modelVersion ?? null,
    patch.featureSchemaVersion ?? null,
    patch.entryPrice ?? null,
    patch.stopLoss ?? null,
    patch.takeProfit ?? null,
    patch.riskRewardRatio ?? null,
    patch.spreadPoints ?? null,
    patch.atrPoints ?? null,
    patch.trendStrengthScore ?? null,
    patch.confirmationType ?? null,
    patch.setupReason ?? null,
    asJson(patch.contextJson === undefined ? current.context_json : patch.contextJson),
    typeof patch.aiCalled === 'boolean' ? patch.aiCalled : null,
    patch.expiresAt ?? null,
  ]);
  return result.rows[0] || null;
};

const findTradeSetupByFingerprint = async (client, fingerprint) => {
  const result = await exec(client).query('SELECT * FROM trade_setups WHERE setup_fingerprint = $1 LIMIT 1', [fingerprint]);
  return result.rows[0] || null;
};

const getActionableTradeSetups = async (client, statuses = ['validated', 'borderline']) => {
  const result = await exec(client).query(`
    SELECT *
    FROM trade_setups
    WHERE status = ANY($1::setup_status_enum[])
    ORDER BY detected_at ASC
  `, [statuses]);
  return result.rows;
};

const upsertTradeSetupFeatures = async (client, payload) => {
  const result = await exec(client).query(`
    INSERT INTO trade_setup_features (
      setup_id,
      trend_direction,
      session_name,
      hour_of_day,
      day_of_week,
      ema20,
      ema50,
      ema_distance_points,
      atr_value,
      atr_percentile,
      spread_percentile,
      candle_body_points,
      candle_upper_wick_points,
      candle_lower_wick_points,
      candle_range_points,
      pullback_depth_points,
      entry_distance_points,
      stop_loss_points,
      take_profit_points,
      distance_to_support_points,
      distance_to_resistance_points,
      distance_to_last_swing_low_points,
      distance_to_last_swing_high_points,
      swing_structure_score,
      momentum_score,
      volatility_regime,
      market_regime,
      confirmation_strength_score,
      entry_quality_score,
      confluence_score,
      nearby_news_risk,
      rule_pass_count,
      borderline_flag_count,
      created_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,NOW()
    )
    ON CONFLICT (setup_id)
    DO UPDATE SET
      trend_direction = EXCLUDED.trend_direction,
      session_name = EXCLUDED.session_name,
      hour_of_day = EXCLUDED.hour_of_day,
      day_of_week = EXCLUDED.day_of_week,
      ema20 = EXCLUDED.ema20,
      ema50 = EXCLUDED.ema50,
      ema_distance_points = EXCLUDED.ema_distance_points,
      atr_value = EXCLUDED.atr_value,
      atr_percentile = EXCLUDED.atr_percentile,
      spread_percentile = EXCLUDED.spread_percentile,
      candle_body_points = EXCLUDED.candle_body_points,
      candle_upper_wick_points = EXCLUDED.candle_upper_wick_points,
      candle_lower_wick_points = EXCLUDED.candle_lower_wick_points,
      candle_range_points = EXCLUDED.candle_range_points,
      pullback_depth_points = EXCLUDED.pullback_depth_points,
      entry_distance_points = EXCLUDED.entry_distance_points,
      stop_loss_points = EXCLUDED.stop_loss_points,
      take_profit_points = EXCLUDED.take_profit_points,
      distance_to_support_points = EXCLUDED.distance_to_support_points,
      distance_to_resistance_points = EXCLUDED.distance_to_resistance_points,
      distance_to_last_swing_low_points = EXCLUDED.distance_to_last_swing_low_points,
      distance_to_last_swing_high_points = EXCLUDED.distance_to_last_swing_high_points,
      swing_structure_score = EXCLUDED.swing_structure_score,
      momentum_score = EXCLUDED.momentum_score,
      volatility_regime = EXCLUDED.volatility_regime,
      market_regime = EXCLUDED.market_regime,
      confirmation_strength_score = EXCLUDED.confirmation_strength_score,
      entry_quality_score = EXCLUDED.entry_quality_score,
      confluence_score = EXCLUDED.confluence_score,
      nearby_news_risk = EXCLUDED.nearby_news_risk,
      rule_pass_count = EXCLUDED.rule_pass_count,
      borderline_flag_count = EXCLUDED.borderline_flag_count
    RETURNING *
  `, [
    payload.setupId,
    payload.trendDirection,
    payload.sessionName,
    payload.hourOfDay,
    payload.dayOfWeek,
    payload.ema20,
    payload.ema50,
    payload.emaDistancePoints,
    payload.atrValue,
    payload.atrPercentile,
    payload.spreadPercentile,
    payload.candleBodyPoints,
    payload.candleUpperWickPoints,
    payload.candleLowerWickPoints,
    payload.candleRangePoints,
    payload.pullbackDepthPoints,
    payload.entryDistancePoints,
    payload.stopLossPoints,
    payload.takeProfitPoints,
    payload.distanceToSupportPoints,
    payload.distanceToResistancePoints,
    payload.distanceToLastSwingLowPoints,
    payload.distanceToLastSwingHighPoints,
    payload.swingStructureScore,
    payload.momentumScore,
    payload.volatilityRegime,
    payload.marketRegime,
    payload.confirmationStrengthScore,
    payload.entryQualityScore,
    payload.confluenceScore,
    payload.nearbyNewsRisk,
    payload.rulePassCount,
    payload.borderlineFlagCount,
  ]);
  return result.rows[0];
};

const replaceTradeSetupRejectionReasons = async (client, setupId, reasons = []) => {
  await exec(client).query('DELETE FROM trade_setup_rejection_reasons WHERE setup_id = $1', [setupId]);
  if (!Array.isArray(reasons) || reasons.length === 0) {
    return [];
  }
  const inserted = [];
  for (const reason of reasons) {
    const result = await exec(client).query(`
      INSERT INTO trade_setup_rejection_reasons (
        setup_id,
        reason_code,
        reason_group,
        reason_detail,
        numeric_value,
        threshold_value,
        created_at
      ) VALUES ($1,$2,$3,$4,$5,$6,NOW())
      RETURNING *
    `, [
      setupId,
      reason.code,
      reason.group,
      reason.detail || reason.message || null,
      reason.numericValue ?? null,
      reason.thresholdValue ?? null,
    ]);
    inserted.push(result.rows[0]);
  }
  return inserted;
};

const upsertMarketSnapshot = async (client, payload) => {
  const result = await exec(client).query(`
    INSERT INTO market_snapshots (
      setup_id,
      symbol,
      timeframe,
      snapshot_time,
      last_price,
      bid,
      ask,
      spread_points,
      candles_json,
      indicators_json,
      structure_json,
      symbol_info_json,
      account_state_json,
      created_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW()
    )
    ON CONFLICT (setup_id)
    DO UPDATE SET
      snapshot_time = EXCLUDED.snapshot_time,
      last_price = EXCLUDED.last_price,
      bid = EXCLUDED.bid,
      ask = EXCLUDED.ask,
      spread_points = EXCLUDED.spread_points,
      candles_json = EXCLUDED.candles_json,
      indicators_json = EXCLUDED.indicators_json,
      structure_json = EXCLUDED.structure_json,
      symbol_info_json = EXCLUDED.symbol_info_json,
      account_state_json = EXCLUDED.account_state_json
    RETURNING *
  `, [
    payload.setupId,
    payload.symbol,
    payload.timeframe,
    payload.snapshotTime,
    payload.lastPrice,
    payload.bid,
    payload.ask,
    payload.spreadPoints,
    asJson(payload.candlesJson),
    asJson(payload.indicatorsJson),
    asJson(payload.structureJson),
    asJson(payload.symbolInfoJson),
    asJson(payload.accountStateJson),
  ]);
  return result.rows[0];
};

const countRecentAiCalls = async (client, sinceIso) => {
  const result = await exec(client).query('SELECT COUNT(*)::INT AS count FROM ai_decision_logs WHERE created_at >= $1', [sinceIso]);
  return result.rows[0]?.count || 0;
};

const hasRecentAiReview = async (client, fingerprint, sinceIso) => {
  const result = await exec(client).query(`
    SELECT 1
    FROM ai_decision_logs adl
    JOIN trade_setups ts ON ts.id = adl.setup_id
    WHERE ts.setup_fingerprint = $1
      AND adl.created_at >= $2
    LIMIT 1
  `, [fingerprint, sinceIso]);
  return result.rowCount > 0;
};

const insertAiDecisionLog = async (client, payload) => {
  const result = await exec(client).query(`
    INSERT INTO ai_decision_logs (
      setup_id,
      model_name,
      prompt_version,
      input_json,
      output_json,
      decision_review,
      confidence_score,
      quality,
      explanation,
      token_estimate_input,
      token_estimate_output,
      latency_ms,
      created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,NOW())
    RETURNING *
  `, [
    payload.setupId,
    payload.modelName,
    payload.promptVersion,
    asJson(payload.inputJson),
    asJson(payload.outputJson),
    payload.decisionReview,
    payload.confidenceScore,
    payload.quality,
    payload.explanation,
    payload.tokenEstimateInput,
    payload.tokenEstimateOutput,
    payload.latencyMs,
  ]);
  return result.rows[0];
};

const getLatestAiDecisionForSetup = async (client, setupId) => {
  const result = await exec(client).query('SELECT * FROM ai_decision_logs WHERE setup_id = $1 ORDER BY created_at DESC LIMIT 1', [setupId]);
  return result.rows[0] || null;
};

const countSubmittedOrdersForSetup = async (client, setupId) => {
  const result = await exec(client).query(`
    SELECT COUNT(*)::INT AS count
    FROM trade_orders
    WHERE setup_id = $1
      AND order_status IN ('pending', 'submitted', 'filled', 'reconciled')
  `, [setupId]);
  return result.rows[0]?.count || 0;
};

const insertTradeOrder = async (client, payload) => {
  const result = await exec(client).query(`
    INSERT INTO trade_orders (
      setup_id,
      requested_side,
      requested_volume,
      requested_entry,
      requested_stop_loss,
      requested_take_profit,
      deviation_points,
      magic_number,
      request_payload_json,
      broker_response_json,
      history_order_json,
      mt5_order_ticket,
      order_status,
      history_state,
      submitted_at,
      history_done_at,
      execution_error_code,
      execution_error_message,
      last_reconciled_at,
      created_at,
      updated_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,NOW(),NOW()
    )
    RETURNING *
  `, [
    payload.setupId,
    payload.requestedSide,
    payload.requestedVolume,
    payload.requestedEntry,
    payload.requestedStopLoss,
    payload.requestedTakeProfit,
    payload.deviationPoints,
    payload.magicNumber,
    asJson(payload.requestPayloadJson),
    asJson(payload.brokerResponseJson),
    asJson(payload.historyOrderJson),
    payload.mt5OrderTicket ?? null,
    payload.orderStatus,
    payload.historyState ?? null,
    payload.submittedAt ?? null,
    payload.historyDoneAt ?? null,
    payload.executionErrorCode ?? null,
    payload.executionErrorMessage ?? null,
    payload.lastReconciledAt ?? null,
  ]);
  return result.rows[0];
};

const updateTradeOrder = async (client, orderId, payload) => {
  const result = await exec(client).query(`
    UPDATE trade_orders
    SET
      broker_response_json = COALESCE($2, broker_response_json),
      history_order_json = COALESCE($3, history_order_json),
      mt5_order_ticket = COALESCE($4, mt5_order_ticket),
      order_status = COALESCE($5, order_status),
      history_state = COALESCE($6, history_state),
      submitted_at = COALESCE($7, submitted_at),
      history_done_at = COALESCE($8, history_done_at),
      execution_error_code = COALESCE($9, execution_error_code),
      execution_error_message = COALESCE($10, execution_error_message),
      last_reconciled_at = COALESCE($11, last_reconciled_at),
      updated_at = NOW()
    WHERE id = $1
    RETURNING *
  `, [
    orderId,
    asJson(payload.brokerResponseJson),
    asJson(payload.historyOrderJson),
    payload.mt5OrderTicket ?? null,
    payload.orderStatus ?? null,
    payload.historyState ?? null,
    payload.submittedAt ?? null,
    payload.historyDoneAt ?? null,
    payload.executionErrorCode ?? null,
    payload.executionErrorMessage ?? null,
    payload.lastReconciledAt ?? null,
  ]);
  return result.rows[0] || null;
};

const getTradeOrderByMt5OrderTicket = async (client, mt5OrderTicket) => {
  const result = await exec(client).query('SELECT * FROM trade_orders WHERE mt5_order_ticket = $1 ORDER BY id DESC LIMIT 1', [mt5OrderTicket]);
  return result.rows[0] || null;
};

const resolveSetupIdByOrderTicket = async (client, mt5OrderTicket) => {
  const order = await getTradeOrderByMt5OrderTicket(client, mt5OrderTicket);
  return order?.setup_id || null;
};

const resolveSetupIdByPositionTicket = async (client, positionTicket) => {
  const result = await exec(client).query(`
    SELECT setup_id
    FROM trade_positions
    WHERE mt5_position_ticket = $1
    UNION ALL
    SELECT setup_id
    FROM trade_orders
    WHERE broker_response_json ->> 'mt5_position_ticket' = $1::TEXT
    ORDER BY setup_id DESC
    LIMIT 1
  `, [positionTicket]);
  return result.rows[0]?.setup_id || null;
};

const upsertTradePosition = async (client, payload) => {
  const result = await exec(client).query(`
    INSERT INTO trade_positions (
      setup_id,
      mt5_position_ticket,
      symbol,
      side,
      volume,
      open_price,
      stop_loss,
      take_profit,
      current_profit,
      opened_at,
      last_synced_at,
      position_status,
      raw_position_json,
      created_at,
      updated_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW(),$11,$12,NOW(),NOW()
    )
    ON CONFLICT (mt5_position_ticket)
    DO UPDATE SET
      setup_id = COALESCE(EXCLUDED.setup_id, trade_positions.setup_id),
      symbol = EXCLUDED.symbol,
      side = EXCLUDED.side,
      volume = EXCLUDED.volume,
      open_price = EXCLUDED.open_price,
      stop_loss = EXCLUDED.stop_loss,
      take_profit = EXCLUDED.take_profit,
      current_profit = EXCLUDED.current_profit,
      opened_at = EXCLUDED.opened_at,
      last_synced_at = NOW(),
      position_status = EXCLUDED.position_status,
      raw_position_json = EXCLUDED.raw_position_json,
      updated_at = NOW()
    RETURNING *
  `, [
    payload.setupId,
    payload.mt5PositionTicket,
    payload.symbol,
    payload.side,
    payload.volume,
    payload.openPrice,
    payload.stopLoss,
    payload.takeProfit,
    payload.currentProfit,
    payload.openedAt,
    payload.positionStatus,
    asJson(payload.rawPositionJson),
  ]);
  return result.rows[0];
};

const getTradePositionByTicket = async (client, mt5PositionTicket) => {
  const result = await exec(client).query('SELECT * FROM trade_positions WHERE mt5_position_ticket = $1 LIMIT 1', [mt5PositionTicket]);
  return result.rows[0] || null;
};

const getOpenTradePositions = async (client) => {
  const result = await exec(client).query(`
    SELECT *
    FROM trade_positions
    WHERE position_status IN ('open', 'closed_pending_history')
    ORDER BY opened_at DESC
  `);
  return result.rows;
};

const markTradePositionStatus = async (client, positionId, status) => {
  const result = await exec(client).query(`
    UPDATE trade_positions
    SET position_status = $2, last_synced_at = NOW(), updated_at = NOW()
    WHERE id = $1
    RETURNING *
  `, [positionId, status]);
  return result.rows[0] || null;
};

const getClosedTrades = async (client, limit = 100) => {
  const result = await exec(client).query(`
    SELECT
      tc.*,
      tp.symbol,
      tp.side,
      tp.volume,
      ts.timeframe,
      ts.rules_version,
      ts.parameter_set_version,
      ts.model_version
    FROM trade_closures tc
    JOIN trade_positions tp ON tp.id = tc.position_id
    LEFT JOIN trade_setups ts ON ts.id = tp.setup_id
    ORDER BY tc.closed_at DESC
    LIMIT $1
  `, [limit]);
  return result.rows;
};

const insertTradeClosure = async (client, payload) => {
  const result = await exec(client).query(`
    INSERT INTO trade_closures (
      position_id,
      mt5_deal_ticket,
      close_price,
      outcome,
      close_reason,
      pnl_amount,
      pnl_percent,
      realized_risk_reward,
      fees_amount,
      closed_at,
      raw_closure_json,
      created_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW()
    )
    ON CONFLICT (position_id)
    DO UPDATE SET
      mt5_deal_ticket = EXCLUDED.mt5_deal_ticket,
      close_price = EXCLUDED.close_price,
      outcome = EXCLUDED.outcome,
      close_reason = EXCLUDED.close_reason,
      pnl_amount = EXCLUDED.pnl_amount,
      pnl_percent = EXCLUDED.pnl_percent,
      realized_risk_reward = EXCLUDED.realized_risk_reward,
      fees_amount = EXCLUDED.fees_amount,
      closed_at = EXCLUDED.closed_at,
      raw_closure_json = EXCLUDED.raw_closure_json
    RETURNING *
  `, [
    payload.positionId,
    payload.mt5DealTicket,
    payload.closePrice,
    payload.outcome,
    payload.closeReason,
    payload.pnlAmount,
    payload.pnlPercent,
    payload.realizedRiskReward,
    payload.feesAmount,
    payload.closedAt,
    asJson(payload.rawClosureJson),
  ]);
  return result.rows[0];
};

const getTradeClosureByPositionId = async (client, positionId) => {
  const result = await exec(client).query('SELECT * FROM trade_closures WHERE position_id = $1 LIMIT 1', [positionId]);
  return result.rows[0] || null;
};

const upsertTradeOutcomeFeatures = async (client, payload) => {
  const result = await exec(client).query(`
    INSERT INTO trade_outcome_features (
      position_id,
      setup_id,
      outcome_label,
      bars_in_trade,
      max_favorable_excursion_points,
      max_adverse_excursion_points,
      max_favorable_excursion_rr,
      max_adverse_excursion_rr,
      tp_touched,
      sl_touched,
      almost_tp_boolean,
      almost_tp_threshold_points,
      spread_at_close_points,
      volatility_at_close,
      exit_efficiency_score,
      path_quality_label,
      closure_path_json,
      created_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,NOW()
    )
    ON CONFLICT (position_id)
    DO UPDATE SET
      setup_id = EXCLUDED.setup_id,
      outcome_label = EXCLUDED.outcome_label,
      bars_in_trade = EXCLUDED.bars_in_trade,
      max_favorable_excursion_points = EXCLUDED.max_favorable_excursion_points,
      max_adverse_excursion_points = EXCLUDED.max_adverse_excursion_points,
      max_favorable_excursion_rr = EXCLUDED.max_favorable_excursion_rr,
      max_adverse_excursion_rr = EXCLUDED.max_adverse_excursion_rr,
      tp_touched = EXCLUDED.tp_touched,
      sl_touched = EXCLUDED.sl_touched,
      almost_tp_boolean = EXCLUDED.almost_tp_boolean,
      almost_tp_threshold_points = EXCLUDED.almost_tp_threshold_points,
      spread_at_close_points = EXCLUDED.spread_at_close_points,
      volatility_at_close = EXCLUDED.volatility_at_close,
      exit_efficiency_score = EXCLUDED.exit_efficiency_score,
      path_quality_label = EXCLUDED.path_quality_label,
      closure_path_json = EXCLUDED.closure_path_json
    RETURNING *
  `, [
    payload.positionId,
    payload.setupId,
    payload.outcomeLabel,
    payload.barsInTrade,
    payload.maxFavorableExcursionPoints,
    payload.maxAdverseExcursionPoints,
    payload.maxFavorableExcursionRr,
    payload.maxAdverseExcursionRr,
    payload.tpTouched,
    payload.slTouched,
    payload.almostTpBoolean,
    payload.almostTpThresholdPoints,
    payload.spreadAtClosePoints,
    payload.volatilityAtClose,
    payload.exitEfficiencyScore,
    payload.pathQualityLabel,
    asJson(payload.closurePathJson),
  ]);
  return result.rows[0];
};

const insertAccountSnapshot = async (client, payload) => {
  const result = await exec(client).query(`
    INSERT INTO account_snapshots (
      account_login,
      balance,
      equity,
      margin,
      free_margin,
      profit,
      drawdown_percent,
      snapshot_time,
      created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW())
    RETURNING *
  `, [
    payload.accountLogin,
    payload.balance,
    payload.equity,
    payload.margin,
    payload.freeMargin,
    payload.profit,
    payload.drawdownPercent,
    payload.snapshotTime,
  ]);
  return result.rows[0];
};

const getAccountSnapshots = async (client, limit = 200) => {
  const result = await exec(client).query(`
    SELECT *
    FROM account_snapshots
    ORDER BY snapshot_time DESC
    LIMIT $1
  `, [limit]);
  return result.rows;
};

const getTodaysTradeCount = async (client, startIso, endIso) => {
  const result = await exec(client).query(`
    SELECT COUNT(*)::INT AS count
    FROM trade_orders
    WHERE submitted_at >= $1
      AND submitted_at <= $2
      AND order_status IN ('submitted', 'filled', 'reconciled')
  `, [startIso, endIso]);
  return result.rows[0]?.count || 0;
};

const getTodaysClosureStats = async (client, startIso, endIso) => {
  const result = await exec(client).query(`
    SELECT pnl_amount, outcome, closed_at
    FROM trade_closures
    WHERE closed_at >= $1
      AND closed_at <= $2
    ORDER BY closed_at DESC
  `, [startIso, endIso]);
  return result.rows;
};

const insertSystemLog = async (client, payload) => {
  const result = await exec(client).query(`
    INSERT INTO system_logs (
      service_name,
      level,
      message,
      metadata_json,
      created_at
    ) VALUES ($1,$2,$3,$4,NOW())
    RETURNING *
  `, [payload.serviceName, payload.level, payload.message, asJson(payload.metadataJson)]);
  return result.rows[0];
};

const createLearningRun = async (client, payload) => {
  const result = await exec(client).query(`
    INSERT INTO learning_runs (
      run_type,
      strategy_id,
      dataset_version,
      candidate_version,
      baseline_version,
      status,
      metrics_json,
      notes,
      started_at,
      completed_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,NOW(),$9)
    RETURNING *
  `, [
    payload.runType,
    payload.strategyId ?? null,
    payload.datasetVersion ?? null,
    payload.candidateVersion ?? null,
    payload.baselineVersion ?? null,
    payload.status,
    asJson(payload.metricsJson),
    payload.notes ?? null,
    payload.completedAt ?? null,
  ]);
  return result.rows[0];
};

const completeLearningRun = async (client, runId, patch) => {
  const result = await exec(client).query(`
    UPDATE learning_runs
    SET status = $2,
        metrics_json = COALESCE($3, metrics_json),
        notes = COALESCE($4, notes),
        completed_at = COALESCE($5, NOW())
    WHERE id = $1
    RETURNING *
  `, [runId, patch.status, asJson(patch.metricsJson), patch.notes ?? null, patch.completedAt ?? null]);
  return result.rows[0] || null;
};

const getLatestCompletedLearningRun = async (client, runType) => {
  const result = await exec(client).query(`
    SELECT *
    FROM learning_runs
    WHERE run_type = $1
      AND status IN ('completed', 'promoted')
    ORDER BY started_at DESC
    LIMIT 1
  `, [runType]);
  return result.rows[0] || null;
};

const insertModelRegistry = async (client, payload) => {
  const result = await exec(client).query(`
    INSERT INTO model_registry (
      strategy_id,
      model_version,
      model_type,
      training_dataset_version,
      feature_schema_version,
      status,
      metrics_json,
      artifact_path,
      is_active,
      promoted_at,
      created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,NOW())
    ON CONFLICT (model_version)
    DO UPDATE SET
      model_type = EXCLUDED.model_type,
      training_dataset_version = EXCLUDED.training_dataset_version,
      feature_schema_version = EXCLUDED.feature_schema_version,
      status = EXCLUDED.status,
      metrics_json = EXCLUDED.metrics_json,
      artifact_path = EXCLUDED.artifact_path,
      is_active = EXCLUDED.is_active,
      promoted_at = EXCLUDED.promoted_at
    RETURNING *
  `, [
    payload.strategyId,
    payload.modelVersion,
    payload.modelType,
    payload.trainingDatasetVersion,
    payload.featureSchemaVersion,
    payload.status,
    asJson(payload.metricsJson),
    payload.artifactPath,
    payload.isActive ?? false,
    payload.promotedAt ?? null,
  ]);
  return result.rows[0];
};

const updateModelRegistry = async (client, modelVersion, patch) => {
  const result = await exec(client).query(`
    UPDATE model_registry
    SET status = COALESCE($2, status),
        metrics_json = COALESCE($3, metrics_json),
        artifact_path = COALESCE($4, artifact_path),
        is_active = COALESCE($5, is_active),
        promoted_at = COALESCE($6, promoted_at)
    WHERE model_version = $1
    RETURNING *
  `, [
    modelVersion,
    patch.status ?? null,
    asJson(patch.metricsJson),
    patch.artifactPath ?? null,
    typeof patch.isActive === 'boolean' ? patch.isActive : null,
    patch.promotedAt ?? null,
  ]);
  return result.rows[0] || null;
};

const getActiveModel = async (client, strategyId) => {
  const result = await exec(client).query(`
    SELECT *
    FROM model_registry
    WHERE strategy_id = $1
      AND is_active = TRUE
    ORDER BY promoted_at DESC NULLS LAST, created_at DESC
    LIMIT 1
  `, [strategyId]);
  return result.rows[0] || null;
};

const getLatestEvaluatedCandidateModel = async (client, strategyId) => {
  const result = await exec(client).query(`
    SELECT *
    FROM model_registry
    WHERE strategy_id = $1
      AND status IN ('evaluated', 'candidate')
    ORDER BY created_at DESC
    LIMIT 1
  `, [strategyId]);
  return result.rows[0] || null;
};

const deactivateActiveModels = async (client, strategyId) => {
  await exec(client).query(`
    UPDATE model_registry
    SET is_active = FALSE,
        status = CASE WHEN status = 'active' THEN 'archived' ELSE status END
    WHERE strategy_id = $1
      AND is_active = TRUE
  `, [strategyId]);
};

const setStrategyActiveModelVersion = async (client, strategyId, modelVersion) => {
  const result = await exec(client).query('UPDATE strategies SET active_model_version = $2 WHERE id = $1 RETURNING *', [strategyId, modelVersion]);
  return result.rows[0] || null;
};

const insertParameterRegistry = async (client, payload) => {
  const result = await exec(client).query(`
    INSERT INTO parameter_registry (
      strategy_id,
      parameter_set_version,
      scope_symbol,
      scope_timeframe,
      params_json,
      metrics_json,
      status,
      is_active,
      promoted_at,
      created_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,NOW())
    ON CONFLICT (parameter_set_version)
    DO UPDATE SET
      scope_symbol = EXCLUDED.scope_symbol,
      scope_timeframe = EXCLUDED.scope_timeframe,
      params_json = EXCLUDED.params_json,
      metrics_json = EXCLUDED.metrics_json,
      status = EXCLUDED.status,
      is_active = EXCLUDED.is_active,
      promoted_at = EXCLUDED.promoted_at
    RETURNING *
  `, [
    payload.strategyId,
    payload.parameterSetVersion,
    payload.scopeSymbol ?? null,
    payload.scopeTimeframe ?? null,
    asJson(payload.paramsJson),
    asJson(payload.metricsJson),
    payload.status,
    payload.isActive ?? false,
    payload.promotedAt ?? null,
  ]);
  return result.rows[0];
};

const updateParameterRegistry = async (client, parameterSetVersion, patch) => {
  const result = await exec(client).query(`
    UPDATE parameter_registry
    SET status = COALESCE($2, status),
        metrics_json = COALESCE($3, metrics_json),
        is_active = COALESCE($4, is_active),
        promoted_at = COALESCE($5, promoted_at)
    WHERE parameter_set_version = $1
    RETURNING *
  `, [
    parameterSetVersion,
    patch.status ?? null,
    asJson(patch.metricsJson),
    typeof patch.isActive === 'boolean' ? patch.isActive : null,
    patch.promotedAt ?? null,
  ]);
  return result.rows[0] || null;
};

const getLatestCandidateParameterSet = async (client, strategyId) => {
  const result = await exec(client).query(`
    SELECT *
    FROM parameter_registry
    WHERE strategy_id = $1
      AND status = 'candidate'
    ORDER BY created_at DESC
    LIMIT 1
  `, [strategyId]);
  return result.rows[0] || null;
};

const deactivateActiveParameterSets = async (client, strategyId) => {
  await exec(client).query(`
    UPDATE parameter_registry
    SET is_active = FALSE,
        status = CASE WHEN status = 'active' THEN 'archived' ELSE status END
    WHERE strategy_id = $1
      AND is_active = TRUE
  `, [strategyId]);
};

const setStrategyActiveParameterSetVersion = async (client, strategyId, parameterSetVersion) => {
  const result = await exec(client).query('UPDATE strategies SET active_parameter_set_version = $2 WHERE id = $1 RETURNING *', [strategyId, parameterSetVersion]);
  return result.rows[0] || null;
};

const getViewRows = async (client, viewName) => {
  const result = await exec(client).query(`SELECT * FROM ${viewName}`);
  return result.rows;
};

module.exports = {
  getActiveWatchedSymbols,
  getStrategyByCode,
  getStrategyById,
  getApplicableParameterSet,
  insertTradeSetup,
  updateTradeSetup,
  getTradeSetupById,
  findTradeSetupByFingerprint,
  getActionableTradeSetups,
  upsertTradeSetupFeatures,
  replaceTradeSetupRejectionReasons,
  upsertMarketSnapshot,
  countRecentAiCalls,
  hasRecentAiReview,
  insertAiDecisionLog,
  getLatestAiDecisionForSetup,
  countSubmittedOrdersForSetup,
  insertTradeOrder,
  updateTradeOrder,
  getTradeOrderByMt5OrderTicket,
  resolveSetupIdByOrderTicket,
  resolveSetupIdByPositionTicket,
  upsertTradePosition,
  getTradePositionByTicket,
  getOpenTradePositions,
  markTradePositionStatus,
  getClosedTrades,
  insertTradeClosure,
  getTradeClosureByPositionId,
  upsertTradeOutcomeFeatures,
  insertAccountSnapshot,
  getAccountSnapshots,
  getTodaysTradeCount,
  getTodaysClosureStats,
  insertSystemLog,
  createLearningRun,
  completeLearningRun,
  getLatestCompletedLearningRun,
  insertModelRegistry,
  updateModelRegistry,
  getActiveModel,
  getLatestEvaluatedCandidateModel,
  deactivateActiveModels,
  setStrategyActiveModelVersion,
  insertParameterRegistry,
  updateParameterRegistry,
  getLatestCandidateParameterSet,
  deactivateActiveParameterSets,
  setStrategyActiveParameterSetVersion,
  getViewRows,
};


