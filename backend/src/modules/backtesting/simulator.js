const { calculateMonetaryLossPerLotAtStop } = require('../risk/risk.service');
const { fromPoints, roundTo } = require('../../utils/math');
const { startOfUtcDay, endOfUtcDay } = require('../../utils/time');

const getSpreadPrice = (symbolInfo, spreadPoints) => fromPoints(spreadPoints ?? symbolInfo.spread ?? 0, symbolInfo.point);

const calculateSignedPnl = ({ entryPrice, exitPrice, side, lotSize, symbolInfo }) => {
  const priceDistance = Math.abs(Number(exitPrice) - Number(entryPrice));
  const perLot = calculateMonetaryLossPerLotAtStop({
    stopLossDistance: priceDistance,
    symbolInfo,
    entryPrice,
  });
  const direction = side === 'buy'
    ? Math.sign(Number(exitPrice) - Number(entryPrice))
    : Math.sign(Number(entryPrice) - Number(exitPrice));
  return roundTo(perLot * Number(lotSize || 0) * direction, 2);
};

const createSimulatorState = ({ initialBalance, slippagePoints, symbolInfoBySymbol, spreadPointsBySymbol }) => ({
  initialBalance: roundTo(initialBalance, 2),
  balance: roundTo(initialBalance, 2),
  slippagePoints: Number(slippagePoints || 0),
  symbolInfoBySymbol: { ...symbolInfoBySymbol },
  spreadPointsBySymbol: { ...spreadPointsBySymbol },
  currentBidBySymbol: {},
  openTrades: [],
  closedTrades: [],
  submittedTrades: [],
  submittedFingerprints: new Set(),
  nextTradeId: 1,
});

const setCurrentBid = (state, symbol, bid) => {
  state.currentBidBySymbol[symbol] = Number(bid);
};

const getOpenPositionsForRules = (state) => state.openTrades.map((trade) => ({
  symbol: trade.symbol,
  side: trade.side,
}));

const getTodaysClosureRows = (state, referenceTime) => {
  const start = startOfUtcDay(referenceTime).toISOString();
  const end = endOfUtcDay(referenceTime).toISOString();
  return state.closedTrades
    .filter((trade) => trade.closedAt >= start && trade.closedAt <= end)
    .sort((left, right) => new Date(right.closedAt) - new Date(left.closedAt))
    .map((trade) => ({
      pnl_amount: trade.pnlAmount,
      outcome: trade.outcome,
      closed_at: trade.closedAt,
    }));
};

const getTodaysTradeCount = (state, referenceTime) => {
  const start = startOfUtcDay(referenceTime).toISOString();
  const end = endOfUtcDay(referenceTime).toISOString();
  return state.submittedTrades.filter((trade) => trade.openedAt >= start && trade.openedAt <= end).length;
};

const markToMarketTrade = (state, trade) => {
  const symbolInfo = state.symbolInfoBySymbol[trade.symbol];
  const spreadPoints = state.spreadPointsBySymbol[trade.symbol] ?? symbolInfo.spread ?? 0;
  const spreadPrice = getSpreadPrice(symbolInfo, spreadPoints);
  const currentBid = state.currentBidBySymbol[trade.symbol] ?? trade.entryBid;
  const currentExitPrice = trade.side === 'buy' ? currentBid : currentBid + spreadPrice;
  return calculateSignedPnl({
    entryPrice: trade.entryPrice,
    exitPrice: currentExitPrice,
    side: trade.side,
    lotSize: trade.lotSize,
    symbolInfo,
  });
};

const buildAccountSnapshot = (state) => {
  const floatingProfit = roundTo(state.openTrades.reduce((sum, trade) => sum + markToMarketTrade(state, trade), 0), 2);
  const usedMargin = roundTo(state.openTrades.reduce((sum, trade) => sum + Number(trade.requiredMargin || 0), 0), 2);
  const equity = roundTo(state.balance + floatingProfit, 2);
  const freeMargin = roundTo(equity - usedMargin, 2);

  return {
    login: 'backtest',
    server: 'backtest',
    trade_mode: 'demo',
    balance: roundTo(state.balance, 2),
    equity,
    margin: usedMargin,
    free_margin: freeMargin,
    profit: floatingProfit,
    currency: 'USD',
  };
};

const countSubmittedOrdersForFingerprint = (state, setupFingerprint) => state.submittedFingerprints.has(setupFingerprint) ? 1 : 0;

const executeTrade = (state, payload) => {
  const symbolInfo = state.symbolInfoBySymbol[payload.symbol];
  const spreadPoints = state.spreadPointsBySymbol[payload.symbol] ?? symbolInfo.spread ?? 0;
  const spreadPrice = getSpreadPrice(symbolInfo, spreadPoints);
  const slippagePrice = fromPoints(state.slippagePoints, symbolInfo.point);
  const bidOpen = Number(payload.bidOpen);
  const entryPrice = payload.side === 'buy'
    ? roundTo(bidOpen + spreadPrice + slippagePrice, symbolInfo.digits)
    : roundTo(bidOpen - slippagePrice, symbolInfo.digits);

  const trade = {
    id: state.nextTradeId,
    setupFingerprint: payload.setupFingerprint,
    symbol: payload.symbol,
    timeframe: payload.timeframe,
    side: payload.side,
    openedAt: payload.fillTime,
    signalTime: payload.signalTime,
    session: payload.session,
    hourOfDay: new Date(payload.fillTime).getUTCHours(),
    entryBid: roundTo(bidOpen, symbolInfo.digits),
    entryPrice,
    stopLoss: Number(payload.stopLoss),
    takeProfit: Number(payload.takeProfit),
    lotSize: Number(payload.lotSize),
    riskAmount: Number(payload.riskAmount),
    requiredMargin: Number(payload.requiredMargin),
    spreadPoints,
    slippagePoints: state.slippagePoints,
    parameterSetVersion: payload.parameterSetVersion,
    rulesVersion: payload.rulesVersion,
    signalStatus: payload.signalStatus,
    tradeMode: payload.tradeMode,
    status: 'OPEN',
  };

  state.nextTradeId += 1;
  state.openTrades.push(trade);
  state.submittedTrades.push(trade);
  state.submittedFingerprints.add(payload.setupFingerprint);
  return trade;
};

const closeTrade = (state, trade, { exitPrice, exitTime, exitReason }) => {
  const symbolInfo = state.symbolInfoBySymbol[trade.symbol];
  const pnlAmount = calculateSignedPnl({
    entryPrice: trade.entryPrice,
    exitPrice,
    side: trade.side,
    lotSize: trade.lotSize,
    symbolInfo,
  });
  const realizedRiskReward = trade.riskAmount > 0 ? roundTo(pnlAmount / trade.riskAmount, 4) : 0;
  const outcome = pnlAmount > 0 ? 'win' : (pnlAmount < 0 ? 'loss' : 'breakeven');

  const closedTrade = {
    ...trade,
    status: 'CLOSED',
    closedAt: exitTime,
    exitPrice: roundTo(exitPrice, symbolInfo.digits),
    exitReason,
    pnlAmount,
    realizedRiskReward,
    outcome,
    barsHeld: 1 + Math.max(0, Math.round((new Date(exitTime).getTime() - new Date(trade.openedAt).getTime()) / 1000 / (trade.timeframe === 'H1' ? 3600 : trade.timeframe === 'M15' ? 900 : 300))),
  };

  state.balance = roundTo(state.balance + pnlAmount, 2);
  state.openTrades = state.openTrades.filter((item) => item.id !== trade.id);
  state.closedTrades.push(closedTrade);
  return closedTrade;
};

const processClosedExecutionBar = (state, { symbol, candle, evaluationTime }) => {
  const symbolInfo = state.symbolInfoBySymbol[symbol];
  const spreadPoints = state.spreadPointsBySymbol[symbol] ?? symbolInfo.spread ?? 0;
  const spreadPrice = getSpreadPrice(symbolInfo, spreadPoints);
  const closed = [];

  for (const trade of [...state.openTrades]) {
    if (trade.symbol !== symbol) {
      continue;
    }

    let stopHit = false;
    let takeProfitHit = false;
    if (trade.side === 'buy') {
      stopHit = Number(candle.low) <= Number(trade.stopLoss);
      takeProfitHit = Number(candle.high) >= Number(trade.takeProfit);
    } else {
      const askHigh = Number(candle.high) + spreadPrice;
      const askLow = Number(candle.low) + spreadPrice;
      stopHit = askHigh >= Number(trade.stopLoss);
      takeProfitHit = askLow <= Number(trade.takeProfit);
    }

    if (!stopHit && !takeProfitHit) {
      continue;
    }

    let exitPrice = trade.stopLoss;
    let exitReason = 'stop_loss';
    if (stopHit && takeProfitHit) {
      exitPrice = trade.stopLoss;
      exitReason = 'ambiguous_bar_stop_loss';
    } else if (takeProfitHit) {
      exitPrice = trade.takeProfit;
      exitReason = 'take_profit';
    }

    closed.push(closeTrade(state, trade, {
      exitPrice,
      exitTime: evaluationTime,
      exitReason,
    }));
  }

  return closed;
};

const finalizeOpenTradesAtEnd = (state, finalTimesBySymbol) => {
  const closed = [];
  for (const trade of [...state.openTrades]) {
    const symbolInfo = state.symbolInfoBySymbol[trade.symbol];
    const spreadPoints = state.spreadPointsBySymbol[trade.symbol] ?? symbolInfo.spread ?? 0;
    const spreadPrice = getSpreadPrice(symbolInfo, spreadPoints);
    const currentBid = state.currentBidBySymbol[trade.symbol] ?? trade.entryBid;
    const exitPrice = trade.side === 'buy' ? currentBid : currentBid + spreadPrice;
    closed.push(closeTrade(state, trade, {
      exitPrice,
      exitTime: finalTimesBySymbol[trade.symbol] || new Date().toISOString(),
      exitReason: 'end_of_data',
    }));
  }
  return closed;
};

module.exports = {
  createSimulatorState,
  setCurrentBid,
  getOpenPositionsForRules,
  getTodaysClosureRows,
  getTodaysTradeCount,
  buildAccountSnapshot,
  countSubmittedOrdersForFingerprint,
  executeTrade,
  processClosedExecutionBar,
  finalizeOpenTradesAtEnd,
};
