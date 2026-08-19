/**
 * Shared hook that resolves the in-browser recommendations into playable
 * songs. Used by both the Home "Made for you" card and the full
 * #/made-for-you playlist page so they stay in sync.
 *
 * The resulting playlist is frozen for the current day (like a Spotify daily
 * mix): the recommendation model keeps training as you listen, but the
 * resolved song list only changes once per day. A fresh playlist is generated
 * on the next calendar day.
 */

import { useEffect, useMemo, useState } from "react";
import type { Playlist, Song, SubsonicClient } from "@/api/subsonic";
import { loadHistory } from "@/lib/history";
import { enrichHistory } from "@/lib/recs/adapter";
import { MIN_EVENTS_FOR_TRAINING, useRecs } from "@/lib/recs/useRecs";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";

const CACHE_KEY = "hypersonic:made-for-you";
const PLAYLIST_NAME = "Made for you";
const PLAYLIST_COMMENT = "A custom playlist based on your listening habits.";

function todayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function readDailyCache(): Song[] | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { date: string; songs: Song[] };
    if (!parsed || parsed.date !== todayKey()) return null;
    if (!Array.isArray(parsed.songs) || parsed.songs.length === 0) return null;
    return parsed.songs;
  } catch {
    return null;
  }
}

function writeDailyCache(songs: Song[]): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ date: todayKey(), songs }));
  } catch {
    // cache too large — the playlist still works for this session
  }
}

export function useMadeForYou() {
  const { client } = useApp();
  const [frozen, setFrozen] = useState<Song[]>(() => readDailyCache() ?? []);

  const history = loadHistory();
  const eligible = history.length > MIN_EVENTS_FOR_TRAINING;

  // Fetch the candidate pool and train when the user has listened to > 20 songs
  const songPool = useAsync(
    () => (eligible ? client!.getRandomSongs(200) : Promise.resolve([])),
    [client, eligible],
  );

  const { events, metadata } = useMemo(
    () => (eligible ? enrichHistory(history, songPool.data ?? []) : { events: [], metadata: [] }),
    [eligible, history, songPool.data],
  );
  const recs = useRecs(events, metadata, {
    enabled: eligible && (songPool.data?.length ?? 0) > 0,
  });

  const computed = useMemo(() => {
    if (!songPool.data || !eligible) return [];
    const byId = new Map(songPool.data.map((s) => [s.id, s]));
    const out: Song[] = [];
    for (const item of recs.items) {
      const s = byId.get(item.itemId);
      if (s && !out.some((x) => x.id === s.id)) out.push(s);
    }
    return out;
  }, [recs.items, songPool.data, eligible]);

  // Lock in the first playlist of the day: once generated it never changes
  // for the session, and it's persisted so a reload shows the same list.
  useEffect(() => {
    if (eligible && frozen.length === 0 && computed.length > 0) {
      setFrozen(computed);
      writeDailyCache(computed);
    }
  }, [eligible, frozen, computed]);

  const songs = eligible ? frozen : [];
  const loading = eligible && frozen.length === 0 && (recs.loading || songPool.loading);

  return {
    songs,
    loading,
    hasRecs: eligible && (songs.length > 0 || recs.model != null),
  };
}

/**
 * Upsert the "Made for you" playlist: reuse the existing one if it already
 * exists (replacing its songs) instead of creating a duplicate every time.
 */
export async function saveMadeForYouPlaylist(
  client: SubsonicClient,
  songs: Song[],
): Promise<Playlist> {
  const lists = await client.getPlaylists();
  const existing = lists.find((p) => p.name === PLAYLIST_NAME);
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
  return client.createPlaylist(PLAYLIST_NAME, PLAYLIST_COMMENT, songs.map((s) => s.id));
}