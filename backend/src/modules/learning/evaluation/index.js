const repository = require('../../../db/queries/repository');
const { learningRunStatuses, registryStatuses } = require('../../../utils/enums');
const { sigmoid, roundTo } = require('../../../utils/math');
const registry = require('../registry');
const { toFeatureVector } = require('../training');

const scoreRow = (artifact, row) => {
  const vector = toFeatureVector(row).map((value, index) => (value - artifact.means[index]) / artifact.stds[index]);
  const linear = vector.reduce((sum, value, index) => sum + (value * artifact.weights[index]), artifact.bias);
  return sigmoid(linear);
};

const metricsFromRows = (rows, selectFn) => {
  const selected = rows.filter(selectFn);
  let cumulative = 0;
  let peak = 0;
  let maxDrawdown = 0;
  let losingStreak = 0;
  let maxLosingStreak = 0;
  let grossProfit = 0;
  let grossLoss = 0;

  for (const row of selected) {
    const pnl = Number(row.pnl_amount || 0);
    cumulative += pnl;
    peak = Math.max(peak, cumulative);
    maxDrawdown = Math.min(maxDrawdown, cumulative - peak);
    if (pnl > 0) {
      grossProfit += pnl;
      losingStreak = 0;
    } else if (pnl < 0) {
      grossLoss += Math.abs(pnl);
      losingStreak += 1;
      maxLosingStreak = Math.max(maxLosingStreak, losingStreak);
    }
  }

  const wins = selected.filter((row) => row.outcome === 'win').length;
  return {
    tradeCount: selected.length,
    winRatePercent: selected.length ? roundTo((wins / selected.length) * 100, 2) : 0,
    expectancy: selected.length ? roundTo(selected.reduce((sum, row) => sum + Number(row.pnl_amount || 0), 0) / selected.length, 4) : 0,
    profitFactor: grossLoss > 0 ? roundTo(grossProfit / grossLoss, 4) : (grossProfit > 0 ? 999 : 0),
    drawdownAmount: roundTo(Math.abs(maxDrawdown), 4),
    maxLosingStreak,
  };
};

const evaluateCandidateModel = async () => {
  const strategy = await registry.getStrategy();
  const run = await repository.createLearningRun(null, {
    runType: 'evaluate_candidate_model',
    strategyId: strategy?.id,
    status: learningRunStatuses.RUNNING,
  });

  try {
    const candidateRow = await repository.getLatestEvaluatedCandidateModel(null, strategy.id);
    if (!candidateRow?.artifact_path) {
      throw new Error('No candidate model artifact is available for evaluation.');
    }
    const candidateArtifact = await registry.readJsonArtifact(candidateRow.artifact_path);
    const manifest = await registry.getLatestDatasetManifest();
    const supervised = await registry.readJsonArtifact(manifest.artifacts.supervisedPath);
    const sortedRows = [...supervised.rows].sort((left, right) => new Date(left.detected_at) - new Date(right.detected_at));
    const holdoutStartIndex = Math.max(1, Math.floor(sortedRows.length * 0.8));
    const holdoutRows = sortedRows.slice(holdoutStartIndex);

    const activeModel = await registry.getActiveModelWithArtifact();
    const candidateMetrics = metricsFromRows(holdoutRows, (row) => scoreRow(candidateArtifact, row) >= candidateArtifact.threshold);
    const baselineMetrics = activeModel
      ? metricsFromRows(holdoutRows, (row) => scoreRow(activeModel.artifact, row) >= activeModel.artifact.threshold)
      : metricsFromRows(holdoutRows, () => true);

    const evaluation = {
      evaluatedAt: new Date().toISOString(),
      holdoutSampleCount: holdoutRows.length,
      candidateVersion: candidateArtifact.modelVersion,
      baselineVersion: activeModel?.row.model_version || 'rules_only',
      candidateMetrics,
      baselineMetrics,
    };
    const artifactPath = await registry.writeJsonArtifact('evaluations', `${candidateArtifact.modelVersion}.json`, evaluation);

    await repository.updateModelRegistry(null, candidateArtifact.modelVersion, {
      status: registryStatuses.EVALUATED,
      metricsJson: { ...evaluation, evaluationArtifactPath: artifactPath },
    });

    await repository.completeLearningRun(null, run.id, {
      status: learningRunStatuses.COMPLETED,
      metricsJson: { ...evaluation, evaluationArtifactPath: artifactPath },
    });

    return evaluation;
  } catch (error) {
    await repository.completeLearningRun(null, run.id, {
      status: learningRunStatuses.FAILED,
      notes: error.message,
    });
    throw error;
  }
};

module.exports = {
  evaluateCandidateModel,
};
