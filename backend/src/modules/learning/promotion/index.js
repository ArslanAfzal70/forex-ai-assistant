const env = require('../../../config/env');
const db = require('../../../config/db');
const repository = require('../../../db/queries/repository');
const { learningRunStatuses, registryStatuses } = require('../../../utils/enums');
const registry = require('../registry');

const promoteCandidateModel = async () => {
  const strategy = await registry.getStrategy();
  const run = await repository.createLearningRun(null, {
    runType: 'promote_candidate_model',
    strategyId: strategy?.id,
    status: learningRunStatuses.RUNNING,
  });

  try {
    if (!env.modelPromotionEnabled) {
      await repository.completeLearningRun(null, run.id, {
        status: learningRunStatuses.SKIPPED,
        notes: 'MODEL_PROMOTION_ENABLED=false',
      });
      return { promoted: false, reason: 'model_promotion_disabled' };
    }

    const candidate = await repository.getLatestEvaluatedCandidateModel(null, strategy.id);
    if (!candidate?.metrics_json?.candidateMetrics) {
      await repository.completeLearningRun(null, run.id, {
        status: learningRunStatuses.SKIPPED,
        notes: 'No evaluated candidate available',
      });
      return { promoted: false, reason: 'no_evaluated_candidate' };
    }

    const candidateMetrics = candidate.metrics_json.candidateMetrics;
    const baselineMetrics = candidate.metrics_json.baselineMetrics || { expectancy: 0, profitFactor: 0, drawdownAmount: 0 };
    const expectancyLiftPercent = baselineMetrics.expectancy === 0
      ? 100
      : ((candidateMetrics.expectancy - baselineMetrics.expectancy) / Math.abs(baselineMetrics.expectancy)) * 100;
    const profitFactorLift = (candidateMetrics.profitFactor || 0) - (baselineMetrics.profitFactor || 0);
    const drawdownWorseningPercent = baselineMetrics.drawdownAmount === 0
      ? 0
      : ((candidateMetrics.drawdownAmount - baselineMetrics.drawdownAmount) / baselineMetrics.drawdownAmount) * 100;

    const eligible = candidateMetrics.tradeCount >= env.promotionMinSampleSize &&
      expectancyLiftPercent >= env.promotionMinExpectancyLiftPercent &&
      profitFactorLift >= env.promotionMinProfitFactorLift &&
      drawdownWorseningPercent <= env.promotionMaxDrawdownWorseningPercent;

    if (!eligible) {
      await repository.completeLearningRun(null, run.id, {
        status: learningRunStatuses.SKIPPED,
        metricsJson: { candidateMetrics, baselineMetrics, expectancyLiftPercent, profitFactorLift, drawdownWorseningPercent },
        notes: 'Candidate did not satisfy promotion thresholds',
      });
      return { promoted: false, reason: 'thresholds_not_met' };
    }

    await db.withTransaction(async (client) => {
      await repository.deactivateActiveModels(client, strategy.id);
      await repository.updateModelRegistry(client, candidate.model_version, {
        status: registryStatuses.ACTIVE,
        isActive: true,
        promotedAt: new Date().toISOString(),
      });
      await repository.setStrategyActiveModelVersion(client, strategy.id, candidate.model_version);
    });

    await repository.completeLearningRun(null, run.id, {
      status: learningRunStatuses.PROMOTED,
      metricsJson: { candidateVersion: candidate.model_version, candidateMetrics, baselineMetrics },
    });

    return { promoted: true, modelVersion: candidate.model_version };
  } catch (error) {
    await repository.completeLearningRun(null, run.id, {
      status: learningRunStatuses.FAILED,
      notes: error.message,
    });
    throw error;
  }
};

const rollbackToModelVersion = async (modelVersion) => {
  const strategy = await registry.getStrategy();
  await db.withTransaction(async (client) => {
    await repository.deactivateActiveModels(client, strategy.id);
    await repository.updateModelRegistry(client, modelVersion, {
      status: registryStatuses.ACTIVE,
      isActive: true,
      promotedAt: new Date().toISOString(),
    });
    await repository.setStrategyActiveModelVersion(client, strategy.id, modelVersion);
  });
  return { rolledBack: true, modelVersion };
};

module.exports = {
  promoteCandidateModel,
  rollbackToModelVersion,
};
