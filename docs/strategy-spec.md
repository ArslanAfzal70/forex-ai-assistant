# Strategy Spec

## `trend_pullback_v1`

Inputs:
- timeframe: `M5`, `M15`, `H1`
- minimum candles: `250` completed candles
- EMA20
- EMA50
- ATR14
- RSI14 diagnostics

Rules implemented:
- bullish trend: EMA20 > EMA50, higher swing high, higher swing low, latest completed close > EMA20
- bearish trend: EMA20 < EMA50, lower swing high, lower swing low, latest completed close < EMA20
- swing highs/lows use a 2-left / 2-right fractal
- pullback zone checks EMA20 buffer and most recent swing structure buffer
- confirmation candle checks engulfing, rejection wick, or strong body breakout
- stop loss uses confirmation/swing structure plus ATR buffer
- take profit uses `max(MIN_RISK_REWARD_RATIO, TARGET_RISK_REWARD_RATIO)`
- nearby opposing structure marks the setup borderline instead of auto-rejecting
- setup expiry uses `SETUP_EXPIRY_CANDLES`
