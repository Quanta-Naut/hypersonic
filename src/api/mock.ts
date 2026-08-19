/**
 * Demo data + a mock SubsonicClient so the app can be explored without a
 * real Navidrome/Subsonic server. Album art is generated inline (SVG data
 * URIs); audio streams come from SoundHelix's public test MP3s.
 */

import type {
  Album,
  Artist,
  ArtistIndex,
  Playlist,
  PlaylistDetail,
  SearchResult,
  Song,
  SubsonicClient,
} from "@/api/subsonic";
import { shuffle } from "@/lib/format";

const ARTISTS = [
  "The Midnight Waves",
  "Cobalt Static",
  "Neon Harbor",
  "Aurora Fields",
  "Velvet Meridian",
  "Static Bloom",
  "Polar Echo",
  "Chrome Hearts",
];

const ALBUM_NAMES = [
  "Fade to Blue",
  "Midnight Drive",
  "Glass Hearts",
  "Neon Skyline",
  "Golden Hour",
  "Signal Lost",
  "Northern Lights",
  "Paper Planets",
  "Wildfire",
  "Half Light",
  "Dream Sequence",
  "Low Light",
  "Satellites",
  "Echoes in Static",
  "After the Rain",
  "Violet Hours",
  "Carbon Sky",
  "Soft Focus",
  "Haze",
  "Chrome Horizon",
];

const SONG_TITLES = [
  "Fade to Blue",
  "Afterglow",
  "Midnight Drive",
  "Glass Hearts",
  "Signal Lost",
  "Northern Lights",
  "Slow Motion",
  "Wildfire",
  "Paper Planes",
  "Neon Skyline",
  "Ghost in the Static",
  "Golden Hour",
  "Half Light",
  "Drift Away",
  "Echoes",
  "Violet Hours",
  "Carbon",
  "Dream Sequence",
  "After the Rain",
  "Low Light",
  "Satellites",
  "Runaway",
  "Haze",
  "Lights Out",
  "Meridian",
  "Soft Focus",
  "Chrome Hearts",
  "Midnight City",
  "Distant Signal",
  "Solar Flare",
];

const GENRES = [
  "Synthwave",
  "Indie Rock",
  "Dream Pop",
  "Electronica",
  "Ambient",
  "Post-Punk",
];

const PLAYLIST_NAMES = [
  "Chill Vibes",
  "Late Night Drive",
  "Deep Focus",
  "Workout Mix",
];

interface DemoAlbum {
  id: string;
  name: string;
  artist: string;
  artistId: string;
  coverArt: string;
  genre: string;
  year: number;
  songCount: number;
  duration: number;
  starred?: string;
  songs: Song[];
}

function buildCatalog() {
  const albums: DemoAlbum[] = [];
  const songs: Song[] = [];

  ALBUM_NAMES.forEach((name, i) => {
    const artist = ARTISTS[i % ARTISTS.length];
    const artistId = `artist-${i % ARTISTS.length}`;
    const id = `album-${i}`;
    const tracks: Song[] = Array.from({ length: 8 + (i % 3) }, (_, t) => {
      const duration = 140 + ((i * 37 + t * 53) % 150);
      const song: Song = {
        id: `song-${i}-${t}`,
        title: SONG_TITLES[(i * 7 + t * 5) % SONG_TITLES.length],
        album: name,
        artist,
        albumId: id,
        artistId,
        coverArt: `cover-${i}`,
        genre: GENRES[i % GENRES.length],
        year: 2015 + (i % 10),
        duration,
        track: t + 1,
        discNumber: 1,
        suffix: i % 2 === 0 ? "flac" : "mp3",
        contentType: i % 2 === 0 ? "audio/flac" : "audio/mpeg",
        bitRate: i % 2 === 0 ? 941 : 320,
        path: `/music/${name}/${String(t + 1).padStart(2, "0")} ${SONG_TITLES[(i * 7 + t * 5) % SONG_TITLES.length]}.${i % 2 === 0 ? "flac" : "mp3"}`,
        starred: t === 0 && i % 3 === 0 ? "demo" : undefined,
      };
      songs.push(song);
      return song;
    });
    albums.push({
      id,
      name,
      artist,
      artistId,
      coverArt: `cover-${i}`,
      genre: GENRES[i % GENRES.length],
      year: 2015 + (i % 10),
      songCount: tracks.length,
      duration: tracks.reduce((sum, s) => sum + (s.duration ?? 0), 0),
      starred: i % 4 === 0 ? "demo" : undefined,
      songs: tracks,
    });
  });

  return { albums, songs };
}

function hash(input: string): number {
  let h = 0;
  for (const ch of input) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/** Deterministic gradient cover as an inline SVG data URI. */
function coverDataUrl(id: string, size: number): string {
  const seed = hash(id);
  const hue = seed % 360;
  const initials = (id.split("-").slice(1).join(" ").split(" ")[0] ?? "A")
    .slice(0, 2)
    .toUpperCase();
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'>` +
    `<defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'>` +
    `<stop offset='0' stop-color='hsl(${hue},72%,46%)'/>` +
    `<stop offset='1' stop-color='hsl(${(hue + 45) % 360},72%,24%)'/>` +
    `</linearGradient></defs>` +
    `<rect width='${size}' height='${size}' fill='url(#g)'/>` +
    `<text x='50%' y='50%' font-family='sans-serif' font-weight='700' ` +
    `font-size='${Math.round(size * 0.32)}' fill='rgba(255,255,255,0.85)' ` +
    `text-anchor='middle' dominant-baseline='central'>${initials}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function streamFor(songId: string): string {
  const n = 1 + (hash(songId) % 16);
  return `https://www.soundhelix.com/examples/mp3/SoundHelix-Song-${n}.mp3`;
}

function toAlbumView(a: DemoAlbum): Album {
  return {
    id: a.id,
    name: a.name,
    artist: a.artist,
    artistId: a.artistId,
    coverArt: a.coverArt,
    genre: a.genre,
    year: a.year,
    songCount: a.songCount,
    duration: a.duration,
    starred: a.starred,
  };
}

export function createMockClient(): SubsonicClient {
  const { albums, songs } = buildCatalog();

  const playlists: PlaylistDetail[] = PLAYLIST_NAMES.map((name, i) => {
    const list = shuffle(songs).slice(0, 8 + i * 4);
    return {
      id: `playlist-${i}`,
      name,
      owner: "demo",
      comment: i % 2 === 0 ? "Hand-picked demo tracks" : undefined,
      songCount: list.length,
      duration: list.reduce((sum, s) => sum + (s.duration ?? 0), 0),
      songs: list,
    };
  });

  const DEMO_LYRICS = [
    "Woke up with the sun on the windowpane",
    "Every color bleeding through the rain",
    "We were chasing signals across the line",
    "Holding on to moments lost in time",
    "Under neon skies we found our way",
    "Golden hour slipping into grey",
    "If we never land, that's alright",
    "We'll keep drifting through the night",
    "Slow motion, we're floating on a wave",
    "Every heartbeat is a secret that we save",
    "Come tomorrow we will start again",
    "Running wild until the end",
  ];

  function lyricsFor(): {
    synced: boolean;
    lines: { start: number; value: string }[];
  } {
    const beat = 4200;
    return {
      synced: true,
      lines: DEMO_LYRICS.map((value, i) => ({
        start: i * beat + (i % 2) * 300,
        value,
      })),
    };
  }

  const client = {
    ping: async (): Promise<boolean> => true,
    getAlbumList2: async (
      type: string,
      size = 48,
      _offset = 0,
      genre?: string,
    ): Promise<Album[]> => {
      let list = genre
        ? albums.filter((a) => a.genre === genre)
        : [...albums];
      switch (type) {
        case "random":
          list = shuffle(list);
          break;
        case "alphabeticalByName":
          list.sort((a, b) => a.name.localeCompare(b.name));
          break;
        case "alphabeticalByArtist":
          list.sort((a, b) => a.artist.localeCompare(b.artist));
          break;
        case "frequent":
        case "recent":
        case "highest":
          list = [...list].reverse();
          break;
        case "starred":
          list = list.filter((a) => a.starred);
          break;
        default:
          break;
      }
      return list.slice(0, size).map(toAlbumView);
    },

    getAlbum: async (id: string): Promise<Album & { songs: Song[] }> => {
      const a = albums.find((x) => x.id === id) ?? albums[0];
      return { ...toAlbumView(a), songs: a.songs };
    },

    getArtist: async (id: string): Promise<Artist & { albums?: Album[] }> => {
      const artist = albums.find((a) => a.artistId === id);
      const name = artist?.artist ?? ARTISTS[0];
      return {
        id,
        name,
        albumCount: albums.filter((a) => a.artistId === id).length,
        albums: albums.filter((a) => a.artistId === id).map(toAlbumView),
      };
    },

    getArtists: async (): Promise<ArtistIndex[]> => {
      const buckets = new Map<string, Artist[]>();
      ARTISTS.forEach((name, i) => {
        const letter = name.charAt(0).toUpperCase();
        const artist: Artist = {
          id: `artist-${i}`,
          name,
          albumCount: albums.filter((a) => a.artistId === `artist-${i}`).length,
        };
        const arr = buckets.get(letter) ?? [];
        arr.push(artist);
        buckets.set(letter, arr);
      });
      return [...buckets.entries()]
        .map(([name, artist]) => ({ name, artist }))
        .sort((a, b) => a.name.localeCompare(b.name));
    },

    getRandomSongs: async (size = 24): Promise<Song[]> =>
      shuffle(songs).slice(0, size),

    getStarred2: async () => ({
      albums: albums.filter((a) => a.starred).map(toAlbumView),
      artists: [],
      songs: songs.filter((s) => s.starred),
    }),

    search3: async (
      query: string,
      opts: { albums?: number; artists?: number; songs?: number } = {},
    ): Promise<SearchResult> => {
      const q = query.toLowerCase();
      const matches = <T extends { name?: string; artist?: string; title?: string }>(
        list: T[],
        fields: (keyof T)[],
      ) => list.filter((item) =>
        fields.some((f) => String(item[f] ?? "").toLowerCase().includes(q)),
      );
      return {
        albums: matches(albums, ["name", "artist"]).slice(0, opts.albums ?? 20).map(toAlbumView),
        artists: matches(
          ARTISTS.map((name, i) => ({ id: `artist-${i}`, name })),
          ["name"],
        ).slice(0, opts.artists ?? 20),
        songs: matches(songs, ["title", "artist", "album"]).slice(0, opts.songs ?? 20),
      };
    },

    getPlaylists: async (): Promise<Playlist[]> => playlists,

    getPlaylist: async (id: string): Promise<PlaylistDetail> =>
      playlists.find((p) => p.id === id) ?? playlists[0],

    getSong: async (id: string): Promise<Song> =>
      songs.find((s) => s.id === id) ?? songs[0],

    getGenres: async (): Promise<
      { name?: string; albumCount?: number; songCount?: number }[]
    > => {
      const seen = new Map<string, number>();
      for (const a of albums) seen.set(a.genre, (seen.get(a.genre) ?? 0) + 1);
      return GENRES.map((g) => ({
        name: g,
        albumCount: seen.get(g) ?? 0,
        songCount: songs.filter((s) => s.genre === g).length,
      }));
    },

    getLyrics: async (): Promise<unknown> => lyricsFor(),

    getNowPlaying: async (): Promise<unknown[]> => [],

    star: async (): Promise<void> => {},
    unstar: async (): Promise<void> => {},
    scrobble: async (): Promise<void> => {},

    createPlaylist: async (
      name: string,
      comment?: string,
      songIds: string[] = [],
    ): Promise<Playlist> => {
      const list = songs.filter((s) => songIds.includes(s.id));
      const created: PlaylistDetail = {
        id: `playlist-${Date.now()}`,
        name,
        comment,
        owner: "demo",
        songCount: list.length,
        duration: list.reduce((sum, s) => sum + (s.duration ?? 0), 0),
        songs: list,
      };
      playlists.unshift(created);
      return created;
    },

    updatePlaylist: async (
      id: string,
      opts: {
        name?: string;
        comment?: string;
        songIdsToAdd?: string[];
        songIndexesToRemove?: number[];
      },
    ): Promise<void> => {
      const p = playlists.find((x) => x.id === id);
      if (!p) return;
      const current = p.songs ?? [];
      let next = current;
      if (opts.songIndexesToRemove?.length) {
        const remove = new Set(opts.songIndexesToRemove);
        next = current.filter((_, i) => !remove.has(i));
      }
      if (opts.songIdsToAdd?.length) {
        next = [...next, ...songs.filter((s) => opts.songIdsToAdd!.includes(s.id))];
      }
      p.name = opts.name ?? p.name;
      p.comment = opts.comment !== undefined ? opts.comment : p.comment;
      p.songs = next;
      p.songCount = next.length;
      p.duration = next.reduce((sum, s) => sum + (s.duration ?? 0), 0);
    },

    reorderPlaylist: async (
      id: string,
      orderedSongIds: string[],
    ): Promise<void> => {
      const p = playlists.find((x) => x.id === id);
      if (!p) return;
      const byId = new Map((p.songs ?? []).map((s) => [s.id, s]));
      p.songs = orderedSongIds
        .map((sid) => byId.get(sid))
        .filter((s): s is Song => !!s);
      p.songCount = p.songs.length;
      p.duration = p.songs.reduce((sum, s) => sum + (s.duration ?? 0), 0);
    },

    deletePlaylist: async (id: string): Promise<void> => {
      const i = playlists.findIndex((p) => p.id === id);
      if (i !== -1) playlists.splice(i, 1);
    },

    streamUrl: (id: string) => streamFor(id),
    coverUrl: (id: string, size = 400) => coverDataUrl(id, size),
    downloadUrl: (id: string) => streamFor(id),
  } as unknown as SubsonicClient;

  return client;
}