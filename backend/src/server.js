const env = require('./config/env');
const logger = require('./utils/logger');
const { createApp } = require('./app');
const { registerScanMarketsJob } = require('./jobs/scanMarkets.job');
const { registerSyncPositionsJob } = require('./jobs/syncPositions.job');
const { registerSyncHistoryJob } = require('./jobs/syncHistory.job');
const { registerSnapshotAccountJob } = require('./jobs/snapshotAccount.job');
const { registerSendDailySummaryJob } = require('./jobs/sendDailySummary.job');
const { registerBuildTrainingDatasetJob } = require('./jobs/buildTrainingDataset.job');
const { registerTrainCandidateModelJob } = require('./jobs/trainCandidateModel.job');
const { registerEvaluateCandidateModelJob } = require('./jobs/evaluateCandidateModel.job');
const { registerPromoteCandidateModelJob } = require('./jobs/promoteCandidateModel.job');
const { registerOptimizeParametersJob } = require('./jobs/optimizeParameters.job');

const app = createApp();

const registerJobs = () => {
  registerScanMarketsJob();
  registerSyncPositionsJob();
  registerSyncHistoryJob();
  registerSnapshotAccountJob();
  registerSendDailySummaryJob();
  registerBuildTrainingDatasetJob();
  registerTrainCandidateModelJob();
  registerEvaluateCandidateModelJob();
  registerPromoteCandidateModelJob();
  registerOptimizeParametersJob();
};

app.listen(env.port, () => {
  logger.info('Backend server started', { port: env.port });
  registerJobs();
});
