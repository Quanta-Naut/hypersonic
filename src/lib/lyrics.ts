import type { Lyrics, LyricsLine, Song } from "@/api/subsonic";

const CLIENT_ID = "hypersonic/0.0.0 (https://localhost:5173)";
const TIMEOUT_MS = 6000;
const MAX_CACHE = 200;
const MAX_SONG_CACHE = 500;
interface LrcLibRecord {
  trackName?: string;
  artistName?: string;
  instrumental?: boolean;
  plainLyrics?: string;
  syncedLyrics?: string;
  duration?: number;
}

const cache = new Map<string, Lyrics | null>();

const NORMALIZE_RE = /[^a-z0-9]+/g;

function norm(s: string): string {
  return s.toLowerCase().replace(NORMALIZE_RE, " ").replace(/\s+/g, " ").trim();
}

function cacheKey(artist: string, title: string, album?: string): string {
  return [norm(artist), norm(title), norm(album ?? "")].join("|");
}

/** A normalized lyric line with a guaranteed numeric start time. */
export interface NormalizedLyricLine {
  start: number;
  value: string;
}

/** Normalized lyric lines plus a `synced` flag (shared with the UI). */
export interface NormalizedLyrics {
  synced: boolean;
  lines: NormalizedLyricLine[];
}

export function normalizeLyrics(lyrics: Lyrics | null): NormalizedLyrics | null {
  if (!lyrics) return null;
  const lineField = (lyrics as Lyrics & { line?: unknown }).lines ??
    (lyrics as unknown as { line?: unknown }).line;
  const arr = Array.isArray(lineField)
    ? lineField
    : lineField && typeof lineField === "object"
      ? [lineField]
      : [];
  const lines = arr
    .filter(
      (l): l is LyricsLine =>
        !!l && typeof l === "object" && typeof (l as LyricsLine).value === "string",
    )
    .map((l) => ({
      start: Number(
        (l as { start?: number; time?: number }).start ??
          (l as { time?: number }).time ??
          0,
      ),
      value: (l as LyricsLine).value,
    }));
  if (lines.length > 0) return { synced: true, lines };
  if (lyrics.value) {
    return {
      synced: false,
      lines: lyrics.value.split("\n").map((value, i) => ({ start: i, value })),
    };
  }
  return null;
}

/** Minimal shape of the server client consumed by the lyric resolvers. */
export interface LyricsClient {
  getLyrics: (artist: string, title: string) => Promise<Lyrics | null>;
}

/** Per-song cache (keyed by song id) for the full server→external result. */
const songCache = new Map<string, Lyrics | null>();
/** In-flight resolutions keyed by song id — shared across concurrent callers. */
const songInflight = new Map<string, Promise<Lyrics | null>>();

function storeSongLyrics(id: string, lyrics: Lyrics | null): void {
  if (songCache.size >= MAX_SONG_CACHE) {
    songCache.delete(songCache.keys().next().value as string);
  }
  songCache.set(id, lyrics);
}

/** Cached lyrics for a song, or `undefined` when not resolved yet. */
export function cachedLyrics(songId: string): Lyrics | null | undefined {
  return songCache.get(songId);
}

/** In-flight lyrics lookup for a song id, or `undefined` when not running. */
export function lyricsInflight(songId: string): Promise<Lyrics | null> | undefined {
  return songInflight.get(songId);
}

async function resolveLyricsInner(
  client: LyricsClient | null | undefined,
  song: Song,
): Promise<Lyrics | null> {
  // Always query fast, synchronized external providers (LRCLIB, lyrics.ovh) first.
  const external = await fetchExternalLyrics(
    song.artist,
    song.title,
    song.album,
    song.duration,
  );
  if (external && normalizeLyrics(external)) return external;

  // Fallback to Navidrome / server embedded lyrics if external sources miss.
  try {
    const server = await client?.getLyrics(song.artist, song.title);
    if (server && normalizeLyrics(server)) return server;
  } catch {
    // Ignore server error
  }
  return null;
}

/**
 * Resolve lyrics for a song: primary external providers (synced LRCLIB, etc.)
 * first, falling back to embedded server lyrics. Results are cached per song
 * and concurrent callers share a single in-flight request.
 */
export function resolveLyrics(
  client: LyricsClient | null | undefined,
  song: Song,
): Promise<Lyrics | null> {
  const hit = songCache.get(song.id);
  if (hit !== undefined) return Promise.resolve(hit);
  const inflight = songInflight.get(song.id);
  if (inflight) return inflight;
  const promise = resolveLyricsInner(client, song)
    .then((result) => {
      storeSongLyrics(song.id, result);
      return result;
    })
    .finally(() => {
      songInflight.delete(song.id);
    });
  songInflight.set(song.id, promise);
  return promise;
}

/** Best-effort lyrics prefetch, run when playback starts. Never throws. */
export function prefetchLyrics(
  client: LyricsClient | null | undefined,
  song: Song | null | undefined,
): void {
  if (!client || !song || typeof client.getLyrics !== "function") return;
  void resolveLyrics(client, song).catch(() => {});
}

/** Normalized similarity for a pair of strings (0–1). */
function similarity(a: string, b: string): number {
  const sa = norm(a);
  const sb = norm(b);
  if (!sa || !sb) return 0;
  if (sa === sb) return 1;
  const longer = sa.length > sb.length ? sa : sb;
  const shorter = sa.length > sb.length ? sb : sa;
  if (longer.includes(shorter)) return shorter.length / longer.length;
  let found = 0;
  for (let i = 0; i < shorter.length; i++) {
    if (longer.includes(shorter[i])) found++;
  }
  return found / longer.length;
}

async function fetchJson(
  url: string,
  headers: Record<string, string> = {},
): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers,
      signal: controller.signal,
      credentials: "omit",
    });
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

/** Parse an LRC document into timestamped lines. */
export function parseLrc(text: string): LyricsLine[] {
  const lines: LyricsLine[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const tags = line.match(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g);
    if (!tags) continue;
    const value = line.replace(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g, "").trim();
    if (!value) continue;
    for (const tag of tags) {
      const m = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/.exec(tag)!;
      const min = Number(m[1]);
      const sec = Number(m[2]);
      const frac = Number((m[3] ?? "0").padEnd(3, "0"));
      lines.push({ start: min * 60_000 + sec * 1000 + frac, value });
    }
  }
  return lines.sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
}

function recordToLyrics(data: LrcLibRecord | null): Lyrics | null {
  if (!data || data.instrumental) return null;
  if (data.syncedLyrics) {
    const lines = parseLrc(data.syncedLyrics);
    if (lines.length > 0) return { synced: true, lines };
  }
  if (data.plainLyrics?.trim()) return { synced: false, value: data.plainLyrics };
  return null;
}

/** LRCLIB exact-match lookup (duration-sensitive). */
async function lrcLibGet(
  artist: string,
  title: string,
  album?: string,
  duration?: number,
): Promise<Lyrics | null> {
  const params = new URLSearchParams({ artist_name: artist, track_name: title });
  if (album) params.set("album_name", album);
  if (duration && duration > 0 && duration <= 3600) {
    params.set("duration", String(Math.round(duration)));
  }
  const data = (await fetchJson(
    `https://lrclib.net/api/get?${params.toString()}`,
    { "Lrclib-Client": CLIENT_ID },
  )) as LrcLibRecord | null;
  return recordToLyrics(data);
}

/** LRCLIB keyword search — picks the best artist/title/duration match. */
async function lrcLibSearch(
  artist: string,
  title: string,
  duration?: number,
): Promise<Lyrics | null> {
  const params = new URLSearchParams({
    artist_name: artist,
    track_name: title,
  });
  const data = (await fetchJson(
    `https://lrclib.net/api/search?${params.toString()}`,
    { "Lrclib-Client": CLIENT_ID },
  )) as LrcLibRecord[] | null;
  if (!Array.isArray(data) || data.length === 0) return null;

  const durDiff = (r: LrcLibRecord) =>
    duration && r.duration != null
      ? Math.abs(r.duration - Math.round(duration))
      : Number.POSITIVE_INFINITY;

  const scored = data
    .map((r) => ({
      record: r,
      sim:
        similarity(r.artistName ?? "", artist) * 0.5 +
        similarity(r.trackName ?? "", title) * 0.5,
    }))
    .filter((s) => s.sim >= 0.72)
    .sort((a, b) =>
      Math.abs(a.sim - b.sim) > 0.001
        ? b.sim - a.sim
        : durDiff(a.record) - durDiff(b.record),
    );

  for (const { record } of scored) {
    const lyrics = recordToLyrics(record);
    if (lyrics) return lyrics;
  }
  return null;
}

/** Fetch plain lyrics from Lyrics.ovh. Returns null when absent. */
async function fetchLyricsOvh(artist: string, title: string): Promise<Lyrics | null> {
  const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`;
  const data = (await fetchJson(url)) as { lyrics?: string } | null;
  const value = data?.lyrics?.trim();
  if (!value) return null;
  return { synced: false, value };
}

/**
 * Fetch lyrics from external sources. LRCLIB exact lookup runs alongside a
 * fuzzy LRCLIB search and the Lyrics.ovh backup — the best (synced-preferred)
 * result wins. Results are cached in memory.
 */
export async function fetchExternalLyrics(
  artist: string,
  title: string,
  album?: string,
  duration?: number,
): Promise<Lyrics | null> {
  const key = cacheKey(artist, title, album);
  if (cache.has(key)) return cache.get(key) ?? null;

  const [exact, searched, ovh] = await Promise.all([
    lrcLibGet(artist, title, album, duration),
    lrcLibSearch(artist, title, duration),
    fetchLyricsOvh(artist, title),
  ]);

  const candidates = [exact, searched, ovh].filter((x): x is Lyrics => !!x);
  const best = candidates.sort((a, b) => score(b) - score(a))[0] ?? null;

  if (cache.size >= MAX_CACHE) {
    cache.delete(cache.keys().next().value as string);
  }
  cache.set(key, best);
  return best;
}

function score(l: Lyrics): number {
  return (l.synced ? 2 : 0) + (l.lines && l.lines.length > 0 ? 1 : 0);
}
