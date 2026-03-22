const OpenAI = require('openai');
const env = require('../../config/env');
const repository = require('../../db/queries/repository');
const { nowUtc } = require('../../utils/time');
const logger = require('../../utils/logger');

const promptVersion = 'trend_pullback_v1_v1';

const buildAiInput = (setup) => ({
  strategy: 'trend_pullback_v1',
  symbol: setup.symbol,
  timeframe: setup.timeframe,
  trend_direction: setup.marketDirection,
  entry_price: setup.entryPrice,
  stop_loss: setup.stopLoss,
  take_profit: setup.takeProfit,
  risk_reward_ratio: setup.riskRewardRatio,
  spread_points: setup.spreadPoints,
  atr_points: setup.atrPoints,
  session: setup.session,
  trend_strength_score: setup.trendStrengthScore,
  confirmation_type: setup.confirmationType,
  distance_to_resistance_points: setup.distanceToResistancePoints,
  distance_to_support_points: setup.distanceToSupportPoints,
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

  async canReview(setup) {
    if (!env.openAiEnabled) {
      return { allowed: false, reason: 'ai_disabled' };
    }
    if (!this.client || !env.openAiModel) {
      return { allowed: false, reason: 'ai_unconfigured' };
    }
    if (!['validated', 'borderline'].includes(setup.status)) {
      return { allowed: false, reason: 'status_not_reviewable' };
    }
    if (!env.allowedSymbols.includes(setup.symbol) || !env.allowedTimeframes.includes(setup.timeframe)) {
      return { allowed: false, reason: 'symbol_or_timeframe_not_ai_allowed' };
    }
    if (env.aiOnlyOnBorderlineSetups && !setup.borderline) {
      return { allowed: false, reason: 'ai_only_on_borderline' };
    }
    if (env.aiOnlyOnValidSetups && !['validated', 'borderline'].includes(setup.status)) {
      return { allowed: false, reason: 'ai_only_on_valid' };
    }

    const now = nowUtc();
    const hourAgo = new Date(now.getTime() - (60 * 60 * 1000));
    const dayAgo = new Date(now.getTime() - (24 * 60 * 60 * 1000));
    const dedupSince = new Date(now.getTime() - (env.aiDedupWindowMinutes * 60 * 1000));
    const [hourCount, dayCount, recentlyReviewed] = await Promise.all([
      repository.countRecentAiCalls(null, hourAgo.toISOString()),
      repository.countRecentAiCalls(null, dayAgo.toISOString()),
      repository.hasRecentAiReview(null, setup.setupFingerprint, dedupSince.toISOString()),
    ]);

    if (hourCount >= env.aiMaxCallsPerHour) {
      return { allowed: false, reason: 'ai_hourly_limit_reached' };
    }
    if (dayCount >= env.aiMaxCallsPerDay) {
      return { allowed: false, reason: 'ai_daily_limit_reached' };
    }
    if (recentlyReviewed) {
      return { allowed: false, reason: 'ai_dedup_window_hit' };
    }

    return { allowed: true };
  }

  async reviewSetup(setupRow, setupPayload) {
    const gate = await this.canReview(setupRow);
    if (!gate.allowed) {
      return {
        called: false,
        skippedReason: gate.reason,
        passed: !env.openAiEnabled,
      };
    }

    const inputJson = buildAiInput(setupPayload);
    const systemPrompt = [
      'You are reviewing a forex setup after all hard rules already passed.',
      'Return JSON only.',
      'Do not add markdown or prose outside JSON.',
      'Never override hard rules. Only score quality and decide if execution should proceed.',
      'Use decision_review as buy or sell matching the provided trend direction.',
    ].join(' ');

    try {
      const response = await this.client.chat.completions.create({
        model: env.openAiModel,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: JSON.stringify(inputJson) },
        ],
      });

      const content = response.choices?.[0]?.message?.content || '{}';
      const rawOutput = JSON.parse(content);
      const normalized = normalizeAiOutput(rawOutput);
      const passed = normalized.shouldExecute && normalized.confidenceScore >= env.aiMinConfidenceToExecute;

      if (env.dbWriteAiLogs) {
        await repository.insertAiDecisionLog(null, {
          setupId: setupRow.id,
          modelName: env.openAiModel,
          promptVersion,
          inputJson: env.aiStoreRawInput ? inputJson : null,
          outputJson: env.aiStoreRawOutput ? rawOutput : null,
          decisionReview: normalized.decisionReview,
          confidenceScore: normalized.confidenceScore,
          quality: normalized.quality,
          explanation: normalized.summary,
          tokenEstimateInput: response.usage?.prompt_tokens || null,
          tokenEstimateOutput: response.usage?.completion_tokens || null,
        });
      }

      return {
        called: true,
        passed,
        ...normalized,
      };
    } catch (error) {
      logger.error('AI review failed', { error: error.message, setupId: setupRow.id });
      if (env.dbWriteAiLogs) {
        await repository.insertAiDecisionLog(null, {
          setupId: setupRow.id,
          modelName: env.openAiModel || 'unconfigured',
          promptVersion,
          inputJson: env.aiStoreRawInput ? inputJson : null,
          outputJson: env.aiStoreRawOutput ? { error: error.message } : null,
          decisionReview: null,
          confidenceScore: null,
          quality: 'failed',
          explanation: error.message,
          tokenEstimateInput: null,
          tokenEstimateOutput: null,
        });
      }
      return {
        called: true,
        passed: Boolean(env.aiFailOpen),
        failed: true,
        error: error.message,
      };
    }
  }
}

module.exports = new AiService();
