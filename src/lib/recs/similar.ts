/**
 * "More like this" — find songs related to a seed track using the engine's
 * content similarity (blended with session-CF from the cached model when the
 * seed is known). Runs entirely in the browser against a fresh candidate pool,
 * no training on the hot path.
 */

import type { Song, SubsonicClient } from "@/api/subsonic";
import { contentFeatures, dot, loadCachedModel, similarItems } from "@/engine";
import type { RecMetadata } from "@/engine";
import { enrichHistory, applySoundtrackPolicy } from "@/lib/recs/adapter";
import { loadInterfacePrefs } from "@/lib/settings";

const N_RESULTS = 15;
const MIX_TTL_MS = 10 * 3600 * 1000;
function poolCacheKey(): string {
  return `hypersonic:pool:${Math.floor(Date.now() / MIX_TTL_MS)}`;
}

export async function findSimilarSongs(
  client: SubsonicClient,
  seed: Song,
  n = N_RESULTS,
): Promise<Song[]> {
  // Reuse the 10h-window pool so Home mixes and auto-queue expansions see a
  // consistent candidate set instead of freshly resampled randomness each call.
  let pool: import("@/api/subsonic").Song[] | null = null;
  try {
    const raw = localStorage.getItem(poolCacheKey());
    if (raw) {
      const parsed = JSON.parse(raw) as import("@/api/subsonic").Song[];
      if (Array.isArray(parsed) && parsed.length > 0) pool = parsed;
    }
  } catch {
    // ignore
  }
  if (!pool) {
    const includeNew = loadInterfacePrefs().includeNewReleases;
    const [random, newestAlbums] = await Promise.all([
      client.getRandomSongs(150),
      includeNew
        ? client.getAlbumList2("newest", 20).catch(() => [] as import("@/api/subsonic").Album[])
        : Promise.resolve([] as import("@/api/subsonic").Album[]),
    ]);
    const newestSongs: import("@/api/subsonic").Song[] = [];
    for (const album of newestAlbums.slice(0, 12)) {
      try {
        const detail = await client.getAlbum(album.id);
        newestSongs.push(...detail.songs);
      } catch {
        // skip
      }
      if (newestSongs.length >= 60) break;
    }
    const merged = (() => {
      // Soundtracks stay in the pool: the soundtrack rule (see
      // applySoundtrackPolicy) decides exposure when the list is finalized,
      // and they must be available right after playing one.
      const map = new Map<string, import("@/api/subsonic").Song>();
      for (const s of [...newestSongs, ...random]) {
        if (map.has(s.id)) continue;
        map.set(s.id, s);
      }
      return [...map.values()].slice(0, 200);
    })();
    pool = merged;
    try {
      localStorage.setItem(poolCacheKey(), JSON.stringify(pool));
    } catch {
      // ignore
    }
  }
  const withSeed = pool.some((s) => s.id === seed.id) ? pool : [seed, ...pool];

  // Metadata for the pool + recent history (history enriches the term space so
  // the seed connects to the pool through shared artists/genres).
  const { metadata } = enrichHistory(undefined, withSeed);

  const cached = loadCachedModel();
  let ranked: { itemId: string; score: number }[];

  if (cached && cached.contentFeatures[seed.id]) {
    // Blend content + session-CF from the trained model.
    ranked = similarItems(cached, metadata, seed.id, n * 3).map((i) => ({
      itemId: i.itemId,
      score: i.score,
    }));
  } else {
    // Pure content similarity over the pool (no model needed).
    ranked = contentRanked(metadata, seed.id);
  }

  const byId = new Map(withSeed.map((s) => [s.id, s]));
  const songs: Song[] = [];
  for (const r of ranked) {
    const s = byId.get(r.itemId);
    if (s && !songs.some((x) => x.id === s.id)) songs.push(s);
    if (songs.length >= n * 3) break;
  }

  // Fallback: same artist, then same genre, from the pool.
  // Soundtrack exposure is decided once below, not here.
  if (songs.length < n * 3) {
    for (const s of withSeed) {
      if (s.id === seed.id || songs.some((x) => x.id === s.id)) continue;
      if (s.artistId && s.artistId === seed.artistId) songs.push(s);
      else if (s.genre && s.genre === seed.genre) songs.push(s);
      if (songs.length >= n * 3) break;
    }
  }

  // The soundtrack rule: no soundtrack was just played → none are returned;
  // one was → the next SOUNDTRACK_REC_COUNT results are soundtracks.
  return applySoundtrackPolicy(songs).slice(0, n);
}

function contentRanked(metadata: RecMetadata[], seedId: string): { itemId: string; score: number }[] {
  const { features } = contentFeatures(metadata, 256);
  const seedVec = features.get(seedId);
  if (!seedVec) return [];
  return [...features.entries()]
    .filter(([id]) => id !== seedId)
    .map(([id, v]) => ({ itemId: id, score: dot(seedVec, v) }))
    .sort((a, b) => b.score - a.score);
}