import type { ReactNode } from "react";
import { useMemo } from "react";
import type { Album, Song } from "@/api/subsonic";
import { AlbumCard } from "@/components/AlbumCard";
import { Artwork } from "@/components/Artwork";
import { ChevronRightIcon, HeartIcon, PauseIcon, PlayIcon } from "@/components/icons";
import { AlbumGridSkeleton } from "@/components/States";
import { DISCOVERY_MODES } from "@/engine";
import type { DiscoveryModeId } from "@/engine";
import { hashString, seededRandom } from "@/engine";
import { usePlayAlbum } from "@/hooks/usePlayAlbum";
import { loadHistory, recentDistinct, type HistoryEntry } from "@/lib/history";
import { useMadeForYou } from "@/lib/recs/useMadeForYou";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Good night";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  if (h < 21) return "Good evening";
  return "Good night";
}

function entryToSong(e: HistoryEntry): Song {
  return {
    id: e.id,
    title: e.title,
    album: e.album,
    artist: e.artist,
    albumId: e.albumId,
    artistId: e.artistId,
    coverArt: e.coverArt,
    duration: e.duration,
  };
}

/** Saved playback progress (0..1) for a track, when one exists. */
function savedProgress(id: string, duration?: number): number | undefined {
  if (!duration || duration <= 0) return undefined;
  try {
    const pos = Number(localStorage.getItem(`hypersonic:pos:${id}`));
    if (Number.isFinite(pos) && pos > 1) return Math.min(1, pos / duration);
  } catch {
    // ignore
  }
  return undefined;
}

interface HeroItem {
  id: string;
  title: string;
  artist: string;
  album?: string;
  albumId?: string;
  coverArt?: string;
  duration?: number;
}

function Hero({
  artwork,
  bgArt,
  label,
  title,
  subtitle,
  playing = false,
  progress,
  onPlay,
  onClick,
  actions,
  playLabel = "Play",
}: {
  artwork: ReactNode;
  bgArt?: string;
  label?: ReactNode;
  title: ReactNode;
  subtitle: ReactNode;
  playing?: boolean;
  progress?: number;
  onPlay: () => void;
  /** Clicking the card itself (e.g. opens the playlist / album). */
  onClick?: () => void;
  actions?: ReactNode;
  playLabel?: string;
}) {
  const clickable = !!onClick;
  return (
    <div
      role={clickable ? "button" : undefined}
      tabIndex={clickable ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        clickable
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      className={`relative mt-6 overflow-hidden rounded-xl border border-edge ${
        clickable ? "cursor-pointer focus-visible:outline-2 focus-visible:outline-accent" : ""
      }`}
    >
      {bgArt && (
        <Artwork
          art={bgArt}
          alt=""
          size={800}
          className="absolute inset-0 h-full w-full scale-125 object-cover opacity-20 blur-2xl"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-[rgb(var(--surface-card))] via-[rgb(var(--surface-card))/90] to-[rgb(var(--surface-card))/60]" />
      <div className="relative flex items-center gap-6 p-6 sm:gap-8 sm:p-10">
        <div className="shrink-0">{artwork}</div>
        <div className="min-w-0 flex-1">
          {label != null && <div className="label mb-2">{label}</div>}
          <h2 className="truncate font-display text-2xl font-bold leading-tight tracking-tight text-strong sm:text-4xl">
            {title}
          </h2>
          <p className="mt-2 truncate text-sm text-mute">{subtitle}</p>
          {progress != null && (
            <div className="mt-4 h-1 w-40 overflow-hidden rounded-full bg-white/10 sm:w-56">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${Math.min(100, progress * 100)}%` }}
              />
            </div>
          )}
          <div
            className="mt-6 flex flex-wrap items-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <button type="button" className="btn btn-primary" onClick={onPlay}>
              {playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
              {playing ? "Pause" : playLabel}
            </button>
            {actions}
          </div>
        </div>
      </div>
    </div>
  );
}

function HeroSkeleton() {
  return (
    <div className="mt-6 flex animate-pulse items-center gap-6 rounded-xl border border-edge bg-card p-6 sm:p-10">
      <div className="aspect-square w-28 shrink-0 rounded-lg bg-hover sm:w-36 lg:w-44" />
      <div className="w-full space-y-3">
        <div className="h-3 w-24 bg-hover" />
        <div className="h-7 w-2/3 bg-hover" />
        <div className="h-3 w-1/3 bg-hover" />
        <div className="mt-4 h-9 w-28 rounded-lg bg-hover" />
      </div>
    </div>
  );
}


const BASE_NEONS = ["#B8FF4A", "#22D3EE", "#FBBF24", "#A78BFA", "#F472B6"] as const;
const TTL_MS = 10 * 3600 * 1000;

function shuffledNeonMap(): Record<string, string> {
  const windowId = Math.floor(Date.now() / TTL_MS);
  const rnd = seededRandom(hashString(String(windowId)));
  const colors = [...BASE_NEONS];
  for (let i = colors.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [colors[i], colors[j]] = [colors[j], colors[i]];
  }
  const map: Record<string, string> = {};
  DISCOVERY_MODES.forEach((m, i) => {
    map[m.id] = colors[i % colors.length];
  });
  return map;
}

/** One personalized playlist tile on Home (For You, Discover, Throwbacks, …). */
function ModePlaylistCard({
  label,
  modeId,
  description,
  songs,
  coverArt,
  onOpen,
  onPlay,
}: {
  label: string;
  modeId: string;
  description: string;
  songs: Song[];
  coverArt?: string;
  onOpen: () => void;
  onPlay: () => void;
}) {
  const shuffled = shuffledNeonMap();
  const bg = shuffled[modeId] ?? "#B8FF4A";
  const n = parseInt(bg.slice(1), 16);
  const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
  const dark = lum < 0.52;
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen();
        }
      }}
      className="group cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
    >
      <div className="relative aspect-square overflow-hidden rounded-xl border border-white/5 bg-card shadow-sm">
        {coverArt ? (
          <Artwork art={coverArt} alt={label} size={320} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-accent/20 via-card to-hover">
            <span className="text-2xl font-bold tracking-tight text-mute">{label[0]}</span>
          </div>
        )}
        {/* bottom overlay — solid neon, no border/glow */}
        <div
          className="absolute inset-x-2 bottom-2 flex items-center rounded-lg px-3 py-2.5"
          style={{ background: bg }}
        >
          <span
            className="truncate text-sm font-bold leading-none tracking-tight"
            style={{ color: dark ? "#fff" : "#0B0B0D" }}
          >
            {label}
          </span>
        </div>
        <div className="absolute inset-0 bg-black/0 transition duration-200 group-hover:bg-black/15" />
        <div className="absolute inset-0 flex items-center justify-center">
          <button
            type="button"
            aria-label={`Play ${label}`}
            disabled={songs.length === 0}
            onClick={(e) => {
              e.stopPropagation();
              onPlay();
            }}
            className="flex h-11 w-11 scale-75 items-center justify-center rounded-full opacity-0 shadow-lg transition duration-200 group-hover:scale-100 group-hover:opacity-100 focus-visible:scale-100 focus-visible:opacity-100 disabled:hidden"
            style={{ background: "var(--color-accent)", color: "var(--accent-ink)" }}
          >
            <PlayIcon size={18} />
          </button>
        </div>
      </div>
      <div className="mt-2.5">
        <div className="truncate text-sm font-semibold text-strong transition group-hover:text-accent">
          {label}
        </div>
        <div className="truncate text-xs text-mute">{description}</div>
      </div>
    </div>
  );
}

function SectionHeader({
  title,
  onSeeAll,
}: {
  title: ReactNode;
  onSeeAll?: () => void;
}) {
  return (
    <div className="mb-4 mt-10 flex items-end justify-between first:mt-0">
      <h2 className="font-display text-xl font-bold tracking-tight text-strong sm:text-2xl">
        {title}
      </h2>
      {onSeeAll && (
        <button
          type="button"
          onClick={onSeeAll}
          className="label flex items-center gap-1 text-accent transition hover:opacity-80"
        >
          See all
          <ChevronRightIcon size={13} />
        </button>
      )}
    </div>
  );
}

function TrackCard({
  entry,
  onPlay,
  onOpen,
}: {
  entry: HistoryEntry;
  onPlay: () => void;
  onOpen: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex items-center gap-3 rounded-lg border border-edge bg-card p-2.5 text-left transition duration-200 hover:bg-hover"
    >
      <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-md">
        <Artwork
          art={entry.coverArt}
          alt={entry.title}
          size={160}
          className="h-full w-full object-cover transition duration-200 group-hover:brightness-90"
        />
        <span
          onClick={(e) => {
            e.stopPropagation();
            onPlay();
          }}
          className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition duration-200 group-hover:opacity-100"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-accent text-[var(--accent-ink)] shadow-lg">
            <PlayIcon size={14} />
          </span>
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-strong transition group-hover:text-accent">
          {entry.title}
        </div>
        <div className="truncate text-xs text-mute">{entry.artist}</div>
      </div>
    </button>
  );
}

function TrackGrid({
  entries,
  onOpen,
  onPlay,
}: {
  entries: HistoryEntry[];
  onOpen: (e: HistoryEntry) => void;
  onPlay: (e: HistoryEntry) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {entries.map((e) => (
        <TrackCard
          key={`${e.id}-${e.playedAt}`}
          entry={e}
          onPlay={() => onPlay(e)}
          onOpen={() => onOpen(e)}
        />
      ))}
    </div>
  );
}

function AlbumGrid({
  albums,
  onOpen,
  onPlay,
}: {
  albums: Album[];
  onOpen: (a: Album) => void;
  onPlay: (a: Album) => void;
}) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {albums.map((a) => (
        <AlbumCard
          key={a.id}
          album={a}
          onOpen={() => onOpen(a)}
          onPlay={() => onPlay(a)}
        />
      ))}
    </div>
  );
}

export function HomeView() {
  const { client, navigate } = useApp();
  const playAlbum = usePlayAlbum();
  const { current, playing, currentTime, duration, play, toggle } = usePlayer();

  const newest = useAsync(() => client!.getAlbumList2("newest", 12), [client]);
  const random = useAsync(() => client!.getAlbumList2("random", 12), [client]);
  const favorites = useAsync(() => client!.getStarred2(), [client]);
  const genres = useAsync(() => client!.getGenres(), [client]);
  const { songs: recommendedSongs, loading: recsLoading, modeSongs } = useMadeForYou();

  const recent = recentDistinct(10);
  const totalHistory = loadHistory();
  const hasHistory = totalHistory.length > 0 || !!current;
  const hasRecs = recommendedSongs.length > 0;

  // modeSongs is frozen for 10h — cheap, already cached in the hook.

  // Pick a unique cover per playlist so no two cards show the same art.
  const modeCovers = useMemo(() => {
    const used = new Set<string>();
    const map = new Map<DiscoveryModeId, string | undefined>();
    for (const m of DISCOVERY_MODES) {
      const songs = modeSongs.get(m.id) ?? [];
      let cover: string | undefined;
      for (const s of songs) {
        if (s.coverArt && !used.has(s.coverArt)) {
          cover = s.coverArt;
          break;
        }
      }
      if (!cover) cover = songs.find((s) => s.coverArt)?.coverArt;
      if (cover) used.add(cover);
      map.set(m.id, cover);
    }
    return map;
  }, [modeSongs]);

  const hero: HeroItem | null =
    current ?? (recent[0] ? entryToSong(recent[0]) : null);
  const heroLive = !!current;
  const heroProgress = heroLive
    ? duration > 0
      ? currentTime / duration
      : undefined
    : hero
      ? savedProgress(hero.id, hero.duration)
      : undefined;

  // Home priorities:
  //   1. "Made for you" replaces "Continue listening" once recommendations are ready.
  //   2. "Continue listening" while training runs in the background.
  //   3. New users (no history yet) simply start at "Recently added" below.
  const heroIsTrack = !hasRecs;
  const recentStart = heroIsTrack ? 1 : 0;
  const showRecent = recent.length > recentStart;

  return (
    <div className="p-6 sm:p-8">
      <div>
        <h1 className="page-title">{greeting()}</h1>
        <p className="mt-1 text-sm text-mute">Your library, ready when you are.</p>
      </div>

      {hasRecs ? (
        <section className="mt-6">
          <SectionHeader
            title="Made for you"
            onSeeAll={() => navigate({ kind: "made-for-you" })}
          />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {DISCOVERY_MODES.map((m) => {
              const songs = modeSongs.get(m.id) ?? [];
              return (
                <ModePlaylistCard
                  key={m.id}
                  label={m.label}
                  modeId={m.id}
                  description={m.description}
                  songs={songs}
                  coverArt={modeCovers.get(m.id)}
                  onOpen={() => navigate({ kind: "made-for-you", mode: m.id })}
                  onPlay={() => play(songs)}
                />
              );
            })}
          </div>
        </section>
      ) : current ? (
        <Hero
          artwork={
            <Artwork
              art={current.coverArt}
              alt={current.title}
              size={400}
              className="aspect-square w-28 shrink-0 rounded-lg object-cover shadow-2xl sm:w-36 lg:w-44"
            />
          }
          bgArt={current.coverArt}
          label={playing ? "Now playing" : "Paused"}
          title={current.title}
          subtitle={`${current.artist}${current.album ? ` · ${current.album}` : ""}`}
          playing={playing}
          progress={heroProgress}
          onPlay={() => toggle()}
          onClick={
            current.albumId
              ? () => navigate({ kind: "album", id: current.albumId! })
              : undefined
          }
        />
      ) : recsLoading ? (
        <HeroSkeleton />
      ) : hasHistory && hero ? (
        <Hero
          artwork={
            <Artwork
              art={hero.coverArt}
              alt={hero.title}
              size={400}
              className="aspect-square w-28 shrink-0 rounded-lg object-cover shadow-2xl sm:w-36 lg:w-44"
            />
          }
          bgArt={hero.coverArt}
          label="Continue listening"
          title={hero.title}
          subtitle={`${hero.artist}${hero.album ? ` · ${hero.album}` : ""}`}
          playing={false}
          progress={heroProgress}
          onPlay={() => play([entryToSong(recent[0] as HistoryEntry)])}
          onClick={
            hero.albumId
              ? () => navigate({ kind: "album", id: hero.albumId! })
              : undefined
          }
        />
      ) : null}

      {showRecent && (
        <>
          <SectionHeader
            title="Recently played"
            onSeeAll={() => navigate({ kind: "history" })}
          />
          <TrackGrid
            entries={recent.slice(recentStart, recentStart + 9)}
            onPlay={(e) => play([entryToSong(e)])}
            onOpen={(e) =>
              e.albumId
                ? navigate({ kind: "album", id: e.albumId })
                : undefined
            }
          />
        </>
      )}

      {newest.data && newest.data.length > 0 && (
        <>
          <SectionHeader
            title="Recently added"
            onSeeAll={() => navigate({ kind: "recently-added" })}
          />
          <AlbumGrid
            albums={newest.data.slice(0, 12)}
            onOpen={(a) => navigate({ kind: "album", id: a.id })}
            onPlay={(a) => void playAlbum(a.id)}
          />
        </>
      )}

      {newest.loading && (
        <>
          <SectionHeader title="Recently added" />
          <AlbumGridSkeleton n={12} />
        </>
      )}

      {favorites.data && favorites.data.albums.length > 0 && (
        <>
          <SectionHeader
            title={
              <span className="inline-flex items-center gap-1.5">
                <HeartIcon size={15} className="text-accent" />
                Your favorites
              </span>
            }
            onSeeAll={() => navigate({ kind: "favorites" })}
          />
          <AlbumGrid
            albums={favorites.data.albums.slice(0, 6)}
            onOpen={(a) => navigate({ kind: "album", id: a.id })}
            onPlay={(a) => void playAlbum(a.id)}
          />
        </>
      )}

      {random.data && random.data.length > 0 && (
        <>
          <SectionHeader title="Worth a spin" />
          <AlbumGrid
            albums={random.data}
            onOpen={(a) => navigate({ kind: "album", id: a.id })}
            onPlay={(a) => void playAlbum(a.id)}
          />
        </>
      )}
      {random.loading && (
        <>
          <SectionHeader title="Worth a spin" />
          <AlbumGridSkeleton n={12} />
        </>
      )}

      {genres.data && genres.data.length > 0 && (
        <>
          <SectionHeader
            title="Browse by genre"
            onSeeAll={() => navigate({ kind: "library", tab: "genres" })}
          />
          <div className="flex flex-wrap gap-2">
            {genres.data.slice(0, 14).map((g) => (
              <button
                key={g.name}
                type="button"
                onClick={() => navigate({ kind: "library", tab: "genres" })}
                className="rounded-full border border-edge bg-card px-4 py-1.5 text-sm text-strong transition hover:bg-hover"
              >
                {g.name}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}