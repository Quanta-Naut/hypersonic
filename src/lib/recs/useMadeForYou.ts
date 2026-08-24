/**
 * Shared hook that resolves the in-browser recommendations into playable
 * songs. Used by both the Home "Made for you" cards and the full
 * #/made-for-you playlist page so they stay in sync.
 *
 * All 5 discovery mixes are frozen for 10 hours (not per-render): the
 * recommendation model keeps training as you listen, but each resolved song
 * list only changes once per 10h window or when the user hits Refresh.
 * This prevents the jarring "different playlist every time I go back" effect
 * while still pulling in new releases when you explicitly refresh.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Playlist, Song, SubsonicClient } from "@/api/subsonic";
import type { DiscoveryModeId } from "@/engine";
import type { RecRecommendation } from "@/engine";
import { DISCOVERY_MODES, recommendForMode } from "@/engine";
import { loadHistory } from "@/lib/history";
import { loadInterfacePrefs } from "@/lib/settings";
import { enrichHistory, applySoundtrackPolicy } from "@/lib/recs/adapter";
import { MIN_EVENTS_FOR_TRAINING, useRecs } from "@/lib/recs/useRecs";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";

const PLAYLIST_NAME = "Made for you";
const PLAYLIST_COMMENT = "A custom playlist based on your listening habits.";
/** Track count per frozen mix. */
const MIX_SIZE = 20;

export const MIX_TTL_MS = 10 * 3600 * 1000;

/** Mix freeze window from Settings (default 10h). */
export function mixTtlMs(): number {
  return (loadInterfacePrefs().mixTtlHours ?? 10) * 3600 * 1000;
}

function modeCacheKey(modeId: string): string {
  // v3: soundtrack policy is now session-triggered (play one → next 10 recs
  // are soundtracks; otherwise none) — old frozen mixes must bust.
  return `hypersonic:mix:v3:${modeId}`;
}
function poolCacheKey(): string {
  return `hypersonic:pool:${Math.floor(Date.now() / mixTtlMs())}`;
}

interface ModeCache {
  expiresAt: number;
  songs: Song[];
  modelVersion: number;
}

function readModeCache(modeId: string): ModeCache | null {
  try {
    const raw = localStorage.getItem(modeCacheKey(modeId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ModeCache;
    if (!parsed || typeof parsed.expiresAt !== "number" || !Array.isArray(parsed.songs)) return null;
    if (Date.now() >= parsed.expiresAt) return null;
    if (parsed.songs.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Like readModeCache but ignores expiry — used to seed the UI instantly on
 *  boot so returning users never see a "Continue listening" flash while the
 *  fresh mix is computed in the background (stale-while-revalidate). */
function readModeCacheAllowStale(modeId: string): ModeCache | null {
  try {
    const raw = localStorage.getItem(modeCacheKey(modeId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ModeCache;
    if (!parsed || !Array.isArray(parsed.songs) || parsed.songs.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeModeCache(modeId: string, songs: Song[], modelVersion: number): void {
  try {
    localStorage.setItem(
      modeCacheKey(modeId),
      JSON.stringify({ expiresAt: Date.now() + mixTtlMs(), songs, modelVersion } as ModeCache),
    );
  } catch {
    // storage full — still usable for this session
  }
}

function readPoolCache(): Song[] | null {
  try {
    const raw = localStorage.getItem(poolCacheKey());
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Song[];
    if (!Array.isArray(parsed) || parsed.length === 0) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writePoolCache(songs: Song[]): void {
  try {
    localStorage.setItem(poolCacheKey(), JSON.stringify(songs));
  } catch {
    // ignore
  }
}

function clearModeCache(modeId: string): void {
  try {
    localStorage.removeItem(modeCacheKey(modeId));
  } catch {
    // ignore
  }
}

function clearAllModeCaches(): void {
  try {
    // Remove every versioned mix cache, not just the current key scheme.
    Object.keys(localStorage)
      .filter((k) => k.startsWith("hypersonic:mix:"))
      .forEach((k) => localStorage.removeItem(k));
    localStorage.removeItem(poolCacheKey());
  } catch {
    // ignore
  }
}

export function useMadeForYou() {
  const { client } = useApp();
  const [refreshTick, setRefreshTick] = useState(0);
  /** Modes seeded from an expired cache on boot — fresh compute must overwrite. */
  const staleSeededRef = useRef<Set<DiscoveryModeId>>(new Set());
  const [frozenMap, setFrozenMap] = useState<Map<DiscoveryModeId, Song[]>>(() => {
    const map = new Map<DiscoveryModeId, Song[]>();
    for (const m of DISCOVERY_MODES) {
      const id = m.id as DiscoveryModeId;
      const cached = readModeCache(id);
      if (cached) {
        map.set(id, cached.songs);
        continue;
      }
      // Expired but present: show it instantly, refresh in the background.
      const stale = readModeCacheAllowStale(id);
      if (stale) {
        map.set(id, stale.songs);
        staleSeededRef.current.add(id);
      }
    }
    return map;
  });

  const history = loadHistory();
  const eligible = history.length > MIN_EVENTS_FOR_TRAINING;

  const historyStamp = useMemo(
    () => `${history.length}:${history[0]?.id ?? ""}:${history[0]?.playedAt ?? 0}`,
    [history],
  );

  // Fetch the candidate pool and train when the user has listened to > 20 songs.
  // The pool blends random library tracks with your newest additions so
  // freshly added releases are always represented in training — not just
  // what you've already played. Without this, a new album with 0 plays
  // would never become a candidate. The pool is cached per 10h window so
  // concurrent callers (Home vs auto-queue) see a consistent candidate set.
  const songPool = useAsync(
    async () => {
      if (!eligible) return [];
      if (refreshTick === 0) {
        const cachedPool = readPoolCache();
        if (cachedPool) return cachedPool;
      }
      const includeNew = loadInterfacePrefs().includeNewReleases;
      const emptyAlbums: import("@/api/subsonic").Album[] = [];
      const [random, newestAlbums] = await Promise.all([
        client!.getRandomSongs(150),
        includeNew
          ? client!.getAlbumList2("newest", 30)
          : Promise.resolve(emptyAlbums),
      ]);
      const newestSongs: Song[] = [];
      for (const album of newestAlbums.slice(0, 20)) {
        try {
          const detail = await client!.getAlbum(album.id);
          newestSongs.push(...detail.songs);
        } catch {
          // skip albums that fail individually — pool still usable
        }
        if (newestSongs.length >= 80) break;
      }
      // newest first so recency/content signals see them, deduplicated.
      // Soundtracks stay IN the pool: they're only ever exposed right after
      // playing one (see applySoundtrackPolicy), but must be available as
      // candidates when that happens.
      const map = new Map<string, Song>();
      for (const s of [...newestSongs, ...random]) {
        if (map.has(s.id)) continue;
        map.set(s.id, s);
      }
      const merged = [...map.values()].slice(0, 230);
      writePoolCache(merged);
      return merged;
    },
    // refreshTick busts the pool on manual Refresh
    [client, eligible, refreshTick],
  );

  const { events, metadata } = useMemo(
    () => (eligible ? enrichHistory(history, songPool.data ?? []) : { events: [], metadata: [] }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [eligible, historyStamp, songPool.data],
  );
  const recs = useRecs(events, metadata, {
    enabled: eligible && (songPool.data?.length ?? 0) > 0,
  });

  const resolve = useCallback(
    (items: RecRecommendation[]): Song[] =>
      songPool.data ? resolveItems(items, songPool.data) : [],
    [songPool.data],
  );

  // Live-computed candidates for all modes (cheap — pure scoring).
  // We over-fetch per mode, then apply the soundtrack rule (none unless a
  // soundtrack was just played — then the next 10 slots are soundtracks)
  // and trim to the mix size, so filtering never leaves a short mix.
  const allComputed = useMemo(() => {
    const map = new Map<DiscoveryModeId, Song[]>();
    if (!songPool.data || !eligible || !recs.model) return map;
    for (const m of DISCOVERY_MODES) {
      const items =
        m.id === "foryou"
          ? recs.items
          : recommendForMode(recs.model, metadata, events, m.id as DiscoveryModeId, MIX_SIZE * 3);
      const resolved = resolveItems(items, songPool.data);
      map.set(m.id as DiscoveryModeId, applySoundtrackPolicy(resolved, history).slice(0, MIX_SIZE));
    }
    return map;
  }, [songPool.data, eligible, recs.items, recs.model, metadata, events, history]);

  // Freeze any newly computed mix that doesn't already have a valid 10h cache.
  // If the underlying model retrained with significantly more events, bust the
  // stale entry early so a genre binge doesn't stay hidden for a full 10h.
  // Modes seeded from an expired cache on boot are overwritten here too —
  // that's the "revalidate" half of stale-while-revalidate.
  useEffect(() => {
    if (!eligible || allComputed.size === 0) return;
    let changed = false;
    const next = new Map(frozenMap);
    const currentVersion = recs.model?.totalEvents ?? 0;
    for (const [modeId, songs] of allComputed) {
      if (songs.length === 0) continue;
      const wasStaleSeed = staleSeededRef.current.has(modeId);
      if (next.has(modeId) && !wasStaleSeed) continue; // frozen for this window
      if (!wasStaleSeed) {
        const cached = readModeCache(modeId);
        if (cached) {
          const staleByModel =
            currentVersion > 0 && (cached.modelVersion ?? 0) + 10 < currentVersion;
          if (!staleByModel) {
            next.set(modeId, cached.songs);
            changed = true;
            continue;
          }
          // stale by model version — fall through to overwrite with fresh ranking
        }
      }
      next.set(modeId, songs);
      writeModeCache(modeId, songs, currentVersion);
      staleSeededRef.current.delete(modeId);
      changed = true;
    }
    if (changed) setFrozenMap(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allComputed, eligible, recs.model?.totalEvents]);

  // Keep foryou alias frozen for backward compat with existing callers
  const frozenSongs = frozenMap.get("foryou" as DiscoveryModeId) ?? [];
  const computedForYou = allComputed.get("foryou" as DiscoveryModeId) ?? [];
  const songs = eligible ? frozenSongs : [];
  const loading =
    eligible && frozenSongs.length === 0 && (recs.loading || songPool.loading || computedForYou.length === 0);

  const modeSongs = useMemo(() => {
    const map = new Map<DiscoveryModeId, Song[]>();
    for (const m of DISCOVERY_MODES) {
      const id = m.id as DiscoveryModeId;
      map.set(id, frozenMap.get(id) ?? allComputed.get(id) ?? []);
    }
    return map;
  }, [frozenMap, allComputed]);

  const refreshMode = useCallback(
    (modeId: DiscoveryModeId) => {
      clearModeCache(modeId);
      setFrozenMap((prev) => {
        const next = new Map(prev);
        next.delete(modeId);
        return next;
      });
      setRefreshTick((t) => t + 1);
    },
    [],
  );

  const refreshAll = useCallback(() => {
    clearAllModeCaches();
    setFrozenMap(new Map());
    setRefreshTick((t) => t + 1);
  }, []);

  return {
    songs,
    loading,
    hasRecs: eligible && (songs.length > 0 || recs.model != null),
    /** The candidate pool the model was trained on (resolvable to songs). */
    pool: songPool.data ?? [],
    /** The trained model (null before training completes / on no data). */
    model: recs.model,
    events,
    metadata,
    /** Map a recommendation list to playable songs from the pool. */
    resolve,
    /** All 5 mixes, frozen for 10h per mode. */
    modeSongs,
    refreshMode,
    refreshAll,
  };
}

/** Shared helper: map recommendation itemIds to playable pool songs, deduped. */
function resolveItems(items: RecRecommendation[], pool: Song[]): Song[] {
  const byId = new Map(pool.map((s) => [s.id, s]));
  const out: Song[] = [];
  for (const item of items) {
    const s = byId.get(item.itemId);
    if (s && !out.some((x) => x.id === s.id)) out.push(s);
  }
  return out;
}

/**
 * Upsert a "Made for you" playlist: reuse the existing one if it already
 * exists (replacing its songs) instead of creating a duplicate every time.
 * Each discovery mode saves under its own name (e.g. "Made for you · Discover").
 */
export async function saveMadeForYouPlaylist(
  client: SubsonicClient,
  songs: Song[],
  name: string = PLAYLIST_NAME,
): Promise<Playlist> {
  const lists = await client.getPlaylists();
  const existing = lists.find((p) => p.name === name);
  if (existing) {
    const detail = await client.getPlaylist(existing.id);
    const allIndexes = (detail.songs ?? []).map((_, i) => i);
    await client.updatePlaylist(existing.id, { songIndexesToRemove: allIndexes });
    await client.updatePlaylist(existing.id, {
      songIdsToAdd: songs.map((s) => s.id),
      comment: PLAYLIST_COMMENT,
    });
    return existing;
  }
  return client.createPlaylist(name, PLAYLIST_COMMENT, songs.map((s) => s.id));
}
