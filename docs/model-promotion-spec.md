# Model Promotion Spec

Promotion is controlled and rollback-friendly.

## Rules

A candidate model is promotable only if:
- `MODEL_PROMOTION_ENABLED=true`
- candidate metrics exist from offline evaluation
- sample size meets `PROMOTION_MIN_SAMPLE_SIZE`
- expectancy lift meets `PROMOTION_MIN_EXPECTANCY_LIFT_PERCENT`
- profit-factor lift meets `PROMOTION_MIN_PROFIT_FACTOR_LIFT`
- drawdown worsening stays within `PROMOTION_MAX_DRAWDOWN_WORSENING_PERCENT`

## Activation

Promotion does not happen inside the market scan loop.

The promotion flow:
1. mark current active model archived
2. activate the candidate in `model_registry`
3. update `strategies.active_model_version`
4. keep older model versions available for rollback

## Rollback

Rollback is supported by reactivating a prior registry version and updating the strategy’s active model version.
