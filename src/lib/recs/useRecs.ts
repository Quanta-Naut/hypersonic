/**
 * React hook that feeds app-local data into the in-browser recommendation
 * engine and exposes the top recommendations. Trains off the main thread
 * via a Web Worker pool (multi-core), falling back to single-threaded math.
 */

import { useEffect, useMemo, useState } from "react";
import { RecsClient } from "./index";
import { enrichHistory } from "./adapter";
import type { RecEvent, RecMetadata, RecModel, RecRecommendation } from "./types";

const MODEL_KEY = "hypersonic:recs-model";
const CLIENT_KEY = "hypersonic:recs-client";

function loadCachedModel(): RecModel | null {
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

function cacheModel(model: RecModel): void {
  try {
    localStorage.setItem(MODEL_KEY, JSON.stringify(model));
  } catch {
    // model too large to cache — still usable for this session
  }
}

/** A singleton client shared across all call sites. */
function getClient(): RecsClient {
  const existing = (globalThis as unknown as Record<string, unknown>)[CLIENT_KEY];
  if (existing) return existing as RecsClient;
  const client = new RecsClient();
  (globalThis as unknown as Record<string, unknown>)[CLIENT_KEY] = client;
  return client;
}

export const MIN_EVENTS_FOR_TRAINING = 20;

export interface UseRecsResult {
  /** Top-N track recommendations (itemIds + scores). */
  items: RecRecommendation[];
  loading: boolean;
  /** The trained model (null before training completes / on no data). */
  model: RecModel | null;
  /** Re-train with the latest data (e.g. after a listening session). */
  retrain: () => void;
}

/**
 * Train/use the engine.
 *
 * @param events  Playback history (from localStorage history).
 * @param metadata  Song metadata for the candidate pool.
 * @param songsByItem  Full Song objects keyed by itemId, to resolve recommended ids into playable tracks.
 */
export function useRecs(
  events: RecEvent[],
  metadata: RecMetadata[],
  opts: { enabled?: boolean } = {},
): UseRecsResult {
  const [model, setModel] = useState<RecModel | null>(() => loadCachedModel());
  const [loading, setLoading] = useState(false);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (opts.enabled === false) return;
    if (events.length <= MIN_EVENTS_FOR_TRAINING) {
      console.debug(`[recs] skipping fit: need more than ${MIN_EVENTS_FOR_TRAINING} events, got ${events.length}`);
      setModel(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    console.debug(`[recs] training with ${events.length} events, ${metadata.length} metadata items…`);
    getClient()
      .fit(events, metadata)
      .then((m) => {
        if (cancelled) return;
        setModel(m);
        cacheModel(m);
        console.debug(`[recs] model ready: ${Object.keys(m.itemFactors).length} item factors, cached`);
      })
      .catch((e) => {
        console.warn(`[recs] training failed:`, e);
        if (!cancelled) setModel(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, metadata, tick, opts.enabled]);

  const items = useMemo(() => {
    if (!model) return [];
    return getClient().recommend(model, events, metadata, { n: 20, excludeAllTimeSeen: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, events, metadata]);

  return { items, loading, model, retrain: () => setTick((t) => t + 1) };
}

/**
 * Convenience wrapper: builds events+metadata from localStorage history and
 * a list of known songs, then runs the engine.
 */
export function useRecsFromSongs(songs: import("@/api/subsonic").Song[], opts: { enabled?: boolean } = {}) {
  const { events, metadata } = useMemo(
    () => enrichHistory(undefined, songs),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [songs],
  );
  return useRecs(events, metadata, opts);
}

export function clearRecsModel(): void {
  localStorage.removeItem(MODEL_KEY);
}