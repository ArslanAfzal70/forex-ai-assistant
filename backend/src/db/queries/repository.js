const { query } = require('../../config/db');

const exec = (client) => client || { query };

const getActiveWatchedSymbols = async (client) => {
  const sql = `
    SELECT
      ws.id,
      ws.symbol,
      ws.timeframe,
      ws.strategy_id,
      ws.is_active,
      ws.max_open_trades,
      ws.priority,
      s.code AS strategy_code,
      s.name AS strategy_name,
      s.description AS strategy_description,
      s.is_active AS strategy_is_active
    FROM watched_symbols ws
    JOIN strategies s ON s.id = ws.strategy_id
    WHERE ws.is_active = TRUE
      AND s.is_active = TRUE
    ORDER BY ws.priority ASC, ws.symbol ASC, ws.timeframe ASC
  `;
  const result = await exec(client).query(sql);
  return result.rows;
};

const insertTradeSetup = async (client, setup) => {
  const sql = `
    INSERT INTO trade_setups (
      strategy_id,
      symbol,
      timeframe,
      setup_fingerprint,
      market_direction,
      status,
      borderline,
      decision_source,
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
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,NOW(),NOW()
    )
    ON CONFLICT (setup_fingerprint)
    DO UPDATE SET updated_at = NOW()
    RETURNING *
  `;
  const params = [
    setup.strategyId,
    setup.symbol,
    setup.timeframe,
    setup.setupFingerprint,
    setup.marketDirection,
    setup.status,
    setup.borderline,
    setup.decisionSource,
    setup.entryPrice,
    setup.stopLoss,
    setup.takeProfit,
    setup.riskRewardRatio,
    setup.spreadPoints,
    setup.atrPoints,
    setup.trendStrengthScore,
    setup.confirmationType,
    setup.setupReason,
    setup.contextJson,
    setup.aiCalled,
    setup.detectedAt,
    setup.expiresAt,
  ];
  const result = await exec(client).query(sql, params);
  return result.rows[0];
};

const updateTradeSetup = async (client, setupId, patch) => {
  const sql = `
    UPDATE trade_setups
    SET
      status = COALESCE($2, status),
      borderline = COALESCE($3, borderline),
      decision_source = COALESCE($4, decision_source),
      setup_reason = COALESCE($5, setup_reason),
      context_json = COALESCE($6, context_json),
      ai_called = COALESCE($7, ai_called),
      updated_at = NOW()
    WHERE id = $1
    RETURNING *
  `;
  const params = [
    setupId,
    patch.status ?? null,
    typeof patch.borderline === 'boolean' ? patch.borderline : null,
    patch.decisionSource ?? null,
    patch.setupReason ?? null,
    patch.contextJson ?? null,
    typeof patch.aiCalled === 'boolean' ? patch.aiCalled : null,
  ];
  const result = await exec(client).query(sql, params);
  return result.rows[0];
};

const getTradeSetupById = async (client, setupId) => {
  const sql = 'SELECT * FROM trade_setups WHERE id = $1';
  const result = await exec(client).query(sql, [setupId]);
  return result.rows[0] || null;
};

const findTradeSetupByFingerprint = async (client, fingerprint) => {
  const sql = 'SELECT * FROM trade_setups WHERE setup_fingerprint = $1';
  const result = await exec(client).query(sql, [fingerprint]);
  return result.rows[0] || null;
};

const countRecentAiCalls = async (client, since) => {
  const sql = 'SELECT COUNT(*)::INT AS count FROM ai_decision_logs WHERE created_at >= $1';
  const result = await exec(client).query(sql, [since]);
  return result.rows[0]?.count || 0;
};

const hasRecentAiReview = async (client, fingerprint, since) => {
  const sql = `
    SELECT 1
    FROM ai_decision_logs adl
    JOIN trade_setups ts ON ts.id = adl.setup_id
    WHERE ts.setup_fingerprint = $1
      AND adl.created_at >= $2
    LIMIT 1
  `;
  const result = await exec(client).query(sql, [fingerprint, since]);
  return result.rowCount > 0;
};

const insertAiDecisionLog = async (client, payload) => {
  const sql = `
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
      created_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NOW()
    )
    RETURNING *
  `;
  const params = [
    payload.setupId,
    payload.modelName,
    payload.promptVersion,
    payload.inputJson,
    payload.outputJson,
    payload.decisionReview,
    payload.confidenceScore,
    payload.quality,
    payload.explanation,
    payload.tokenEstimateInput,
    payload.tokenEstimateOutput,
  ];
  const result = await exec(client).query(sql, params);
  return result.rows[0];
};

const countSubmittedOrdersForSetup = async (client, setupId) => {
  const sql = `
    SELECT COUNT(*)::INT AS count
    FROM trade_orders
    WHERE setup_id = $1
      AND order_status IN ('pending', 'submitted')
  `;
  const result = await exec(client).query(sql, [setupId]);
  return result.rows[0]?.count || 0;
};

const insertTradeOrder = async (client, payload) => {
  const sql = `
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
      mt5_order_ticket,
      order_status,
      submitted_at,
      created_at,
      updated_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,NOW(),NOW()
    )
    RETURNING *
  `;
  const params = [
    payload.setupId,
    payload.requestedSide,
    payload.requestedVolume,
    payload.requestedEntry,
    payload.requestedStopLoss,
    payload.requestedTakeProfit,
    payload.deviationPoints,
    payload.magicNumber,
    payload.requestPayloadJson,
    payload.brokerResponseJson,
    payload.mt5OrderTicket,
    payload.orderStatus,
    payload.submittedAt,
  ];
  const result = await exec(client).query(sql, params);
  return result.rows[0];
};

const updateTradeOrder = async (client, orderId, payload) => {
  const sql = `
    UPDATE trade_orders
    SET
      broker_response_json = COALESCE($2, broker_response_json),
      mt5_order_ticket = COALESCE($3, mt5_order_ticket),
      order_status = COALESCE($4, order_status),
      submitted_at = COALESCE($5, submitted_at),
      updated_at = NOW()
    WHERE id = $1
    RETURNING *
  `;
  const params = [
    orderId,
    payload.brokerResponseJson ?? null,
    payload.mt5OrderTicket ?? null,
    payload.orderStatus ?? null,
    payload.submittedAt ?? null,
  ];
  const result = await exec(client).query(sql, params);
  return result.rows[0];
};

const resolveSetupIdByPositionTicket = async (client, positionTicket) => {
  const sql = `
    SELECT setup_id
    FROM trade_orders
    WHERE mt5_order_ticket = $1
       OR (broker_response_json ->> 'mt5_position_ticket')::BIGINT = $1
    ORDER BY id DESC
    LIMIT 1
  `;
  const result = await exec(client).query(sql, [positionTicket]);
  return result.rows[0]?.setup_id || null;
};

const upsertTradePosition = async (client, payload) => {
  const sql = `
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
      stop_loss = EXCLUDED.stop_loss,
      take_profit = EXCLUDED.take_profit,
      current_profit = EXCLUDED.current_profit,
      last_synced_at = NOW(),
      position_status = EXCLUDED.position_status,
      raw_position_json = EXCLUDED.raw_position_json,
      updated_at = NOW()
    RETURNING *
  `;
  const params = [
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
    payload.rawPositionJson,
  ];
  const result = await exec(client).query(sql, params);
  return result.rows[0];
};

const getTradePositionByTicket = async (client, ticket) => {
  const sql = 'SELECT * FROM trade_positions WHERE mt5_position_ticket = $1';
  const result = await exec(client).query(sql, [ticket]);
  return result.rows[0] || null;
};

const getOpenTradePositions = async (client) => {
  const sql = `
    SELECT *
    FROM trade_positions
    WHERE position_status = 'open'
    ORDER BY opened_at DESC
  `;
  const result = await exec(client).query(sql);
  return result.rows;
};

const getClosedTrades = async (client, limit = 100) => {
  const sql = `
    SELECT
      tc.*,
      tp.symbol,
      tp.side,
      tp.volume,
      ts.timeframe,
      ts.strategy_id
    FROM trade_closures tc
    JOIN trade_positions tp ON tp.id = tc.position_id
    LEFT JOIN trade_setups ts ON ts.id = tp.setup_id
    ORDER BY tc.closed_at DESC
    LIMIT $1
  `;
  const result = await exec(client).query(sql, [limit]);
  return result.rows;
};

const insertTradeClosure = async (client, payload) => {
  const sql = `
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
  `;
  const params = [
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
    payload.rawClosureJson,
  ];
  const result = await exec(client).query(sql, params);
  return result.rows[0];
};

const markTradePositionClosed = async (client, positionId) => {
  const sql = `
    UPDATE trade_positions
    SET position_status = 'closed', updated_at = NOW(), last_synced_at = NOW()
    WHERE id = $1
    RETURNING *
  `;
  const result = await exec(client).query(sql, [positionId]);
  return result.rows[0];
};

const insertAccountSnapshot = async (client, payload) => {
  const sql = `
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
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,NOW()
    )
    RETURNING *
  `;
  const params = [
    payload.accountLogin,
    payload.balance,
    payload.equity,
    payload.margin,
    payload.freeMargin,
    payload.profit,
    payload.drawdownPercent,
    payload.snapshotTime,
  ];
  const result = await exec(client).query(sql, params);
  return result.rows[0];
};

const getAccountSnapshots = async (client, limit = 200) => {
  const sql = `
    SELECT *
    FROM account_snapshots
    ORDER BY snapshot_time DESC
    LIMIT $1
  `;
  const result = await exec(client).query(sql, [limit]);
  return result.rows;
};

const getTodaysTradeCount = async (client, start, end) => {
  const sql = `
    SELECT COUNT(*)::INT AS count
    FROM trade_orders
    WHERE submitted_at >= $1
      AND submitted_at <= $2
      AND order_status = 'submitted'
  `;
  const result = await exec(client).query(sql, [start, end]);
  return result.rows[0]?.count || 0;
};

const getTodaysClosureStats = async (client, start, end) => {
  const sql = `
    SELECT pnl_amount, outcome, closed_at
    FROM trade_closures
    WHERE closed_at >= $1
      AND closed_at <= $2
    ORDER BY closed_at DESC
  `;
  const result = await exec(client).query(sql, [start, end]);
  return result.rows;
};

const insertSystemLog = async (client, payload) => {
  const sql = `
    INSERT INTO system_logs (
      service_name,
      level,
      message,
      metadata_json,
      created_at
    ) VALUES ($1,$2,$3,$4,NOW())
    RETURNING *
  `;
  const params = [payload.serviceName, payload.level, payload.message, payload.metadataJson];
  const result = await exec(client).query(sql, params);
  return result.rows[0];
};

module.exports = {
  getActiveWatchedSymbols,
  insertTradeSetup,
  updateTradeSetup,
  getTradeSetupById,
  findTradeSetupByFingerprint,
  countRecentAiCalls,
  hasRecentAiReview,
  insertAiDecisionLog,
  countSubmittedOrdersForSetup,
  insertTradeOrder,
  updateTradeOrder,
  resolveSetupIdByPositionTicket,
  upsertTradePosition,
  getTradePositionByTicket,
  getOpenTradePositions,
  getClosedTrades,
  insertTradeClosure,
  markTradePositionClosed,
  insertAccountSnapshot,
  getAccountSnapshots,
  getTodaysTradeCount,
  getTodaysClosureStats,
  insertSystemLog,
};
