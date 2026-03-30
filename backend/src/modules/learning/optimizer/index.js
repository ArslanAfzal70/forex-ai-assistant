const repository = require('../../../db/queries/repository');
const { learningRunStatuses, registryStatuses } = require('../../../utils/enums');
const registry = require('../registry');

const grid = {
  minTrendStrength: [55, 60, 65],
  maxSpreadPoints: [20, 25, 30],
  minRiskRewardRatio: [1.5, 1.75, 2.0],
  minConfluenceScore: [45, 55, 65],
};

const evaluateParams = (rows, params) => {
  const selected = rows.filter((row) =>
    Number(row.trend_strength_score || 0) >= params.minTrendStrength &&
    Number(row.spread_points || 0) <= params.maxSpreadPoints &&
    Number(row.risk_reward_ratio || 0) >= params.minRiskRewardRatio &&
    Number(row.confluence_score || 0) >= params.minConfluenceScore);
  const pnl = selected.reduce((sum, row) => sum + Number(row.pnl_amount || 0), 0);
  const wins = selected.filter((row) => row.outcome === 'win').length;
  return {
    tradeCount: selected.length,
    winRatePercent: selected.length ? (wins / selected.length) * 100 : 0,
    expectancy: selected.length ? pnl / selected.length : 0,
    totalPnl: pnl,
  };
};

const optimizeParameters = async () => {
  const strategy = await registry.getStrategy();
  const run = await repository.createLearningRun(null, {
    runType: 'optimize_parameters',
    strategyId: strategy?.id,
    status: learningRunStatuses.RUNNING,
  });

  try {
    const manifest = await registry.getLatestDatasetManifest();
    if (!manifest) {
      throw new Error('No dataset manifest available for parameter optimization.');
    }
    const supervised = await registry.readJsonArtifact(manifest.artifacts.supervisedPath);
    let best = null;

    for (const minTrendStrength of grid.minTrendStrength) {
      for (const maxSpreadPoints of grid.maxSpreadPoints) {
        for (const minRiskRewardRatio of grid.minRiskRewardRatio) {
          for (const minConfluenceScore of grid.minConfluenceScore) {
            const params = { minTrendStrength, maxSpreadPoints, minRiskRewardRatio, minConfluenceScore };
            const metrics = evaluateParams(supervised.rows, params);
            if (!best || metrics.expectancy > best.metrics.expectancy) {
              best = { params, metrics };
            }
          }
        }
      }
    }

    const version = `params_${Date.now()}`;
    const artifactPath = await registry.writeJsonArtifact('parameter-sets', `${version}.json`, {
      parameterSetVersion: version,
      generatedAt: new Date().toISOString(),
      params: best.params,
      metrics: best.metrics,
      datasetVersion: manifest.version,
    });

    await repository.insertParameterRegistry(null, {
      strategyId: strategy?.id,
      parameterSetVersion: version,
      paramsJson: best.params,
      metricsJson: { ...best.metrics, artifactPath, datasetVersion: manifest.version },
      status: registryStatuses.CANDIDATE,
      isActive: false,
    });

    await repository.completeLearningRun(null, run.id, {
      status: learningRunStatuses.COMPLETED,
      metricsJson: { parameterSetVersion: version, ...best.metrics, artifactPath },
    });

    return { parameterSetVersion: version, ...best };
  } catch (error) {
    await repository.completeLearningRun(null, run.id, {
      status: learningRunStatuses.FAILED,
      notes: error.message,
    });
    throw error;
  }
};

module.exports = {
  optimizeParameters,
};
