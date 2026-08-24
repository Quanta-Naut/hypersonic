/**
 * Discovery modes — the same engine, different ranking intents.
 *
 * One trained model produces candidates; each mode is just a different blend
 * of the five signals (ALS / session-CF / content / recency / popularity)
 * plus optional filtering. No extra training, no new models.
 *
 * Also provides "reasons": tracing a recommendation back to a seed song the
 * user actually played, so the UI can say *"Because you listened to X"*.
 */

import { diversifyRanked, dot, recommend } from "./engine";
import type {
  RecEvent,
  RecMetadata,
  RecModel,
  RecRecommendation,
  RecommendOptions,
} from "./types";
import { loadInterfacePrefs } from "@/lib/settings";

/** Apply the user's familiarity↔discovery bias (0..1) to a mode's weights.
 *  Familiar (<0.5) boosts collaborative signals + popularity; discover (>0.5)
 *  boosts content similarity and damps popularity. Neutral at exactly 0.5. */
function applyDiscoveryBias(weights: NonNullable<RecommendOptions["weights"]>): NonNullable<RecommendOptions["weights"]> {
  const k = (loadInterfacePrefs().discoveryBias ?? 0.5) - 0.5; // -0.5 .. +0.5
  if (k === 0) return weights;
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  return {
    als: clamp01(weights.als * (1 - k * 0.8)),
    cf: clamp01(weights.cf * (1 - k * 0.8)),
    content: clamp01(weights.content * (1 + k * 0.9)),
    recency: weights.recency,
    popularity: clamp01(weights.popularity * (1 - k * 0.6)),
  };
}

export type DiscoveryModeId =
  | "foryou"
  | "discover"
  | "throwbacks"
  | "deepcuts"
  | "rediscover";

export interface DiscoveryMode {
  id: DiscoveryModeId;
  label: string;
  description: string;
  weights: NonNullable<RecommendOptions["weights"]>;
  /** Exclude every track that has ever been played. */
  excludeAllTimeSeen?: boolean;
  /** Exclude tracks played within the last N days (used by "Rediscover"). */
  playedWithinDays?: number;
}

export const DISCOVERY_MODES: DiscoveryMode[] = [
  {
    id: "foryou",
    label: "For You",
    description: "Balanced picks across everything you listen to.",
    weights: { als: 0.35, cf: 0.25, content: 0.2, recency: 0.1, popularity: 0.1 },
  },
  {
    id: "discover",
    label: "Discover",
    description: "Artists and tracks you've never played.",
    weights: { als: 0.15, cf: 0.1, content: 0.45, recency: 0.1, popularity: 0.2 },
    excludeAllTimeSeen: true,
  },
  {
    id: "throwbacks",
    label: "Throwbacks",
    description: "Older tracks with a familiar feel.",
    weights: { als: 0.3, cf: 0.2, content: 0.2, recency: 0.05, popularity: 0.25 },
  },
  {
    id: "deepcuts",
    label: "Deep Cuts",
    description: "Less obvious tracks from artists you like.",
    weights: { als: 0.35, cf: 0.25, content: 0.3, recency: 0.05, popularity: 0.05 },
  },
  {
    id: "rediscover",
    label: "Rediscover",
    description: "Songs you haven't played in a while.",
    weights: { als: 0.35, cf: 0.2, content: 0.2, recency: 0.1, popularity: 0.15 },
    playedWithinDays: 30,
  },
];

export function getDiscoveryMode(id: DiscoveryModeId): DiscoveryMode {
  return DISCOVERY_MODES.find((m) => m.id === id) ?? DISCOVERY_MODES[0];
}

/** Recommend using a mode's ranking intent. Pure and cheap — safe to call per render.
 *  Output is artist-diversified so no single artist clusters at the top. */
export function recommendForMode(
  model: RecModel,
  metadata: RecMetadata[],
  events: RecEvent[],
  modeId: DiscoveryModeId,
  n = 15,
): RecRecommendation[] {
  const mode = getDiscoveryMode(modeId);
  const options: RecommendOptions = { n, weights: applyDiscoveryBias(mode.weights) };
  if (mode.excludeAllTimeSeen) options.excludeAllTimeSeen = true;
  if (mode.playedWithinDays != null) {
    const cutoff = Date.now() - mode.playedWithinDays * 86_400_000;
    const recentlyPlayed = new Set(
      events.filter((e) => e.timestamp >= cutoff).map((e) => e.itemId),
    );
    options.filter = (id) => !recentlyPlayed.has(id);
  }
  return diversifyRanked(recommend(model, metadata, events, options));
}

// ---------------------------------------------------------------------------
// Reasons
// ---------------------------------------------------------------------------

export interface RecommendationReason {
  seedId: string;
  seedTitle: string;
  seedArtist: string;
  score: number;
}

/** Weighted similarity between two items: CF + content + ALS (all cosine).
 *  Weights are the same blend used for ranking so the explanation matches
 *  the actual scoring driver — not just a fresh CF+content recomputation. */
function pairSimilarity(
  model: RecModel,
  a: string,
  b: string,
  weights: { als?: number; cf?: number; content?: number } = {},
): number {
  const wAls = weights.als ?? 0.35;
  const wCf = weights.cf ?? 0.25;
  const wContent = weights.content ?? 0.2;
  const cfA = model.cfNeighbors[a]?.[b] ?? 0;
  const cfB = model.cfNeighbors[b]?.[a] ?? 0;
  const cf = Math.max(cfA, cfB);
  const va = model.contentFeatures[a];
  const vb = model.contentFeatures[b];
  const content = va && vb && va.length === vb.length ? Math.max(0, dot(va, vb)) : 0;
  const fa = model.itemFactors[a];
  const fb = model.itemFactors[b];
  const als = fa && fb ? Math.max(0, dot(fa, fb)) : 0;
  return wCf * cf + wContent * content + wAls * als;
}

/**
 * Trace a recommendation back to the recently-played track it's most similar
 * to, so the UI can explain *why* it was recommended.
 * Pass the mode's blend weights so the seed reflects the actual driver
 * (ALS vs CF vs content) rather than a fresh unweighted CF+content score.
 * Returns null when no seed is convincingly similar — callers should show
 * no tag rather than a misleading one (covers popularity/recency-driven hits).
 */
export function explainRecommendation(
  model: RecModel,
  metadata: RecMetadata[],
  events: RecEvent[],
  itemId: string,
  opts: { weights?: { als?: number; cf?: number; content?: number } } = {},
): RecommendationReason | null {
  if (!model || !metadata.length || !events.length) return null;
  const metaById = new Map(metadata.map((m) => [m.itemId, m]));
  if (!metaById.has(itemId)) return null;

  // Most recent distinct played songs (up to 10) as candidate seeds.
  const recent = [...events].sort((a, b) => b.timestamp - a.timestamp);
  const seeds: { id: string; title: string; artist: string }[] = [];
  const seen = new Set<string>();
  for (const e of recent) {
    if (seen.has(e.itemId) || e.itemId === itemId) continue;
    seen.add(e.itemId);
    const m = metaById.get(e.itemId);
    if (m) seeds.push({ id: m.itemId, title: m.title, artist: m.artist });
    if (seeds.length >= 10) break;
  }
  if (seeds.length === 0) return null;

  let best: RecommendationReason | null = null;
  for (const seed of seeds) {
    const score = pairSimilarity(model, seed.id, itemId, opts.weights);
    if (!best || score > best.score) {
      best = { seedId: seed.id, seedTitle: seed.title, seedArtist: seed.artist, score };
    }
  }
  // Require a non-trivial similarity; otherwise the hit was likely driven by
  // popularity/recency (which have no seed) — better to show no tag than a lie.
  return best && best.score > 0.05 ? best : null;
}

/** Human-readable reason line, e.g. "Because you listened to Tame Impala". */
export function formatReason(reason: RecommendationReason | null, targetArtist: string): string {
  if (!reason) return "";
  const artist = reason.seedArtist.trim();
  if (artist && artist.toLowerCase() !== (targetArtist || "").toLowerCase()) {
    return `Because you listened to ${artist}`;
  }
  return reason.seedTitle ? `Because you've been playing ${reason.seedTitle}` : "";
}