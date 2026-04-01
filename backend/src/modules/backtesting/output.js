const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

const ensureDir = async (targetPath) => {
  await fsp.mkdir(targetPath, { recursive: true });
  return targetPath;
};

const resetArtifactsRoot = async (artifactsRoot) => {
  await fsp.rm(artifactsRoot, { recursive: true, force: true });
  await ensureDir(artifactsRoot);
  return artifactsRoot;
};

const writeJson = async (targetPath, payload) => {
  await ensureDir(path.dirname(targetPath));
  await fsp.writeFile(targetPath, JSON.stringify(payload, null, 2));
  return targetPath;
};

const writeJsonArray = async (targetPath, items) => {
  await ensureDir(path.dirname(targetPath));
  await new Promise((resolve, reject) => {
    const stream = fs.createWriteStream(targetPath, { encoding: 'utf8' });
    stream.on('error', reject);
    stream.on('finish', resolve);
    stream.write('[\n');
    items.forEach((item, index) => {
      const prefix = index === 0 ? '' : ',\n';
      stream.write(prefix);
      stream.write(JSON.stringify(item, null, 2));
    });
    stream.write('\n]\n');
    stream.end();
  });
  return targetPath;
};

const buildDefaultPaths = (artifactsRoot) => ({
  summaryPath: path.resolve(artifactsRoot, 'summary.json'),
  setupsPath: path.resolve(artifactsRoot, 'setups.json'),
  tradesPath: path.resolve(artifactsRoot, 'trades.json'),
});

const buildVerbosePaths = (artifactsRoot) => ({
  runManifestPath: path.resolve(artifactsRoot, 'run_manifest.json'),
  configSnapshotPath: path.resolve(artifactsRoot, 'config_snapshot.json'),
  metricsPath: path.resolve(artifactsRoot, 'metrics.json'),
  rejectionBreakdownPath: path.resolve(artifactsRoot, 'rejection_breakdown.json'),
  borderlineBreakdownPath: path.resolve(artifactsRoot, 'borderline_breakdown.json'),
});

const writeBacktestArtifacts = async ({
  artifactsRoot,
  runId,
  verboseOutput = false,
  summary,
  setups,
  trades,
  manifest,
  configSnapshot,
  metrics,
  rejectionBreakdown,
  borderlineBreakdown,
}) => {
  await resetArtifactsRoot(artifactsRoot);

  const defaultPaths = buildDefaultPaths(artifactsRoot);

  await Promise.all([
    writeJson(defaultPaths.summaryPath, summary),
    writeJsonArray(defaultPaths.setupsPath, setups),
    writeJsonArray(defaultPaths.tradesPath, trades),
  ]);

  let verbosePaths = {};
  let manifestWithPaths = null;

  if (verboseOutput) {
    verbosePaths = buildVerbosePaths(artifactsRoot);
    manifestWithPaths = {
      ...manifest,
      artifacts: {
        ...defaultPaths,
        ...verbosePaths,
      },
    };

    await Promise.all([
      writeJson(verbosePaths.runManifestPath, manifestWithPaths),
      writeJson(verbosePaths.configSnapshotPath, configSnapshot),
      writeJson(verbosePaths.metricsPath, metrics),
      writeJson(verbosePaths.rejectionBreakdownPath, rejectionBreakdown),
      writeJson(verbosePaths.borderlineBreakdownPath, borderlineBreakdown),
    ]);
  }

  return {
    runDir: artifactsRoot,
    paths: {
      ...defaultPaths,
      ...verbosePaths,
    },
    manifest: manifestWithPaths,
    runId,
  };
};

module.exports = {
  writeBacktestArtifacts,
};
