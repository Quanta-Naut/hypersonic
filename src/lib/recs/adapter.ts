/**
 * Adapter between the app's own data (play history, library) and the
 * recommendation engine's input format. This is what makes the engine
 * work with ZERO extra infrastructure — no Modal, no Python, no server.
 */

import type { Album, Song } from "@/api/subsonic";
import { loadHistory, type HistoryEntry } from "@/lib/history";
import type { RecEvent, RecMetadata } from "@/engine/types";

/**
 * Turn local play history into engine events.
 *
 * Tracks listened to >0.5 count as "play"; tracks skipped early (<0.3)
 * count as "skip" with a mild low-confidence signal so the model learns
 * what *not* to inflate. The 0.3–0.5 band is ambiguous (seek/partial) and
 * is ignored to avoid noise.
 */
export function historyToEvents(entries: HistoryEntry[] = loadHistory()): RecEvent[] {
  const out: RecEvent[] = [];
  for (const e of entries) {
    const frac = e.listenFraction ?? 1;
    if (frac > 0.5) {
      out.push({ itemId: e.id, eventType: "play", timestamp: e.playedAt });
    } else if (frac < 0.3 && frac > 0.02) {
      out.push({ itemId: e.id, eventType: "skip", timestamp: e.playedAt });
    }
  }
  return out;
}

/**
 * Detect soundtrack / score releases (Interstellar OST, game scores, …).
 * Matched conservatively on genre tags and album naming so regular albums
 * with words like "Song" or "Story" are never caught.
 */
export function isSoundtrackSong(s: { genre?: string; album?: string; albumArtist?: string }): boolean {
  const genre = (s.genre ?? "").toLowerCase();
  if (/\b(soundtracks?|scores?|ost)\b/.test(genre)) return true;
  const album = (s.album ?? "").toLowerCase();
  if (
    /\b(ost|soundtracks?)\b/.test(album) ||
    /\boriginal\s+(motion\s+picture\s+|film\s+|game\s+)?(soundtrack|score)\b/.test(album) ||
    /\bmusic\s+from\s+and\s+inspired\s+by\b/.test(album)
  ) {
    return true;
  }
  const albumArtist = (s.albumArtist ?? "").toLowerCase();
  return /\boriginal\s+(motion\s+picture\s+|film\s+)?soundtrack\b/.test(albumArtist);
}

/**
 * Soundtrack recommendation rule:
 *
 * 1. Soundtracks NEVER surface in recommendations on their own — no matter
 *    how often they're played.
 * 2. The ONLY time they're recommended is right after playing one: then the
 *    next SOUNDTRACK_REC_COUNT recommendations are soundtracks too.
 */
export const SOUNDTRACK_REC_COUNT = 10;

/**
 * True while the most recent real play (>half listened, still-playing tracks
 * have no fraction yet) is a soundtrack — the "just played a soundtrack"
 * window during which the next SOUNDTRACK_REC_COUNT recommendations must be
 * soundtracks.
 */
export function soundtrackSessionActive(entries: HistoryEntry[] = loadHistory()): boolean {
  for (const e of entries) {
    if ((e.listenFraction ?? 1) > 0.5) {
      return isSoundtrackSong({ album: e.album });
    }
  }
  return false;
}

/**
 * Apply the soundtrack rule to any ranked song list.
 *
 * - No soundtrack session → every soundtrack is removed, rank order kept.
 * - Session active → up to SOUNDTRACK_REC_COUNT soundtracks are promoted to
 *   the front (in engine rank order), everything non-soundtrack follows.
 */
export function applySoundtrackPolicy<T extends { album?: string; genre?: string; albumArtist?: string }>(
  songs: T[],
  entries: HistoryEntry[] = loadHistory(),
): T[] {
  const soundtracks: T[] = [];
  const rest: T[] = [];
  for (const s of songs) {
    if (isSoundtrackSong(s)) soundtracks.push(s);
    else rest.push(s);
  }
  if (!soundtrackSessionActive(entries)) return rest;
  return [...soundtracks.slice(0, SOUNDTRACK_REC_COUNT), ...rest];
}

/** Build metadata for the engine from songs we already have in memory.
 *  Everything is included — exposure of soundtracks is governed downstream
 *  by applySoundtrackPolicy, not by hiding data from the model. */
export function songsToMetadata(songs: Song[]): RecMetadata[] {
  return songs
    .filter((s) => typeof s.id === "string")
    .map((s) => ({
      itemId: s.id,
      title: s.title ?? s.id,
      artist: s.artist ?? "Unknown Artist",
      genre: s.genre ?? "",
      album: s.album ?? "",
      tags: `${s.genre ?? ""} ${s.albumArtist ?? ""} ${s.album ?? ""}`.trim().toLowerCase(),
      releaseYear: s.year ?? 0,
    }));
}

/** Build metadata from albums + a lazy per-album song fetch. */
export async function albumsToMetadata(
  client: { getAlbum: (id: string) => Promise<Album & { songs: Song[] }> },
  albums: Album[],
  limit = 400,
): Promise<RecMetadata[]> {
  const out: RecMetadata[] = [];
  let budget = limit;
  for (const album of albums) {
    if (budget <= 0) break;
    try {
      const detail = await client.getAlbum(album.id);
      for (const s of detail.songs) {
        if (budget <= 0) break;
        out.push({
          itemId: s.id,
          title: s.title ?? s.id,
          artist: s.artist ?? "Unknown Artist",
          genre: s.genre ?? album.genre ?? "",
          album: s.album ?? album.name ?? "",
          tags: `${s.genre ?? ""} ${s.albumArtist ?? ""} ${s.album ?? ""} ${album.artist ?? ""}`
            .trim()
            .toLowerCase(),
          releaseYear: s.year ?? album.year ?? 0,
        });
        budget--;
      }
    } catch {
      // Skip albums we can't expand; the engine handles partial metadata.
    }
  }
  return out;
}

/** Merge events + metadata, dedupe by itemId. */
export function mergeMetadata(a: RecMetadata[], b: RecMetadata[]): RecMetadata[] {
  const map = new Map<string, RecMetadata>();
  for (const m of [...a, ...b]) map.set(m.itemId, m);
  return [...map.values()];
}

/**
 * Build the engine inputs from a known set of songs: every song becomes a
 * metadata candidate, and any history entries with matching ids become events.
 */
export function enrichHistory(entries: HistoryEntry[] | undefined, songs: Song[]): { events: RecEvent[]; metadata: RecMetadata[] } {
  const list = entries ?? loadHistory();
  const events = historyToEvents(list);

  // Every known song is a candidate (the soundtrack rule is applied later,
  // when ranked lists are turned into playable mixes — see applySoundtrackPolicy).
  const metadata = songsToMetadata(songs);
  const seen = new Set(metadata.map((m) => m.itemId));

  // History entries missing from the pool still become candidates (fallbacks).
  for (const e of list) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    metadata.push({
      itemId: e.id,
      title: e.title,
      artist: e.artist,
      genre: "",
      album: e.album,
      tags: e.album.toLowerCase(),
      releaseYear: 0,
    });
  }
  return { events, metadata };
}