const { getStrategy } = require('../strategies');
const riskService = require('../risk/risk.service');
const { evaluateRules, evaluateSetupFreshness, evaluateFinalExecutionGate } = require('../rules/rules.engine');
const { setupStatuses } = require('../../utils/enums');
const { roundTo, fromPoints } = require('../../utils/math');
const {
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
} = require('./simulator');
const {
  buildStrategyCandlesForReplay,
  upperBacktestStatus,
  createSignalEvents,
} = require('./utils');

const buildHistoricalSymbolInfo = ({ baseSymbolInfo, bid, spreadPoints }) => {
  const point = Number(baseSymbolInfo.point || 0.00001);
  const digits = Number(baseSymbolInfo.digits || 5);
  const spreadPrice = fromPoints(spreadPoints ?? baseSymbolInfo.spread ?? 0, point);
  return {
    ...baseSymbolInfo,
    bid: roundTo(Number(bid), digits),
    ask: roundTo(Number(bid) + spreadPrice, digits),
    spread: Number(spreadPoints ?? baseSymbolInfo.spread ?? 0),
    visible: true,
    select: true,
    trade_mode: Number(baseSymbolInfo.trade_mode),
  };
};

const buildBacktestSetupSnapshot = ({ watchedSymbol, candidate, status, strategyParameters }) => ({
  id: `backtest-${candidate.setupFingerprint || 'candidate'}`,
  symbol: watchedSymbol.symbol,
  timeframe: watchedSymbol.timeframe,
  status,
  market_direction: candidate.marketDirection,
  entry_price: candidate.entryPrice,
  stop_loss: candidate.stopLoss,
  take_profit: candidate.takeProfit,
  risk_reward_ratio: candidate.riskRewardRatio,
  spread_points: candidate.spreadPoints,
  atr_points: candidate.atrPoints,
  trend_strength_score: candidate.trendStrengthScore,
  confirmation_type: candidate.confirmationType,
  setup_reason: candidate.setupReason,
  context_json: {
    ...(candidate.contextJson || {}),
    parameters: strategyParameters,
  },
  expires_at: candidate.expiresAt,
});

const buildOrderPayload = ({ setup, symbolInfo, riskPlan }) => ({
  symbol: setup.symbol,
  side: setup.market_direction === 'bullish' ? 'buy' : 'sell',
  volume: riskPlan.lotSize,
  stop_loss: Number(setup.stop_loss),
  take_profit: Number(setup.take_profit),
  deviation_points: 20,
  magic_number: 900001,
  requestedEntry: setup.market_direction === 'bullish' ? Number(symbolInfo.ask) : Number(symbolInfo.bid),
});

const createSignalEventMap = (markets) => {
  const map = new Map();
  for (const market of markets) {
    const events = createSignalEvents({ candles: market.candles, timeframe: market.watchedSymbol.timeframe });
    for (const event of events) {
      const key = event.evaluationTime;
      if (!map.has(key)) {
        map.set(key, []);
      }
      map.get(key).push({ ...event, market });
    }
  }
  for (const events of map.values()) {
    events.sort((left, right) => left.market.watchedSymbol.priority - right.market.watchedSymbol.priority);
  }
  return map;
};

const createExecutionTimeline = (markets) => {
  const bySymbol = new Map();
  for (const market of markets) {
    if (bySymbol.has(market.watchedSymbol.symbol)) {
      continue;
    }
    const executionEvents = [];
    for (let index = 1; index < market.executionCandles.length; index += 1) {
      executionEvents.push({
        symbol: market.watchedSymbol.symbol,
        evaluationTime: new Date(market.executionCandles[index].time).toISOString(),
        closedExecutionCandle: market.executionCandles[index - 1],
        currentExecutionCandle: market.executionCandles[index],
      });
    }
    bySymbol.set(market.watchedSymbol.symbol, executionEvents);
  }

  const timelineMap = new Map();
  for (const events of bySymbol.values()) {
    for (const event of events) {
      if (!timelineMap.has(event.evaluationTime)) {
        timelineMap.set(event.evaluationTime, []);
      }
      timelineMap.get(event.evaluationTime).push(event);
    }
  }

  return Array.from(timelineMap.entries())
    .sort((left, right) => new Date(left[0]) - new Date(right[0]))
    .map(([evaluationTime, symbolEvents]) => ({ evaluationTime, symbolEvents }));
};

const createFinalGate = ({ setupSnapshot, account, riskPlan, freshness, duplicateOrderCount, orderPayload }) => evaluateFinalExecutionGate({
  setup: setupSnapshot,
  account,
  aiDecision: { called: false, passed: true, requiredForExecution: false, reason: 'backtest_ai_disabled' },
  riskPlan,
  duplicateOrderCount,
  orderPayload,
  isManual: true,
  freshness,
});

const buildStepRecord = ({ eventTime, watchedSymbol, ruleEvaluation, candidate, riskPlan, freshness, finalGate, executionReady, simulatedTrade, symbolInfo, researchOverride, hardRejects, borderlineFlags }) => ({
  symbol: watchedSymbol.symbol,
  timeframe: watchedSymbol.timeframe,
  priority: watchedSymbol.priority,
  replayTimestamp: eventTime,
  liveStatus: ruleEvaluation.status,
  backtestStatus: simulatedTrade
    ? 'EXECUTED'
    : (executionReady ? 'EXECUTION_READY' : upperBacktestStatus(ruleEvaluation.status)),
  researchOverride: Boolean(researchOverride),
  rulesVersion: watchedSymbol.active_rules_version,
  parameterSetVersion: candidate.parameterSetVersion || watchedSymbol.active_parameter_set_version,
  setupFingerprint: candidate.setupFingerprint || null,
  hardRejects,
  borderlineFlags,
  candidateValues: {
    trend: candidate.trendDirection || null,
    trendStrengthScore: candidate.trendStrengthScore ?? null,
    swingStructureScore: candidate.swingStructureScore ?? null,
    confirmationType: candidate.confirmationType ?? null,
    confirmationStrengthScore: candidate.confirmationStrengthScore ?? null,
    confirmationQuality: candidate.confirmationQuality ?? null,
    zoneTouchDetected: candidate.zoneTouchDetected ?? false,
    zoneTouchCandleIndex: candidate.zoneTouchCandleIndex ?? null,
    confirmationCandleIndex: candidate.confirmationCandleIndex ?? null,
    idealZonePrice: candidate.idealZonePrice ?? null,
    entry: candidate.entryPrice ?? null,
    stopLoss: candidate.stopLoss ?? null,
    takeProfit: candidate.takeProfit ?? null,
    rr: candidate.riskRewardRatio ?? null,
    effectiveRiskRewardRatio: candidate.effectiveRiskRewardRatio ?? null,
    atrPoints: candidate.atrPoints ?? null,
    spreadPoints: candidate.spreadPoints ?? null,
    entryDistancePoints: candidate.entryDistancePoints ?? null,
    stopLossPoints: candidate.stopLossPoints ?? null,
    distanceToSupportPoints: candidate.distanceToSupportPoints ?? null,
    distanceToResistancePoints: candidate.distanceToResistancePoints ?? null,
    effectiveTpRoomPoints: candidate.effectiveTpRoomPoints ?? null,
    trendBiasQuality: candidate.trendBiasQuality ?? null,
    pullbackQuality: candidate.pullbackQuality ?? null,
    rrQualification: candidate.rrQualification ?? null,
    minimumRiskRewardPlausible: candidate.minimumRiskRewardPlausible ?? null,
    entryDistanceGrade: candidate.entryDistanceGrade ?? null,
  },
  trendInfo: candidate.contextJson?.structure || null,
  confirmationInfo: candidate.contextJson?.confirmation || null,
  pullbackInfo: candidate.contextJson?.pullback || null,
  pricingInfo: candidate.contextJson?.pricing || null,
  qualityInfo: candidate.contextJson?.quality || null,
  debugInfo: candidate.contextJson?.debug || null,
  riskPlanSummary: riskPlan,
  freshness,
  executionGate: finalGate,
  executionReady,
  symbolInfo: {
    bid: symbolInfo.bid,
    ask: symbolInfo.ask,
    spread: symbolInfo.spread,
    digits: symbolInfo.digits,
    point: symbolInfo.point,
  },
  candleWindow: {
    usedClosedCandleCount: candidate.candleCount ? candidate.candleCount - 1 : null,
    lastClosedCandleTime: candidate.contextJson?.candle?.latestCompleted?.time || null,
    confirmationCandleTime: candidate.confirmationAtCandleTime || null,
    zoneTouchedAtCandleTime: candidate.zoneTouchedAtCandleTime || null,
  },
  simulation: simulatedTrade
    ? {
      executed: true,
      tradeId: simulatedTrade.id,
      openedAt: simulatedTrade.openedAt,
      entryPrice: simulatedTrade.entryPrice,
    }
    : {
      executed: false,
    },
});

const runReplayEngine = async ({ markets, config }) => {
  const strategy = getStrategy('trend_pullback_v1');
  const spreadPointsBySymbol = Object.fromEntries(markets.map((market) => [market.watchedSymbol.symbol, market.spreadPoints]));
  const symbolInfoBySymbol = Object.fromEntries(markets.map((market) => [market.watchedSymbol.symbol, market.baseSymbolInfo]));
  const simulator = createSimulatorState({
    initialBalance: config.initialBalance,
    slippagePoints: config.slippagePoints,
    symbolInfoBySymbol,
    spreadPointsBySymbol,
  });
  const signalEventMap = createSignalEventMap(markets);
  const timeline = createExecutionTimeline(markets);
  const stepRecords = [];
  const processedSignals = new Set();
  const finalTimesBySymbol = {};

  for (const { evaluationTime, symbolEvents } of timeline) {
    for (const symbolEvent of symbolEvents) {
      processClosedExecutionBar(simulator, {
        symbol: symbolEvent.symbol,
        candle: symbolEvent.closedExecutionCandle,
        evaluationTime,
      });
      setCurrentBid(simulator, symbolEvent.symbol, Number(symbolEvent.currentExecutionCandle.open));
      finalTimesBySymbol[symbolEvent.symbol] = evaluationTime;
    }

    const signalEvents = signalEventMap.get(evaluationTime) || [];
    for (const signalEvent of signalEvents) {
      const signalKey = `${signalEvent.market.watchedSymbol.symbol}|${signalEvent.market.watchedSymbol.timeframe}|${signalEvent.closedIndex}|${evaluationTime}`;
      if (processedSignals.has(signalKey)) {
        continue;
      }
      processedSignals.add(signalKey);

      const { market } = signalEvent;
      const currentBid = simulator.currentBidBySymbol[market.watchedSymbol.symbol];
      if (!Number.isFinite(currentBid)) {
        continue;
      }

      const symbolInfo = buildHistoricalSymbolInfo({
        baseSymbolInfo: market.baseSymbolInfo,
        bid: currentBid,
        spreadPoints: market.spreadPoints,
      });
      const candlesForStrategy = buildStrategyCandlesForReplay(market.candles, signalEvent.closedIndex, evaluationTime);
      const account = buildAccountSnapshot(simulator);
      const openPositions = getOpenPositionsForRules(simulator);
      const closureRows = getTodaysClosureRows(simulator, evaluationTime);
      const dailyTradeCount = getTodaysTradeCount(simulator, evaluationTime);

      const candidate = strategy({
        symbol: market.watchedSymbol.symbol,
        timeframe: market.watchedSymbol.timeframe,
        candles: candlesForStrategy,
        symbolInfo,
        parameters: market.strategyParameters,
      });
      candidate.spreadPoints = Number(symbolInfo.spread || 0);
      candidate.parameterSetVersion = market.parameterSetVersion;

      const riskPlan = candidate.valid
        ? riskService.calculateRiskPlan({ account, symbolInfo, candidate, dailyTradeCount })
        : { valid: false, errors: [] };

      const ruleEvaluation = evaluateRules({
        watchedSymbol: market.watchedSymbol,
        account,
        symbolInfo,
        openPositions,
        closureRows,
        candidate,
        riskPlan,
        dailyTradeCount,
        parameters: market.strategyParameters,
      });

      const hardRejects = ruleEvaluation.hardRejects || [];
      const borderlineFlags = ruleEvaluation.borderlineFlags || [];
      let freshness = { passed: false, reasons: [] };
      let finalGate = { passed: false, reasons: [] };
      let executionReady = false;
      let simulatedTrade = null;
      let researchOverride = false;

      if (candidate.valid && ['validated', 'borderline'].includes(ruleEvaluation.status)) {
        const setupStatusForGate = ruleEvaluation.status === 'validated' ? 'validated' : 'borderline';
        const setupSnapshot = buildBacktestSetupSnapshot({
          watchedSymbol: market.watchedSymbol,
          candidate,
          status: setupStatusForGate,
          strategyParameters: market.strategyParameters,
        });
        freshness = evaluateSetupFreshness({ setup: setupSnapshot, symbolInfo });

        if (ruleEvaluation.status === 'validated') {
          const orderPayload = buildOrderPayload({ setup: setupSnapshot, symbolInfo, riskPlan });
          finalGate = createFinalGate({
            setupSnapshot,
            account,
            riskPlan,
            freshness,
            duplicateOrderCount: countSubmittedOrdersForFingerprint(simulator, candidate.setupFingerprint),
            orderPayload,
          });
          executionReady = finalGate.passed;
        } else if (config.mode === 'research' && config.researchAllowBorderline) {
          const researchSnapshot = { ...setupSnapshot, status: 'validated' };
          const orderPayload = buildOrderPayload({ setup: researchSnapshot, symbolInfo, riskPlan });
          finalGate = createFinalGate({
            setupSnapshot: researchSnapshot,
            account,
            riskPlan,
            freshness,
            duplicateOrderCount: countSubmittedOrdersForFingerprint(simulator, candidate.setupFingerprint),
            orderPayload,
          });
          executionReady = finalGate.passed;
          researchOverride = finalGate.passed;
        }

        const shouldExecute = executionReady && (
          config.mode === 'strict_production'
          || config.mode === 'diagnostic'
          || (config.mode === 'research' && (ruleEvaluation.status === 'validated' || config.researchAllowBorderline))
        );

        if (shouldExecute) {
          simulatedTrade = executeTrade(simulator, {
            setupFingerprint: candidate.setupFingerprint,
            symbol: market.watchedSymbol.symbol,
            timeframe: market.watchedSymbol.timeframe,
            side: candidate.side,
            bidOpen: currentBid,
            stopLoss: candidate.stopLoss,
            takeProfit: candidate.takeProfit,
            lotSize: riskPlan.lotSize,
            riskAmount: riskPlan.riskAmount,
            requiredMargin: riskPlan.requiredMargin,
            fillTime: evaluationTime,
            signalTime: evaluationTime,
            session: ruleEvaluation.session,
            parameterSetVersion: market.parameterSetVersion,
            rulesVersion: market.watchedSymbol.active_rules_version,
            signalStatus: ruleEvaluation.status,
            tradeMode: config.mode,
          });
        }
      }

      stepRecords.push(buildStepRecord({
        eventTime: evaluationTime,
        watchedSymbol: market.watchedSymbol,
        ruleEvaluation,
        candidate,
        riskPlan,
        freshness,
        finalGate,
        executionReady,
        simulatedTrade,
        symbolInfo,
        researchOverride,
        hardRejects,
        borderlineFlags,
      }));
    }
  }

  const finalClosedTrades = finalizeOpenTradesAtEnd(simulator, finalTimesBySymbol);
  return {
    steps: stepRecords,
    trades: [...simulator.closedTrades, ...simulator.openTrades.map((trade) => ({ ...trade, status: 'OPEN' }))],
    endingBalance: simulator.balance,
    openTradesAtEnd: simulator.openTrades,
    finalClosedTrades,
  };
};

module.exports = {
  runReplayEngine,
};



