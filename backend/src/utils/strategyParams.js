const env = require('../config/env');

const toNumber = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const resolveStrategyParameters = (parameters = {}) => ({
  minRiskRewardRatio: toNumber(parameters.minRiskRewardRatio ?? parameters.min_risk_reward_ratio, env.minRiskRewardRatio),
  targetRiskRewardRatio: toNumber(parameters.targetRiskRewardRatio ?? parameters.target_risk_reward_ratio, env.targetRiskRewardRatio),
  maxSpreadPoints: toNumber(parameters.maxSpreadPoints ?? parameters.max_spread_points, env.maxSpreadPoints),
  minAtrPoints: toNumber(parameters.minAtrPoints ?? parameters.min_atr_points, env.minAtrPoints),
  maxAtrPoints: toNumber(parameters.maxAtrPoints ?? parameters.max_atr_points, env.maxAtrPoints),
  maxEntryDistancePoints: toNumber(parameters.maxEntryDistancePoints ?? parameters.max_entry_distance_points, env.maxEntryDistancePoints),
  minStopLossPoints: toNumber(parameters.minStopLossPoints ?? parameters.min_stop_loss_points, env.minStopLossPoints),
  maxStopLossPoints: toNumber(parameters.maxStopLossPoints ?? parameters.max_stop_loss_points, env.maxStopLossPoints),
  pullbackZoneBufferPoints: toNumber(parameters.pullbackZoneBufferPoints ?? parameters.pullback_zone_buffer_points, env.pullbackZoneBufferPoints),
  atrMultiplierForSlBuffer: toNumber(parameters.atrMultiplierForSlBuffer ?? parameters.atr_multiplier_for_sl_buffer, env.atrMultiplierForSlBuffer),
  setupExpiryCandles: toNumber(parameters.setupExpiryCandles ?? parameters.setup_expiry_candles, env.setupExpiryCandles),
  trendCloseTolerancePoints: toNumber(parameters.trendCloseTolerancePoints ?? parameters.trend_close_tolerance_points, env.trendCloseTolerancePoints),
  pullbackConfirmationWindowCandles: toNumber(parameters.pullbackConfirmationWindowCandles ?? parameters.pullback_confirmation_window_candles, env.pullbackConfirmationWindowCandles),
  moderateConfirmationThreshold: toNumber(parameters.moderateConfirmationThreshold ?? parameters.moderate_confirmation_threshold, env.moderateConfirmationThreshold),
  strongConfirmationThreshold: toNumber(parameters.strongConfirmationThreshold ?? parameters.strong_confirmation_threshold, env.strongConfirmationThreshold),
  trendStrengthValidThreshold: toNumber(parameters.trendStrengthValidThreshold ?? parameters.trend_strength_valid_threshold, env.trendStrengthValidThreshold),
  trendStrengthStrongThreshold: toNumber(parameters.trendStrengthStrongThreshold ?? parameters.trend_strength_strong_threshold, env.trendStrengthStrongThreshold),
  entryDistanceBorderlineMultiplier: toNumber(parameters.entryDistanceBorderlineMultiplier ?? parameters.entry_distance_borderline_multiplier, env.entryDistanceBorderlineMultiplier),
  swingNoiseFilterPoints: toNumber(parameters.swingNoiseFilterPoints ?? parameters.swing_noise_filter_points, env.swingNoiseFilterPoints),
  trendBiasSecondaryMultiplier: toNumber(parameters.trendBiasSecondaryMultiplier ?? parameters.trend_bias_secondary_multiplier, env.trendBiasSecondaryMultiplier),
  pullbackZoneProximityMultiplier: toNumber(parameters.pullbackZoneProximityMultiplier ?? parameters.pullback_zone_proximity_multiplier, env.pullbackZoneProximityMultiplier),
  pullbackShallowBufferMultiplier: toNumber(parameters.pullbackShallowBufferMultiplier ?? parameters.pullback_shallow_buffer_multiplier, env.pullbackShallowBufferMultiplier),
  pullbackShallowTrendThreshold: toNumber(parameters.pullbackShallowTrendThreshold ?? parameters.pullback_shallow_trend_threshold, env.pullbackShallowTrendThreshold),
  rrMinimumSoftBufferRatio: toNumber(parameters.rrMinimumSoftBufferRatio ?? parameters.rr_minimum_soft_buffer_ratio, env.rrMinimumSoftBufferRatio),
});

module.exports = {
  resolveStrategyParameters,
};

