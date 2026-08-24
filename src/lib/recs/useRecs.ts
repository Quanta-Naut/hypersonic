/**
 * React hook that feeds app-local data into the in-browser recommendation
 * engine and exposes the top recommendations. Trains off the main thread
 * via a Web Worker pool (multi-core), falling back to single-threaded math.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { cacheModel, diversifyRanked, getSharedClient, loadCachedModel } from "@/engine";
import type { RecEvent, RecMetadata, RecModel, RecRecommendation } from "@/engine";
import { loadInterfacePrefs } from "@/lib/settings";
import { enrichHistory } from "./adapter";

/** Fixed training threshold: recommend only after 20 plays. */
export const MIN_EVENTS_FOR_TRAINING = 20;

/**
 * Retrain throttle: a full ALS fit (worker pool spawn + iterations + model
 * cache write) must not run on *every* track start — that's the single most
 * expensive thing in the app. Within a session we refit only when
 * ≥ RETRAIN_MIN_NEW_EVENTS new plays arrived, the candidate pool changed,
 * or the user hit Refresh. Immediate adaptation is covered by the query-time
 * signals (skip damping / time-of-day), which don't need retraining.
 */
export const RETRAIN_MIN_NEW_EVENTS = 12;

/** Cheap content signature so identical data doesn't re-trigger training. */
function eventsSignature(events: RecEvent[]): string {
  let s = events.length.toString();
  for (const e of events) s += `;${e.itemId}:${e.eventType}:${e.timestamp}`;
  return s;
}

function metadataSignature(metadata: RecMetadata[]): string {
  let s = metadata.length.toString();
  for (const m of metadata) s += `;${m.itemId}:${m.artist}:${m.genre}:${m.album}`;
  return s;
}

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
  // Snapshot the training knobs so changing them re-runs this effect.
  const prefs = loadInterfacePrefs();
  const sessionGapMin = prefs.recSessionGapMin ?? 30;
  // What the last fit was trained on — powers the retrain throttle.
  const fitStateRef = useRef<{ eventsLen: number; metadataKey: string; tick: number }>({
    eventsLen: 0,
    metadataKey: "",
    tick: -1,
  });

  // Key the effect off the *content* of the inputs, not their references:
  // callers may hand us fresh arrays on every render, and retraining (worker
  // pool + ALS) must only run when the data actually changed.
  const eventsKey = useMemo(() => eventsSignature(events), [events]);
  const metadataKey = useMemo(() => metadataSignature(metadata), [metadata]);

  useEffect(() => {
    if (opts.enabled === false) return;
    if (events.length <= MIN_EVENTS_FOR_TRAINING) {
      console.debug(`[recs] skipping fit: need more than ${MIN_EVENTS_FOR_TRAINING} events, got ${events.length}`);
      setModel(null);
      return;
    }
    // Throttle: skip redundant refits when only a couple of new plays arrived
    // and the candidate pool is unchanged. Manual refresh always trains.
    const fit = fitStateRef.current;
    const grewEnough = events.length - fit.eventsLen >= RETRAIN_MIN_NEW_EVENTS;
    const poolChanged = fit.metadataKey !== "" && fit.metadataKey !== metadataKey;
    const historyShrank = events.length < fit.eventsLen; // cleared/trimmed history
    if (fit.tick === tick && !grewEnough && !poolChanged && !historyShrank) {
      console.debug(
        `[recs] throttling fit: ${events.length - fit.eventsLen} new events (< ${RETRAIN_MIN_NEW_EVENTS}), pool unchanged`,
      );
      return;
    }
    let cancelled = false;
    setLoading(true);
    console.debug(`[recs] training with ${events.length} events, ${metadata.length} metadata items…`);
    getSharedClient()
      .fit(events, metadata, { sessionGapMinutes: sessionGapMin })
      .then((m) => {
        if (cancelled) return;
        fitStateRef.current = { eventsLen: events.length, metadataKey, tick };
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
  }, [eventsKey, metadataKey, tick, opts.enabled, sessionGapMin]);

  const items = useMemo(() => {
    if (!model) return [];
    // Over-fetch so callers can apply the soundtrack policy filter and still
    // trim to a full mix. Artist-diversified so For You doesn't cluster.
    const ranked = getSharedClient().recommend(model, events, metadata, { n: 60, excludeAllTimeSeen: true });
    return diversifyRanked(ranked);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, eventsKey, metadataKey]);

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