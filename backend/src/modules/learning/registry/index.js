const fs = require('fs/promises');
const path = require('path');
const env = require('../../../config/env');
const repository = require('../../../db/queries/repository');

const ensureArtifactDir = async (subdir) => {
  const fullPath = path.resolve(env.trainingArtifactsRoot, subdir);
  await fs.mkdir(fullPath, { recursive: true });
  return fullPath;
};

const writeJsonArtifact = async (subdir, fileName, payload) => {
  const dir = await ensureArtifactDir(subdir);
  const fullPath = path.resolve(dir, fileName);
  await fs.writeFile(fullPath, JSON.stringify(payload, null, 2));
  return fullPath;
};

const readJsonArtifact = async (artifactPath) => JSON.parse(await fs.readFile(artifactPath, 'utf8'));

const getStrategy = async () => repository.getStrategyByCode(null, 'trend_pullback_v1');

const getLatestDatasetRun = async () => repository.getLatestCompletedLearningRun(null, 'build_training_dataset');

const getLatestDatasetManifest = async () => {
  const run = await getLatestDatasetRun();
  if (!run?.metrics_json?.manifestPath) {
    return null;
  }
  return readJsonArtifact(run.metrics_json.manifestPath);
};

const getActiveModelWithArtifact = async () => {
  const strategy = await getStrategy();
  if (!strategy) {
    return null;
  }
  const modelRow = await repository.getActiveModel(null, strategy.id);
  if (!modelRow?.artifact_path) {
    return null;
  }
  return {
    row: modelRow,
    artifact: await readJsonArtifact(modelRow.artifact_path),
  };
};

module.exports = {
  ensureArtifactDir,
  writeJsonArtifact,
  readJsonArtifact,
  getStrategy,
  getLatestDatasetRun,
  getLatestDatasetManifest,
  getActiveModelWithArtifact,
};
