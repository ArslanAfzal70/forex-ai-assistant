const env = require('../../config/env');
const logger = require('../../utils/logger');

const sendMessage = async (text) => {
  if (!env.telegramEnabled || !env.telegramBotToken || !env.telegramChatId) {
    return { skipped: true, reason: 'telegram_disabled_or_unconfigured' };
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${env.telegramBotToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: env.telegramChatId, text }),
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      logger.error('Telegram request failed', { status: response.status, body: await response.text() });
      return { skipped: false, success: false };
    }

    return { skipped: false, success: true };
  } catch (error) {
    logger.error('Telegram send failed', { error: error.message });
    return { skipped: false, success: false };
  }
};

const toReasonCodes = (reasons = []) => reasons.map((reason) => typeof reason === 'string' ? reason : reason.code).filter(Boolean);

const formatSetupDetected = ({ setup, borderlineFlags = [], riskPlan, aiDecision }) => [
  `SETUP ${String(setup.status).toUpperCase()}`,
  `Symbol: ${setup.symbol}`,
  `TF: ${setup.timeframe}`,
  `Direction: ${setup.market_direction || setup.marketDirection}`,
  `RR: ${Number(setup.risk_reward_ratio || setup.riskRewardRatio || 0).toFixed(2)}`,
  `Lot: ${riskPlan?.lotSize || 'n/a'}`,
  `Setup ID: ${setup.id}`,
  `AI: ${aiDecision?.called ? `${aiDecision.passed ? 'passed' : 'blocked'} (${aiDecision.reason || aiDecision.summary || 'reviewed'})` : `skipped (${aiDecision?.reason || 'rules_only'})`}`,
  `Borderline Flags: ${borderlineFlags.length ? toReasonCodes(borderlineFlags).join(', ') : 'none'}`,
].join('\n');

const formatRiskWarning = ({ symbol, timeframe, reasons }) => [
  'RISK WARNING',
  `Symbol: ${symbol}`,
  `TF: ${timeframe}`,
  `Reasons: ${toReasonCodes(reasons).join(', ')}`,
].join('\n');

const formatExecutionFailure = ({ setup, reason, brokerPayload }) => [
  'TRADE EXECUTION FAILED',
  `Symbol: ${setup.symbol}`,
  `TF: ${setup.timeframe}`,
  `Setup ID: ${setup.id}`,
  `Reason: ${reason}`,
  `Broker Payload: ${brokerPayload ? JSON.stringify(brokerPayload) : 'n/a'}`,
].join('\n');

const formatTradeExecuted = ({ setup, brokerResponse, aiDecision, riskPlan }) => [
  `DEMO ${String((setup.market_direction || setup.marketDirection) === 'bullish' ? 'BUY' : 'SELL')} EXECUTED`,
  `Symbol: ${setup.symbol}`,
  `TF: ${setup.timeframe}`,
  `Entry: ${Number(setup.entry_price || setup.entryPrice || 0).toFixed(5)}`,
  `SL: ${Number(setup.stop_loss || setup.stopLoss || 0).toFixed(5)}`,
  `TP: ${Number(setup.take_profit || setup.takeProfit || 0).toFixed(5)}`,
  `Lot: ${riskPlan?.lotSize || brokerResponse?.volume || 'n/a'}`,
  `Order Ticket: ${brokerResponse?.mt5_order_ticket || 'n/a'}`,
  `Position Ticket: ${brokerResponse?.mt5_position_ticket || 'n/a'}`,
  `AI Confidence: ${aiDecision?.confidenceScore ?? 'n/a'}`,
  `Setup ID: ${setup.id}`,
].join('\n');

const formatTradeClosed = ({ symbol, outcome, pnlAmount, realizedRiskReward, closedAt }) => [
  'TRADE CLOSED',
  `Symbol: ${symbol}`,
  `Outcome: ${String(outcome).toUpperCase()}`,
  `PnL: ${Number(pnlAmount || 0).toFixed(2)}`,
  `Realized RR: ${Number(realizedRiskReward || 0).toFixed(2)}`,
  `Closed At: ${closedAt}`,
].join('\n');

const formatDailySummary = ({ summary, topSymbols = [], rejections = [], aiStats = [] }) => [
  'DAILY SUMMARY',
  `Closed Trades: ${summary?.total_closed_trades || 0}`,
  `Wins: ${summary?.total_wins || 0}`,
  `Losses: ${summary?.total_losses || 0}`,
  `Win Rate: ${summary?.win_rate_percent || 0}%`,
  `Profit Factor: ${summary?.profit_factor || 0}`,
  `Expectancy: ${summary?.expectancy || 0}`,
  `Top Symbols: ${topSymbols.length ? topSymbols.slice(0, 3).map((row) => `${row.symbol} ${row.total_pnl}`).join(' | ') : 'none'}`,
  `Top Rejections: ${rejections.length ? rejections.slice(0, 3).map((row) => `${row.reason_code} ${row.total_count}`).join(' | ') : 'none'}`,
  `AI Summary: ${aiStats.length ? aiStats.map((row) => `${row.ai_gate_result}:${row.total_closed_trades}`).join(' | ') : 'none'}`,
].join('\n');

module.exports = {
  sendMessage,
  formatSetupDetected,
  formatRiskWarning,
  formatExecutionFailure,
  formatTradeExecuted,
  formatTradeClosed,
  formatDailySummary,
};
