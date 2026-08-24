/**
 * Recommendation engine — pure, framework-free, browser-only.
 *
 * Everything under `src/engine/` is dependency-free math on plain JSON:
 * it runs identically on the main thread, in a Web Worker, or under test.
 * The React glue lives in `src/lib/recs/` and imports from here.
 */

export { getSharedClient, RecsClient } from "./client";
export type { RecsClientOptions } from "./client";

export {
  buildInteractionData,
  buildModel,
  contentFeatures,
  CONTEXT_WEIGHT,
  contextAffinityScores,
  diversifyRanked,
  dot,
  fitAls,
  fitSessionCf,
  foldTasteVector,
  hashString,
  popularityScores,
  recencyScores,
  recommend,
  seededRandom,
  sessionize,
  similarItems,
  SKIP_DAMPING,
  skipPenaltyScores,
  solveItemShard,
  solveLinear,
  solveUserShard,
} from "./engine";

export {
  DISCOVERY_MODES,
  explainRecommendation,
  formatReason,
  getDiscoveryMode,
  recommendForMode,
} from "./modes";
export type { DiscoveryMode, DiscoveryModeId, RecommendationReason } from "./modes";

export { cacheModel, clearRecsModel, loadCachedModel } from "./cache";

export {
  EVENT_WEIGHTS,
  type FitOptions,
  type RecEvent,
  type RecEventType,
  type RecMetadata,
  type RecModel,
  type RecRecommendation,
  type RecommendOptions,
} from "./types";
