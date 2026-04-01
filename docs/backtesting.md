# Backtesting

## Purpose

The backtesting module replays historical candles bar by bar using the current live `trend_pullback_v1` strategy, the current rules engine, and the current risk engine.

It is designed for:
- strategy testing
- rejection diagnosis
- parameter comparison
- rule refinement
- regression checks after logic changes

Backtest results are written only to JSON files under `training-artifacts/backtests`.

It does not write results to PostgreSQL.

## What It Reuses

The backtest runner reuses live logic from:
- `backend/src/modules/strategies/trendPullbackV1.strategy.js`
- `backend/src/modules/rules/rules.engine.js`
- `backend/src/modules/risk/risk.service.js`
- `backend/src/modules/mt5/mt5.client.js`

It does not use the live DB persistence path from `signals.service`.

## Historical Data

Historical candles are fetched through the existing MT5 Python service using the ranged candle endpoint:
- `/market/candles?symbol=...&timeframe=...&from=...&to=...`

The backtester also fetches M5 candles for trade simulation and exit tracking, even when the evaluated timeframe is M15 or H1.

## No-Lookahead Rule

At each replay step:
- only candles up to the current completed candle are visible to the strategy
- the current open candle is represented as a synthetic placeholder and is excluded from signal logic
- future candles are used only after a trade has been simulated and only for exit progression

## Modes

### strict_production
- simulates trades only for `validated` setups that pass the final execution gate

### diagnostic
- records all evaluated setups
- still simulates trades only for production-grade execution-ready setups

### research
- records all evaluated setups
- can optionally simulate selected borderline setups when `--research-allow-borderline=true`
- this mode is intentionally separate from production assumptions

## Output Structure

Backtest artifacts are saved under:

```text
training-artifacts/
  backtests/
    summary.json
    setups.json
    trades.json
```

Every new backtest run clears the previous backtest JSON artifacts first.
The directory always contains only the latest run by default.

Default output writes only:
- `summary.json`
- `setups.json`
- `trades.json`

`summary.json` includes:
- run metadata
- date range
- markets summary
- full config snapshot
- counts summary
- metrics summary
- rejection breakdown
- borderline breakdown

## Verbose Output

Verbose output is controlled by:
- env: `BACKTEST_OUTPUT_VERBOSE=true|false`
- optional CLI override: `--verbose-output=true|false`

Default behavior:
- `false`: compact three-file output only
- `true`: additionally writes split helper files in the same `training-artifacts/backtests` folder:
  - `run_manifest.json`
  - `config_snapshot.json`
  - `metrics.json`
  - `rejection_breakdown.json`
  - `borderline_breakdown.json`

Verbose output still replaces the previous verbose files on each new run.

## Run Examples

One symbol, one timeframe, diagnostic mode:

```bash
npm run backtest -- --symbols=XAUUSD --timeframes=M15 --from=2026-03-01T00:00:00Z --to=2026-03-15T23:59:59Z --mode=diagnostic
```

Full configured watchlist in strict production mode:

```bash
npm run backtest -- --from=2026-03-01T00:00:00Z --to=2026-03-31T23:59:59Z --mode=strict_production
```

Parameter experiment:

```bash
npm run backtest -- --symbols=EURUSD --timeframes=M15 --from=2026-03-01T00:00:00Z --to=2026-03-31T23:59:59Z --mode=diagnostic --param.maxEntryDistancePoints=40 --param.pullbackConfirmationWindowCandles=4 --label=eurusd-m15-experiment
```

Research mode with borderline simulation enabled:

```bash
npm run backtest -- --symbols=XAUUSD --timeframes=M5 --from=2026-03-01T00:00:00Z --to=2026-03-10T23:59:59Z --mode=research --research-allow-borderline=true --label=xau-research
```

Verbose output for one run:

```bash
npm run backtest -- --symbols=XAUUSD --timeframes=M15 --from=2026-03-01T00:00:00Z --to=2026-03-15T23:59:59Z --mode=diagnostic --verbose-output=true
```

## Supported CLI Options

- `--symbols=EURUSD,XAUUSD`
- `--timeframes=M5,M15,H1`
- `--from=<ISO timestamp>`
- `--to=<ISO timestamp>`
- `--mode=strict_production|diagnostic|research`
- `--max-bars=<integer>`
- `--initial-balance=<number>`
- `--slippage-points=<number>`
- `--spread-points=<number>`
- `--research-allow-borderline=true|false`
- `--verbose-output=true|false`
- `--label=<free text label>`
- `--param.<name>=<value>` for parameter override experiments

## Current Limitations

- Trade exit simulation uses M5 execution bars for all symbols.
- Historical spread is not available from MT5 candle history, so the backtester uses the current symbol spread unless a spread override is supplied.
- AI is not part of backtest decision-making.
- Backtest results are JSON artifacts only and are not queryable through PostgreSQL.
