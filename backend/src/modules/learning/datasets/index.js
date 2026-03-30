const env = require('../../../config/env');
const analyticsQueries = require('../../../db/queries/analytics');
const repository = require('../../../db/queries/repository');
const { learningRunStatuses } = require('../../../utils/enums');
const { utcDateKey } = require('../../../utils/time');
const registry = require('../registry');

const buildDatasetVersion = () => env.trainingDatasetVersion === 'auto'
  ? `ds_${utcDateKey().replace(/-/g, '')}_${Date.now()}`
  : env.trainingDatasetVersion;

const buildTrainingDatasets = async () => {
  const strategy = await registry.getStrategy();
  const run = await repository.createLearningRun(null, {
    runType: 'build_training_dataset',
    strategyId: strategy?.id,
    status: learningRunStatuses.RUNNING,
  });

  try {
    const [supervisedRows, rejectionRows, symbolSessionRows] = await Promise.all([
      analyticsQueries.getTrainingDatasetRows(),
      analyticsQueries.getRejectionDatasetRows(),
      analyticsQueries.getSymbolSessionMetrics(),
    ]);

    const datasetVersion = buildDatasetVersion();
    const supervisedPath = await registry.writeJsonArtifact('datasets', `${datasetVersion}.supervised.json`, {
      version: datasetVersion,
      generatedAt: new Date().toISOString(),
      rows: supervisedRows,
    });
    const rejectionPath = await registry.writeJsonArtifact('datasets', `${datasetVersion}.rejections.json`, {
      version: datasetVersion,
      generatedAt: new Date().toISOString(),
      rows: rejectionRows,
    });
    const symbolSessionPath = await registry.writeJsonArtifact('datasets', `${datasetVersion}.symbol-session.json`, {
      version: datasetVersion,
      generatedAt: new Date().toISOString(),
      rows: symbolSessionRows,
    });
    const manifest = {
      version: datasetVersion,
      generatedAt: new Date().toISOString(),
      strategyCode: 'trend_pullback_v1',
      sampleCounts: {
        supervised: supervisedRows.length,
        rejections: rejectionRows.length,
        symbolSession: symbolSessionRows.length,
      },
      artifacts: {
        supervisedPath,
        rejectionPath,
        symbolSessionPath,
      },
    };
    const manifestPath = await registry.writeJsonArtifact('datasets', `${datasetVersion}.manifest.json`, manifest);

    await repository.completeLearningRun(null, run.id, {
      status: learningRunStatuses.COMPLETED,
      metricsJson: {
        datasetVersion,
        manifestPath,
        supervisedPath,
        rejectionPath,
        symbolSessionPath,
        sampleCounts: manifest.sampleCounts,
      },
    });

    return { ...manifest, manifestPath };
  } catch (error) {
    await repository.completeLearningRun(null, run.id, {
      status: learningRunStatuses.FAILED,
      notes: error.message,
    });
    throw error;
  }
};

module.exports = {
  buildTrainingDatasets,
};
