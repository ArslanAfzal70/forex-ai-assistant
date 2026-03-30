# Learning Spec

The learning flow is offline-orchestrated and safe.

## Data Collection

The runtime stores:
- setups and rejected setups
- structured setup features
- rejection reasons
- market snapshots
- AI decisions
- orders, positions, closures, and outcome features
- account snapshots
- version tags for rules, parameter sets, models, prompts, and features

## Offline Jobs

- `buildTrainingDataset.job` exports reproducible supervised/rejection/session datasets.
- `trainCandidateModel.job` trains a deterministic logistic-regression baseline on stored structured data.
- `evaluateCandidateModel.job` compares candidate vs active baseline on holdout data.
- `optimizeParameters.job` searches candidate thresholds from historical labeled setups.
- `promoteCandidateModel.job` promotes only if guarded thresholds pass and promotion is enabled.

## Artifacts

Artifacts are written locally under `training-artifacts/`:
- `datasets/`
- `models/`
- `evaluations/`
- `parameter-sets/`
