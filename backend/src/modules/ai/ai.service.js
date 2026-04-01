const OpenAI = require('openai');
const env = require('../../config/env');
const repository = require('../../db/queries/repository');
const { nowUtc } = require('../../utils/time');
const logger = require('../../utils/logger');

const buildAiInput = (setup) => ({
  strategy: 'trend_pullback_v1',
  symbol: setup.symbol,
  timeframe: setup.timeframe,
  trend_direction: setup.trendDirection,
  trend_quality: setup.trendQuality,
  entry_price: setup.entryPrice,
  stop_loss: setup.stopLoss,
  take_profit: setup.takeProfit,
  risk_reward_ratio: setup.riskRewardRatio,
  effective_risk_reward_ratio: setup.effectiveRiskRewardRatio,
  spread_points: setup.spreadPoints,
  atr_points: setup.atrPoints,
  session: setup.session,
  trend_strength_score: setup.trendStrengthScore,
  confirmation_type: setup.confirmationType,
  confirmation_quality: setup.confirmationQuality,
  confirmation_strength_score: setup.confirmationStrengthScore,
  distance_to_resistance_points: setup.distanceToResistancePoints,
  distance_to_support_points: setup.distanceToSupportPoints,
  effective_tp_room_points: setup.effectiveTpRoomPoints,
  nearby_structure_limits_tp: setup.nearbyStructureLimitsTp,
  borderline_flags: setup.borderlineFlags,
  notes: setup.notes,
});

const normalizeAiOutput = (payload) => ({
  decisionReview: String(payload.decision_review || '').toLowerCase(),
  confidenceScore: Number(payload.confidence_score || 0),
  quality: payload.quality || 'unknown',
  summary: payload.summary || '',
  reasons: Array.isArray(payload.reasons) ? payload.reasons : [],
  risks: Array.isArray(payload.risks) ? payload.risks : [],
  shouldExecute: Boolean(payload.should_execute),
});

class AiService {
  constructor() {
    this.client = env.openAiEnabled && env.openAiApiKey
      ? new OpenAI({ apiKey: env.openAiApiKey, timeout: env.openAiTimeoutMs })
      : null;
  }

  async canReview(setupRow) {
    if (!env.openAiEnabled) {
      return { allowed: false, reason: 'ai_disabled', executionAllowedWithoutAi: true };
    }
    if (!this.client || !env.openAiModel) {
      return { allowed: false, reason: 'ai_unconfigured', executionAllowedWithoutAi: true };
    }
    if (!['validated', 'borderline'].includes(setupRow.status)) {
      return { allowed: false, reason: 'status_not_reviewable', executionAllowedWithoutAi: false };
    }
    if (env.aiOnlyOnBorderlineSetups && !setupRow.borderline) {
      return { allowed: false, reason: 'rules_only_non_borderline', executionAllowedWithoutAi: true };
    }

    const now = nowUtc();
    const hourAgo = new Date(now.getTime() - (60 * 60 * 1000));
    const dayAgo = new Date(now.getTime() - (24 * 60 * 60 * 1000));
    const dedupSince = new Date(now.getTime() - (env.aiDedupWindowMinutes * 60 * 1000));
    const [hourCount, dayCount, recentlyReviewed] = await Promise.all([
      repository.countRecentAiCalls(null, hourAgo.toISOString()),
      repository.countRecentAiCalls(null, dayAgo.toISOString()),
      repository.hasRecentAiReview(null, setupRow.setup_fingerprint, dedupSince.toISOString()),
    ]);

    if (hourCount >= env.aiMaxCallsPerHour) {
      return { allowed: false, reason: 'ai_hourly_limit_reached', executionAllowedWithoutAi: true };
    }
    if (dayCount >= env.aiMaxCallsPerDay) {
      return { allowed: false, reason: 'ai_daily_limit_reached', executionAllowedWithoutAi: true };
    }
    if (recentlyReviewed) {
      return { allowed: false, reason: 'ai_dedup_window_hit', executionAllowedWithoutAi: true };
    }

    return { allowed: true };
  }

  async reviewSetup(setupRow, setupPayload) {
    const gate = await this.canReview(setupRow);
    if (!gate.allowed) {
      return {
        called: false,
        passed: gate.executionAllowedWithoutAi,
        requiredForExecution: false,
        reason: gate.reason,
      };
    }

    const inputJson = buildAiInput(setupPayload);
    const startedAt = Date.now();

    try {
      const response = await this.client.chat.completions.create({
        model: env.openAiModel,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: [
              'You are reviewing a forex setup after all hard rules already passed.',
              'Return JSON only.',
              'Do not override hard rules.',
              'Keep the review compact and execution-oriented.',
            ].join(' '),
          },
          { role: 'user', content: JSON.stringify(inputJson) },
        ],
      });

      const rawOutput = JSON.parse(response.choices?.[0]?.message?.content || '{}');
      const normalized = normalizeAiOutput(rawOutput);
      const passed = normalized.shouldExecute && normalized.confidenceScore >= env.aiMinConfidenceToExecute;

      await repository.insertAiDecisionLog(null, {
        setupId: setupRow.id,
        modelName: env.openAiModel,
        promptVersion: env.promptVersion,
        inputJson,
        outputJson: rawOutput,
        decisionReview: normalized.decisionReview,
        confidenceScore: normalized.confidenceScore,
        quality: normalized.quality,
        explanation: normalized.summary,
        tokenEstimateInput: response.usage?.prompt_tokens || null,
        tokenEstimateOutput: response.usage?.completion_tokens || null,
        latencyMs: Date.now() - startedAt,
      });

      return {
        called: true,
        passed,
        requiredForExecution: true,
        ...normalized,
      };
    } catch (error) {
      logger.error('AI review failed', { setupId: setupRow.id, error: error.message });
      await repository.insertAiDecisionLog(null, {
        setupId: setupRow.id,
        modelName: env.openAiModel || 'unconfigured',
        promptVersion: env.promptVersion,
        inputJson,
        outputJson: { error: error.message },
        decisionReview: null,
        confidenceScore: null,
        quality: 'failed',
        explanation: error.message,
        tokenEstimateInput: null,
        tokenEstimateOutput: null,
        latencyMs: Date.now() - startedAt,
      });

      return {
        called: true,
        passed: Boolean(env.aiFailOpen),
        requiredForExecution: true,
        reason: 'ai_call_failed',
        error: error.message,
      };
    }
  }
}

module.exports = new AiService();

