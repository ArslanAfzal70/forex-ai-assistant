const env = require('../../config/env');
const logger = require('../../utils/logger');
const { serviceNames } = require('../../utils/enums');

const sendMessage = async (text) => {
  if (!env.telegramEnabled || !env.telegramBotToken || !env.telegramChatId) {
    return { skipped: true, reason: 'telegram_disabled_or_unconfigured' };
  }

  try {
    const response = await fetch(`https://api.telegram.org/bot${env.telegramBotToken}/sendMessage`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        chat_id: env.telegramChatId,
        text,
      }),
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      const payload = await response.text();
      logger.error('Telegram request failed', { payload });
      return { skipped: false, success: false };
    }

    return { skipped: false, success: true };
  } catch (error) {
    logger.error('Telegram send failed', { error: error.message, service: serviceNames.TELEGRAM });
    return { skipped: false, success: false };
  }
};

const formatTradeExecuted = ({ setup, aiDecision }) => {
  const confidence = aiDecision?.confidenceScore ?? 'n/a';
  const side = String(setup.market_direction || setup.marketDirection || '').toLowerCase() === 'bullish' ? 'BUY' : 'SELL';
  return [
    `DEMO ${side} EXECUTED`,
    'Strategy: trend_pullback_v1',
    `Symbol: ${setup.symbol}`,
    `TF: ${setup.timeframe}`,
    `Entry: ${Number(setup.entry_price || setup.entryPrice).toFixed(5)}`,
    `SL: ${Number(setup.stop_loss || setup.stopLoss).toFixed(5)}`,
    `TP: ${Number(setup.take_profit || setup.takeProfit).toFixed(5)}`,
    `RR: ${Number(setup.risk_reward_ratio || setup.riskRewardRatio).toFixed(2)}`,
    `Confidence: ${confidence}`,
    `Setup ID: ${setup.id}`,
    `Reason: ${setup.setup_reason || setup.setupReason}`,
  ].join('\n');
};

const formatTradeClosed = ({ symbol, outcome, pnlAmount, realizedRiskReward, closedAt }) => [
  'TRADE CLOSED',
  `Symbol: ${symbol}`,
  `Outcome: ${String(outcome).toUpperCase()}`,
  `PnL: ${Number(pnlAmount).toFixed(2)}`,
  `Realized RR: ${Number(realizedRiskReward || 0).toFixed(2)}`,
  `Closed At: ${closedAt}`,
].join('\n');

module.exports = {
  sendMessage,
  formatTradeExecuted,
  formatTradeClosed,
};
