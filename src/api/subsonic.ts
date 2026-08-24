/**
 * A tiny, typed Subsonic / OpenSubsonic API client.
 *
 * Subsonic JSON responses look like:
 *   { "subsonic-response": { status:"ok", version, type, "<methodKey>": { ... } } }
 * so `request` unwraps the `subsonic-response` object and returns the
 * method-keyed payload, letting each method read its inner field.
 */

export interface SubsonicError extends Error {
  code: number;
  subsonicMessage: string;
}

export interface Album {
  id: string;
  name: string;
  artist: string;
  artistId: string;
  coverArt?: string;
  genre?: string;
  year?: number;
  month?: number;
  releaseDate?: string;
  starred?: string;
  songCount?: number;
  duration?: number;
  userRating?: number;
  created?: string;
  played?: string;
}

export interface Song {
  id: string;
  title: string;
  album: string;
  artist: string;
  albumId?: string;
  artistId?: string;
  coverArt?: string;
  genre?: string;
  year?: number;
  duration?: number;
  track?: number;
  discNumber?: number;
  albumArtist?: string;
  starred?: string;
  suffix?: string;
  contentType?: string;
  transcodedContentType?: string;
  bitRate?: number;
  path?: string;
  size?: number;
}

export interface Artist {
  id: string;
  name: string;
  albumCount?: number;
  starred?: string;
}

export interface Genre {
  name?: string;
  albumCount?: number;
  songCount?: number;
}

export interface LyricsLine {
  start?: number;
  time?: number;
  value: string;
}

export interface Lyrics {
  artist?: string;
  title?: string;
  synced?: boolean;
  lang?: string;
  value?: string;
  lines?: LyricsLine[];
}

export interface NowPlayingEntry {
  id: string;
  playerId?: string;
  title?: string;
  artist?: string;
  album?: string;
  coverArt?: string;
  minutesAgo?: number;
  username?: string;
}

export interface PlaylistDetail extends Playlist {
  songs?: Song[];
}

export interface ArtistIndex {
  name: string;
  artist?: Artist[];
}

export interface SearchResult {
  albums?: Album[];
  artists?: Artist[];
  songs?: Song[];
}

export interface Playlist {
  id: string;
  name: string;
  songCount?: number;
  duration?: number;
  owner?: string;
  comment?: string;
  changed?: string;
  created?: string;
}

export type AlbumListType =
  | "random"
  | "newest"
  | "highest"
  | "frequent"
  | "recent"
  | "starred"
  | "alphabeticalByArtist"
  | "alphabeticalByName"
  | "byYear"
  | "byGenre";

interface SubsonicResponse {
  status: "ok" | "failed";
  version: string;
  type: "music" | "radio";
  error?: { code: number; message: string };
  [methodKey: string]: unknown;
}

function qs(params: Record<string, string>): string {
  return new URLSearchParams(params).toString();
}

function wrap(err: Error, code: number, detail: string): SubsonicError {
  const e = err as SubsonicError;
  e.code = code;
  e.subsonicMessage = detail;
  return e;
}

export class SubsonicClient {
  readonly base: string;
  private readonly auth: Record<string, string>;

  constructor(base: string, auth: Record<string, string>) {
    this.base = base.replace(/\/+$/, "");
    this.auth = auth;
  }

  /** Build a full API URL for `method` with auth + extra params. */
  url(method: string, extra: Record<string, string> = {}): string {
    return `${this.base}/rest/${method}?${qs({ ...this.auth, ...extra })}`;
  }

  /** URL for a resource meant for the browser (stream/cover) — no `.view`. */
  resourceUrl(method: string, extra: Record<string, string> = {}): string {
    return this.url(method, extra);
  }

  private async request<T = unknown>(
    method: string,
    extra: Record<string, string> = {},
  ): Promise<T> {
    let res: Response;
    try {
      res = await fetch(this.url(method, extra), {
        credentials: "omit",
        headers: { Accept: "application/json" },
        // Every /rest request shares the same auth params, so the URL is
        // identical across calls. Never let the browser serve a cached
        // (possibly failed/stale) response for these — always hit the server.
        cache: "no-store",
      });
    } catch (err) {
      throw wrap(
        new Error("Subsonic: network error"),
        -1,
        err instanceof Error ? err.message : String(err),
      );
    }
    const json = (await res.json().catch(() => ({}))) as {
      "subsonic-response"?: SubsonicResponse;
    };
    const resp = json["subsonic-response"];
    if (!resp) {
      throw wrap(
        new Error("Subsonic: malformed response (no subsonic-response key)"),
        res.status,
        JSON.stringify(json),
      );
    }
    if (resp.status !== "ok") {
      throw wrap(
        new Error("Subsonic request failed"),
        resp.error?.code ?? res.status,
        resp.error?.message ?? JSON.stringify(resp),
      );
    }
    // Return the whole payload; each method reads its result element
    // (getAlbumList2 -> albumList2, getRandomSongs -> randomSongs, ...).
    return resp as unknown as T;
  }

  /** True if the server is reachable & auth is valid. */
  async ping(): Promise<boolean> {
    try {
      await this.request("ping");
      return true;
    } catch {
      return false;
    }
  }

  /** Browse albums by list type (newest, random, frequent, starred, ...). */
  async getAlbumList2(
    type: AlbumListType,
    size = 48,
    offset = 0,
    genre?: string,
  ): Promise<Album[]> {
    const extra: Record<string, string> = {
      type,
      size: String(size),
      offset: String(offset),
    };
    if (genre) extra.genre = genre;
    const data = await this.request<{ albumList2: { album?: Album[] } }>(
      "getAlbumList2",
      extra,
    );
    return data.albumList2.album ?? [];
  }

  async getAlbum(albumId: string): Promise<Album & { songs: Song[] }> {
    const data = await this.request<{ album: Album & { song?: Song[] } }>(
      "getAlbum",
      { id: albumId },
    );
    return { ...data.album, songs: data.album.song ?? [] };
  }

  async getArtist(artistId: string): Promise<Artist & { albums?: Album[] }> {
    const data = await this.request<{ artist: Artist & { album?: Album[] } }>(
      "getArtist",
      { id: artistId },
    );
    return { ...data.artist, albums: data.artist.album };
  }

  /** All artists grouped into alphabetical index buckets. */
  async getArtists(): Promise<ArtistIndex[]> {
    const data = await this.request<{ artists: { index?: ArtistIndex[] } }>(
      "getArtists",
    );
    return data.artists.index ?? [];
  }

  async getRandomSongs(size = 24): Promise<Song[]> {
    const data = await this.request<{ randomSongs: { song?: Song[] } }>(
      "getRandomSongs",
      { size: String(size) },
    );
    return data.randomSongs.song ?? [];
  }

  async getStarred2(): Promise<{
    albums: Album[];
    artists: Artist[];
    songs: Song[];
  }> {
    const data = await this.request<{
      starred2: { album?: Album[]; artist?: Artist[]; song?: Song[] };
    }>("getStarred2");
    return {
      albums: data.starred2.album ?? [],
      artists: data.starred2.artist ?? [],
      songs: data.starred2.song ?? [],
    };
  }

  async search3(
    query: string,
    opts: { albums?: number; artists?: number; songs?: number } = {},
  ): Promise<SearchResult> {
    type SearchPayload = { album?: Album[]; artist?: Artist[]; song?: Song[] };
    const data = await this.request<
      { searchResult3?: SearchPayload } & SearchPayload
    >("search3", {
      query,
      albumCount: String(opts.albums ?? 20),
      artistCount: String(opts.artists ?? 20),
      songCount: String(opts.songs ?? 20),
    });
    // OpenSubsonic returns matches under `searchResult3`; older/compat may
    // return them directly.
    const r: SearchPayload = data.searchResult3 ?? data;
    return {
      albums: r.album ?? [],
      artists: r.artist ?? [],
      songs: r.song ?? [],
    };
  }

  async getPlaylists(): Promise<Playlist[]> {
    const data = await this.request<{ playlists: { playlist?: Playlist[] } }>(
      "getPlaylists",
    );
    return data.playlists.playlist ?? [];
  }

  async getPlaylist(id: string): Promise<PlaylistDetail> {
    const data = await this.request<{ playlist: Playlist & { song?: Song[] } }>(
      "getPlaylist",
      { id },
    );
    return { ...data.playlist, songs: data.playlist.song ?? [] };
  }

  async star(ids: string[]): Promise<void> {
    if (ids.length) await this.request("star", { id: ids.join(",") });
  }

  async unstar(ids: string[]): Promise<void> {
    if (ids.length) await this.request("unstar", { id: ids.join(",") });
  }

  async scrobble(id: string, submission = true): Promise<void> {
    await this.request("scrobble", { id, submission: String(submission) });
  }

  async getGenres(): Promise<Genre[]> {
    const data = await this.request<{
      genres: {
        genre?: Array<Genre & { value?: string }>;
      };
    }>("getGenres");
    const raw = Array.isArray(data.genres?.genre) ? data.genres.genre : [];
    // Servers disagree on the name field (some send `name`, Navidrome sends
    // `value`). Tolerate both and drop anything without a usable name.
    return raw
      .map((g) => ({
        name: g.name ?? g.value,
        albumCount: g.albumCount,
        songCount: g.songCount,
      }))
      .filter((g) => Boolean(g.name));
  }

  async getSong(id: string): Promise<Song> {
    const data = await this.request<{ song: Song }>("getSong", { id });
    return data.song;
  }

  /** Fetch lyrics (plain or synced) for a track. Returns null when absent. */
  async getLyrics(artist: string, title: string): Promise<Lyrics | null> {
    try {
      const data = await this.request<{ lyrics?: Lyrics }>("getLyrics", {
        artist,
        title,
      });
      return data.lyrics ?? null;
    } catch {
      // Servers without OpenSubsonic lyrics support fail cleanly.
      return null;
    }
  }

  async getNowPlaying(): Promise<NowPlayingEntry[]> {
    const data = await this.request<{
      nowPlaying: { entry?: NowPlayingEntry[] };
    }>("getNowPlaying");
    return data.nowPlaying.entry ?? [];
  }

  async createPlaylist(
    name: string,
    comment?: string,
    songIds: string[] = [],
  ): Promise<Playlist> {
    const extra: Record<string, string> = { name };
    if (comment) extra.comment = comment;
    if (songIds.length) extra.songId = songIds.join(",");
    const data = await this.request<{ playlist: Playlist }>(
      "createPlaylist",
      extra,
    );
    return data.playlist;
  }

  async updatePlaylist(
    id: string,
    opts: {
      name?: string;
      comment?: string;
      songIdsToAdd?: string[];
      songIndexesToRemove?: number[];
    },
  ): Promise<void> {
    const extra: Record<string, string> = { playlistId: id };
    if (opts.name != null) extra.name = opts.name;
    if (opts.comment != null) extra.comment = opts.comment;
    if (opts.songIdsToAdd?.length)
      extra.songIdToAdd = opts.songIdsToAdd.join(",");
    if (opts.songIndexesToRemove?.length)
      extra.songIndexToRemove = opts.songIndexesToRemove.join(",");
    await this.request("updatePlaylist", extra);
  }

  /** Replace the full song order of an existing playlist. */
  async reorderPlaylist(id: string, orderedSongIds: string[]): Promise<void> {
    const allIndexes = orderedSongIds.map((_, i) => i);
    await this.updatePlaylist(id, { songIndexesToRemove: allIndexes });
    await this.updatePlaylist(id, { songIdsToAdd: orderedSongIds });
  }

  async deletePlaylist(id: string): Promise<void> {
    await this.request("deletePlaylist", { id });
  }

  /** URL to fetch the raw audio file for a track. */
  downloadUrl(songId: string): string {
    return this.resourceUrl("download", { id: songId });
  }

  /** URL to play a song (media elements don't need CORS). */
  streamUrl(songId: string): string {
    // A unique `_` param busts the browser's HTTP cache: the audio element
    // uses the full URL as its cache key, so a previously-cached (or failed)
    // response for this track is never replayed.
    return this.resourceUrl("stream", { id: songId, _: String(Date.now()) });
  }

  /** URL for cover art. Pass `size` to scale (pixels). */
  coverUrl(coverId: string, size = 400): string {
    if (!coverId) return "";
    return this.resourceUrl("getCoverArt", {
      id: coverId,
      size: String(size),
    });
  }
}
