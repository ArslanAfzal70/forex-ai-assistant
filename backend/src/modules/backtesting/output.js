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

const writeBacktestArtifacts = async ({ artifactsRoot, runId, manifest, configSnapshot, summary, metrics, setupsDetailed, tradesDetailed, rejectionBreakdown, borderlineBreakdown }) => {
  const runsDir = await ensureDir(path.resolve(artifactsRoot, 'runs'));
  const summariesDir = await ensureDir(path.resolve(artifactsRoot, 'summaries'));
  const detailedDir = await ensureDir(path.resolve(artifactsRoot, 'detailed'));
  await ensureDir(path.resolve(artifactsRoot, 'comparisons'));

  const runDir = await ensureDir(path.resolve(runsDir, runId));
  const paths = {
    runManifestPath: path.resolve(runDir, 'run_manifest.json'),
    configSnapshotPath: path.resolve(runDir, 'config_snapshot.json'),
    summaryPath: path.resolve(runDir, 'summary.json'),
    metricsPath: path.resolve(runDir, 'metrics.json'),
    setupsDetailedPath: path.resolve(runDir, 'setups_detailed.json'),
    tradesDetailedPath: path.resolve(runDir, 'trades_detailed.json'),
    rejectionBreakdownPath: path.resolve(runDir, 'rejection_breakdown.json'),
    borderlineBreakdownPath: path.resolve(runDir, 'borderline_breakdown.json'),
    summaryIndexPath: path.resolve(summariesDir, `${runId}.summary.json`),
    setupsIndexPath: path.resolve(detailedDir, `${runId}.setups.json`),
    tradesIndexPath: path.resolve(detailedDir, `${runId}.trades.json`),
  };

  const manifestWithPaths = {
    ...manifest,
    artifacts: {
      ...paths,
    },
  };

  await writeJson(paths.configSnapshotPath, configSnapshot);
  await writeJson(paths.summaryPath, summary);
  await writeJson(paths.metricsPath, metrics);
  await writeJson(paths.setupsDetailedPath, setupsDetailed);
  await writeJson(paths.tradesDetailedPath, tradesDetailed);
  await writeJson(paths.rejectionBreakdownPath, rejectionBreakdown);
  await writeJson(paths.borderlineBreakdownPath, borderlineBreakdown);
  await writeJson(paths.summaryIndexPath, summary);
  await writeJson(paths.setupsIndexPath, setupsDetailed);
  await writeJson(paths.tradesIndexPath, tradesDetailed);
  await writeJson(paths.runManifestPath, manifestWithPaths);

  return {
    runDir,
    paths,
    manifest: manifestWithPaths,
  };
};

module.exports = {
  writeBacktestArtifacts,
};
