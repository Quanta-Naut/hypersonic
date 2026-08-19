/**
 * Client-side play history.
 *
 * OpenSubsonic has no "my play history" endpoint, so we keep a local,
 * time-capped record of every track that starts playing. This powers the
 * History page and the "Recently played / Continue listening" home sections.
 */

import type { Song } from "@/api/subsonic";

export interface HistoryEntry {
  id: string;
  title: string;
  album: string;
  artist: string;
  albumId?: string;
  artistId?: string;
  coverArt?: string;
  duration?: number;
  playedAt: number;
  /** How much (0..1) of the track was actually listened to. */
  listenFraction?: number;
}

const KEY = "hypersonic:history";
const MAX = 500;

export function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return [];
    const list = JSON.parse(raw) as HistoryEntry[];
    if (!Array.isArray(list)) return [];
    return list.filter((e) => e && typeof e.id === "string");
  } catch {
    return [];
  }
}

function save(list: HistoryEntry[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // Storage unavailable — history lives only for this session.
  }
}

/** Record that `song` started playing. Returns the updated list. */
export function recordPlay(song: Song): HistoryEntry[] {
  const list = loadHistory();
  const entry: HistoryEntry = {
    id: song.id,
    title: song.title,
    album: song.album,
    artist: song.artist,
    albumId: song.albumId,
    artistId: song.artistId,
    coverArt: song.coverArt,
    duration: song.duration,
    playedAt: Date.now(),
  };
  const last = list[0];
  if (last && last.id === song.id && Date.now() - last.playedAt < 30_000) {
    // Re-listening the same track — just bring it back to the top.
    list[0] = { ...last, playedAt: Date.now() };
  } else {
    list.unshift(entry);
  }
  const trimmed = list.slice(0, MAX);
  save(trimmed);
  return trimmed;
}

/**
 * Record how much of `songId` the user has listened to (0..1), keeping the
 * highest fraction seen. Used to filter training events to tracks the user
 * actually listened to past the halfway point.
 */
export function recordListenFraction(id: string, fraction: number): HistoryEntry[] {
  if (!Number.isFinite(fraction) || fraction <= 0) return loadHistory();
  const list = loadHistory();
  const idx = list.findIndex((e) => e.id === id);
  if (idx === -1) return list;
  const prev = list[idx].listenFraction ?? 0;
  if (fraction <= prev) return list;
  list[idx] = { ...list[idx], listenFraction: Math.min(1, fraction) };
  save(list);
  return list;
}

/** The most-recently-played distinct tracks, for "Continue listening". */
export function recentDistinct(count = 12): HistoryEntry[] {
  const seen = new Set<string>();
  const out: HistoryEntry[] = [];
  for (const e of loadHistory()) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    out.push(e);
    if (out.length >= count) break;
  }
  return out;
}

export function clearHistory(): void {
  localStorage.removeItem(KEY);
}