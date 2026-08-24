/**
 * Persistence for the trained model. The model is plain JSON, so it survives
 * page reloads and avoids retraining from zero on every visit.
 */

import type { RecModel } from "./types";

const MODEL_KEY = "hypersonic:recs-model";

export function loadCachedModel(): RecModel | null {
  try {
    const raw = localStorage.getItem(MODEL_KEY);
    if (!raw) return null;
    const m = JSON.parse(raw) as RecModel;
    if (!m.itemFactors || !m.cfNeighbors) return null;
    return m;
  } catch {
    return null;
  }
}

export function cacheModel(model: RecModel): void {
  try {
    localStorage.setItem(MODEL_KEY, JSON.stringify(model));
  } catch {
    // model too large to cache — still usable for this session
  }
}

export function clearRecsModel(): void {
  localStorage.removeItem(MODEL_KEY);
}