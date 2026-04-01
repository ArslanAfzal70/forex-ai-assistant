const fs = require('fs/promises');
const path = require('path');

const ensureDir = async (targetPath) => {
  await fs.mkdir(targetPath, { recursive: true });
  return targetPath;
};

const writeJson = async (targetPath, payload) => {
  await ensureDir(path.dirname(targetPath));
  await fs.writeFile(targetPath, JSON.stringify(payload, null, 2));
  return targetPath;
};

const buildDefaultPaths = (runDir) => ({
  summaryPath: path.resolve(runDir, 'summary.json'),
  setupsPath: path.resolve(runDir, 'setups.json'),
  tradesPath: path.resolve(runDir, 'trades.json'),
});

const buildVerbosePaths = (runDir) => ({
  runManifestPath: path.resolve(runDir, 'run_manifest.json'),
  configSnapshotPath: path.resolve(runDir, 'config_snapshot.json'),
  metricsPath: path.resolve(runDir, 'metrics.json'),
  rejectionBreakdownPath: path.resolve(runDir, 'rejection_breakdown.json'),
  borderlineBreakdownPath: path.resolve(runDir, 'borderline_breakdown.json'),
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
  const runsDir = await ensureDir(path.resolve(artifactsRoot, 'runs'));
  await ensureDir(path.resolve(artifactsRoot, 'comparisons'));

  const runDir = await ensureDir(path.resolve(runsDir, runId));
  const defaultPaths = buildDefaultPaths(runDir);

  await Promise.all([
    writeJson(defaultPaths.summaryPath, summary),
    writeJson(defaultPaths.setupsPath, setups),
    writeJson(defaultPaths.tradesPath, trades),
  ]);

  let verbosePaths = {};
  let manifestWithPaths = null;

  if (verboseOutput) {
    verbosePaths = buildVerbosePaths(runDir);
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
    runDir,
    paths: {
      ...defaultPaths,
      ...verbosePaths,
    },
    manifest: manifestWithPaths,
  };
};

module.exports = {
  writeBacktestArtifacts,
};
