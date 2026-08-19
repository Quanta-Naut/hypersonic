import type { ReactNode } from "react";
import { useState } from "react";
import type { Album, Song } from "@/api/subsonic";
import { AlbumCard } from "@/components/AlbumCard";
import { Artwork } from "@/components/Artwork";
import {
  ChevronRightIcon,
  HeartIcon,
  ListIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  ShuffleIcon,
  SparklesIcon,
} from "@/components/icons";
import { PlaylistArt } from "@/components/PlaylistArt";
import { AlbumGridSkeleton } from "@/components/States";
import { usePlayAlbum } from "@/hooks/usePlayAlbum";
import { shuffle } from "@/lib/format";
import { loadHistory, recentDistinct, type HistoryEntry } from "@/lib/history";
import { useMadeForYou, saveMadeForYouPlaylist } from "@/lib/recs/useMadeForYou";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";
import { useToast } from "@/state/ToastContext";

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
  item,
  label,
  playing,
  progress,
  onPlay,
  onOpenAlbum,
}: {
  item: HeroItem;
  label: string;
  playing?: boolean;
  progress?: number;
  onPlay: () => void;
  onOpenAlbum?: () => void;
}) {
  return (
    <div className="relative mt-6 overflow-hidden rounded-xl border border-edge">
      <Artwork
        art={item.coverArt}
        alt=""
        size={800}
        className="absolute inset-0 h-full w-full scale-125 object-cover opacity-20 blur-2xl"
      />
      <div className="absolute inset-0 bg-gradient-to-r from-[rgb(var(--surface-card))] via-[rgb(var(--surface-card))/90] to-[rgb(var(--surface-card))/60]" />
      <div className="relative flex items-center gap-6 p-6 sm:gap-8 sm:p-10">
        <Artwork
          art={item.coverArt}
          alt={item.title}
          size={400}
          className="aspect-square w-28 shrink-0 rounded-lg object-cover shadow-2xl sm:w-36 lg:w-44"
        />
        <div className="min-w-0">
          <div className="label mb-2">{label}</div>
          <h2 className="truncate font-display text-2xl font-bold leading-tight tracking-tight text-strong sm:text-4xl">
            {item.title}
          </h2>
          <p className="mt-2 truncate text-sm text-mute">
            {item.artist}
            {item.album ? ` · ${item.album}` : ""}
          </p>
          {progress != null && (
            <div className="mt-4 h-1 w-40 overflow-hidden rounded-full bg-white/10 sm:w-56">
              <div
                className="h-full rounded-full bg-accent"
                style={{ width: `${Math.min(100, progress * 100)}%` }}
              />
            </div>
          )}
          <div className="mt-6 flex items-center gap-2">
            <button type="button" className="btn btn-primary" onClick={onPlay}>
              {playing ? <PauseIcon size={16} /> : <PlayIcon size={16} />}
              {playing ? "Pause" : "Play"}
            </button>
            {onOpenAlbum && (
              <button type="button" className="btn btn-ghost" onClick={onOpenAlbum}>
                Open album
              </button>
            )}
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


/** "Made for you" playlist hero shown at the top of Home when recommendations are ready. */
function MadeForYouHero({
  songs,
  onPlayAll,
  onShuffle,
  onOpen,
}: {
  songs: Song[];
  onPlayAll: () => void;
  onShuffle: () => void;
  onOpen: () => void;
}) {
  const { client, navigate } = useApp();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving || songs.length === 0) return;
    setSaving(true);
    try {
      const p = await saveMadeForYouPlaylist(client!, songs);
      toast(p.name === "Made for you" ? "Playlist updated" : "Playlist saved", "success");
      navigate({ kind: "playlist", id: p.id });
    } catch {
      toast("Couldn't save the playlist", "error");
    } finally {
      setSaving(false);
    }
  };

  const bgCover = songs[0]?.coverArt;

  return (
    <div className="relative mt-6 overflow-hidden rounded-xl border border-edge">
      {bgCover && (
        <Artwork
          art={bgCover}
          alt=""
          size={800}
          className="absolute inset-0 h-full w-full scale-125 object-cover opacity-20 blur-2xl"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-[rgb(var(--surface-card))] via-[rgb(var(--surface-card))/90] to-[rgb(var(--surface-card))/60]" />
      <div className="relative flex items-center gap-6 p-6 sm:gap-8 sm:p-10">
        <PlaylistArt
          songs={songs}
          size="xl"
          className="aspect-square w-28 shrink-0 rounded-lg object-cover shadow-2xl sm:w-36 lg:w-44"
        />
        <div className="min-w-0">
          <div className="label mb-2 text-accent">Made for you</div>
          <h2 className="truncate font-display text-2xl font-bold leading-tight tracking-tight text-strong sm:text-4xl">
            Made for you
          </h2>
          <p className="mt-2 truncate text-sm text-mute">
            {songs.length} tracks picked from your listening habits
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-primary" onClick={onPlayAll}>
              <PlayIcon size={16} />
              Play
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={onShuffle}
              aria-label="Shuffle Made for you"
            >
              <ShuffleIcon size={16} />
              Shuffle
            </button>
            <button type="button" className="btn btn-ghost" onClick={onOpen}>
              <SparklesIcon size={16} />
              Open playlist
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void save()}
              disabled={saving}
              aria-label="Save Made for you as a playlist"
            >
              {saving ? (
                <ListIcon size={16} />
              ) : (
                <>
                  <PlusIcon size={16} />
                  Save
                </>
              )}
            </button>
          </div>
        </div>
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
  const { songs: recommendedSongs, loading: recsLoading } = useMadeForYou();

  const recent = recentDistinct(10);
  const totalHistory = loadHistory();
  const hasHistory = totalHistory.length > 0 || !!current;
  const hasRecs = recommendedSongs.length > 0;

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

  return (
    <div className="p-6 sm:p-8">
      <div>
        <h1 className="page-title">{greeting()}</h1>
        <p className="mt-1 text-sm text-mute">Your library, ready when you are.</p>
      </div>

      {hasRecs ? (
        <MadeForYouHero
          songs={recommendedSongs}
          onPlayAll={() => play(recommendedSongs)}
          onShuffle={() => play(shuffle(recommendedSongs))}
          onOpen={() => navigate({ kind: "made-for-you" })}
        />
      ) : recsLoading ? (
        <HeroSkeleton />
      ) : hasHistory && hero ? (
        <Hero
          item={hero}
          label={heroLive ? (playing ? "Now playing" : "Paused") : "Continue listening"}
          playing={heroLive ? playing : false}
          progress={heroProgress}
          onPlay={() =>
            heroLive
              ? toggle()
              : play([entryToSong(recent[0] as HistoryEntry)])
          }
          onOpenAlbum={
            hero.albumId ? () => navigate({ kind: "album", id: hero.albumId! }) : undefined
          }
        />
      ) : null}

      {hasRecs && recent.length > 0 && (
        <>
          <SectionHeader
            title="Recently played"
            onSeeAll={() => navigate({ kind: "history" })}
          />
          <TrackGrid
            entries={recent.slice(0, 9)}
            onPlay={(e) => play([entryToSong(e)])}
            onOpen={(e) =>
              e.albumId
                ? navigate({ kind: "album", id: e.albumId })
                : undefined
            }
          />
        </>
      )}

      {!hasRecs && hasHistory && recent.length > 1 && (
        <>
          <SectionHeader
            title="Recently played"
            onSeeAll={() => navigate({ kind: "history" })}
          />
          <TrackGrid
            entries={recent.slice(1, 10)}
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