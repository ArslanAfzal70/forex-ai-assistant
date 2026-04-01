const env = require('../../../config/env');
const repository = require('../../../db/queries/repository');
const { learningRunStatuses, registryStatuses } = require('../../../utils/enums');
const { average, sigmoid } = require('../../../utils/math');
const registry = require('../registry');

const FEATURE_KEYS = [
  'borderline',
  'risk_reward_ratio',
  'spread_points',
  'atr_points',
  'trend_strength_score',
  'effective_tp_room_points',
  'effective_risk_reward_ratio',
  'pullback_touch_age_candles',
  'ema_distance_points',
  'atr_percentile',
  'spread_percentile',
  'candle_body_points',
  'candle_upper_wick_points',
  'candle_lower_wick_points',
  'candle_range_points',
  'pullback_depth_points',
  'entry_distance_points',
  'stop_loss_points',
  'take_profit_points',
  'distance_to_support_points',
  'distance_to_resistance_points',
  'distance_to_last_swing_low_points',
  'distance_to_last_swing_high_points',
  'swing_structure_score',
  'momentum_score',
  'confirmation_strength_score',
  'entry_quality_score',
  'confluence_score',
  'rule_pass_count',
  'borderline_flag_count',
  'ai_confidence_score',
  'account_drawdown_at_detection',
];

const categoricalFeatures = (row) => ({
  trend_is_bullish: row.trend_direction === 'bullish' ? 1 : 0,
  session_london: row.session_name === 'london' ? 1 : 0,
  session_newyork: row.session_name === 'newyork' ? 1 : 0,
  nearby_news_risk: row.nearby_news_risk ? 1 : 0,
  zone_touch_detected: row.zone_touch_detected ? 1 : 0,
  nearby_structure_limits_tp: row.nearby_structure_limits_tp ? 1 : 0,
  confirmation_strong: row.confirmation_quality === 'strong' ? 1 : 0,
  confirmation_moderate: row.confirmation_quality === 'moderate' ? 1 : 0,
  confirmation_weak: row.confirmation_quality === 'weak' ? 1 : 0,
});

const toFeatureVector = (row) => {
  const numeric = FEATURE_KEYS.map((key) => Number(row[key] || 0));
  return [...numeric, ...Object.values(categoricalFeatures(row))];
};

const trainLogisticRegression = (rows) => {
  const featureNames = [...FEATURE_KEYS, ...Object.keys(categoricalFeatures({}))];
  const vectors = rows.map(toFeatureVector);
  const labels = rows.map((row) => row.outcome === 'win' ? 1 : 0);
  const means = featureNames.map((_, index) => average(vectors.map((vector) => vector[index])));
  const stds = featureNames.map((_, index) => {
    const variance = average(vectors.map((vector) => (vector[index] - means[index]) ** 2));
    return Math.sqrt(variance) || 1;
  });
  const normalized = vectors.map((vector) => vector.map((value, index) => (value - means[index]) / stds[index]));

  const weights = new Array(featureNames.length).fill(0);
  let bias = 0;
  const learningRate = 0.05;
  const iterations = 800;

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const gradients = new Array(weights.length).fill(0);
    let biasGradient = 0;
    for (let rowIndex = 0; rowIndex < normalized.length; rowIndex += 1) {
      const vector = normalized[rowIndex];
      const linear = vector.reduce((sum, value, index) => sum + (value * weights[index]), bias);
      const prediction = sigmoid(linear);
      const error = prediction - labels[rowIndex];
      for (let index = 0; index < vector.length; index += 1) {
        gradients[index] += error * vector[index];
      }
      biasGradient += error;
    }
    for (let index = 0; index < weights.length; index += 1) {
      weights[index] -= learningRate * (gradients[index] / normalized.length);
    }
    bias -= learningRate * (biasGradient / normalized.length);
  }

  return { featureNames, means, stds, weights, bias, threshold: 0.55 };
};

const trainCandidateModel = async () => {
  const strategy = await registry.getStrategy();
  const run = await repository.createLearningRun(null, {
    runType: 'train_candidate_model',
    strategyId: strategy?.id,
    status: learningRunStatuses.RUNNING,
  });

  try {
    const manifest = await registry.getLatestDatasetManifest();
    if (!manifest) {
      throw new Error('No dataset manifest available. Run buildTrainingDatasets first.');
    }
    const supervised = await registry.readJsonArtifact(manifest.artifacts.supervisedPath);
    if (supervised.rows.length < env.trainingMinClosedTrades) {
      throw new Error(`Not enough supervised samples to train a candidate model. Required ${env.trainingMinClosedTrades}.`);
    }

    const modelVersion = `model_${Date.now()}`;
    const artifact = {
      modelVersion,
      modelType: 'logistic_regression',
      trainingDatasetVersion: manifest.version,
      featureSchemaVersion: 'v1',
      trainedAt: new Date().toISOString(),
      sampleCount: supervised.rows.length,
      ...trainLogisticRegression(supervised.rows),
    };
    const artifactPath = await registry.writeJsonArtifact('models', `${modelVersion}.json`, artifact);

    await repository.insertModelRegistry(null, {
      strategyId: strategy?.id,
      modelVersion,
      modelType: artifact.modelType,
      trainingDatasetVersion: manifest.version,
      featureSchemaVersion: artifact.featureSchemaVersion,
      status: registryStatuses.CANDIDATE,
      metricsJson: { sampleCount: artifact.sampleCount },
      artifactPath,
      isActive: false,
    });

    await repository.completeLearningRun(null, run.id, {
      status: learningRunStatuses.COMPLETED,
      metricsJson: {
        modelVersion,
        trainingDatasetVersion: manifest.version,
        artifactPath,
        sampleCount: artifact.sampleCount,
      },
    });

    return { modelVersion, artifactPath, trainingDatasetVersion: manifest.version };
  } catch (error) {
    await repository.completeLearningRun(null, run.id, {
      status: learningRunStatuses.FAILED,
      notes: error.message,
    });
    throw error;
  }
};

module.exports = {
  FEATURE_KEYS,
  toFeatureVector,
  trainCandidateModel,
};
