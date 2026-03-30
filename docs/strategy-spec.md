# Strategy Spec

## `trend_pullback_v1`

Inputs:
- timeframes: `M5`, `M15`, `H1`
- minimum completed candles: `250`
- EMA20
- EMA50
- ATR14
- RSI14 diagnostics only

Rules:
- bullish trend: `EMA20 > EMA50`, higher swing high, higher swing low, latest completed close above EMA20
- bearish trend: `EMA20 < EMA50`, lower swing high, lower swing low, latest completed close below EMA20
- swing structure uses a 2-left / 2-right fractal
- pullback zone checks EMA20 buffer and most recent structure zone buffer
- confirmation candle must be engulfing, rejection wick, or strong close-through candle
- entry uses current ask for buys and current bid for sells after the confirmation candle closes
- stop loss uses confirmation/swing structure plus ATR buffer
- take profit uses `max(MIN_RISK_REWARD_RATIO, TARGET_RISK_REWARD_RATIO)`
- nearby opposing structure marks the setup borderline instead of auto-rejecting
- setup expires by candle age or if price drifts too far from the ideal zone
- risk sizing is fixed-fractional in Node and normalized to symbol volume step before clamp/reject checks
