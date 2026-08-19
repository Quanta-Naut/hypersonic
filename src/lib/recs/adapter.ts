/**
 * Adapter between the app's own data (play history, library) and the
 * recommendation engine's input format. This is what makes the engine
 * work with ZERO extra infrastructure — no Modal, no Python, no server.
 */

import type { Album, Song } from "@/api/subsonic";
import { loadHistory, type HistoryEntry } from "@/lib/history";
import type { RecEvent, RecMetadata } from "./types";

/**
 * Turn local play history into engine events.
 *
 * Only tracks the user actually listened to (more than half their length) are
 * used for training — songs that were skipped early are excluded so they
 * don't bias recommendations.
 */
export function historyToEvents(entries: HistoryEntry[] = loadHistory()): RecEvent[] {
  return entries
    .filter((e) => (e.listenFraction ?? 1) > 0.5)
    .map((e) => ({
      itemId: e.id,
      eventType: "play" as const,
      timestamp: e.playedAt,
    }));
}

/** Build metadata for the engine from songs we already have in memory. */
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

  // Every known song is a candidate.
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