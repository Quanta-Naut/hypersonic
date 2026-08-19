import type { ReactNode } from "react";
import { useMemo, useState } from "react";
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
import { AlbumGridSkeleton } from "@/components/States";
import { usePlayAlbum } from "@/hooks/usePlayAlbum";
import { shuffle } from "@/lib/format";
import { recentDistinct, type HistoryEntry } from "@/lib/history";
import { enrichHistory } from "@/lib/recs/adapter";
import { useRecs } from "@/lib/recs/useRecs";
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

/** "Made for you" playlist card shown at the top of Home. */
function MadeForYouPanel({
  songs,
  onPlayAll,
  onShuffle,
}: {
  songs: Song[];
  onPlayAll: () => void;
  onShuffle: () => void;
}) {
  const { client, navigate } = useApp();
  const { toast } = useToast();
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const p = await client!.createPlaylist(
        "Made for you",
        "A custom playlist based on your listening habits.",
        songs.map((s) => s.id),
      );
      toast("Playlist saved", "success");
      navigate({ kind: "playlist", id: p.id });
    } catch {
      toast("Couldn't save the playlist", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="group mt-6 flex items-center gap-4 rounded-xl border border-edge bg-card p-4 transition duration-200 hover:bg-hover sm:p-5">
      <button
        type="button"
        onClick={onPlayAll}
        className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-edge bg-hover text-accent transition group-hover:border-accent/40 sm:h-20 sm:w-20"
        aria-label="Play Made for you"
      >
        <SparklesIcon size={28} className="transition group-hover:scale-110" />
        <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 transition duration-200 group-hover:opacity-100">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-accent text-[var(--accent-ink)] shadow-lg">
            <PlayIcon size={16} />
          </span>
        </span>
      </button>

      <button
        type="button"
        onClick={onPlayAll}
        className="min-w-0 flex-1 text-left"
        aria-label="Play Made for you"
      >
        <div className="label mb-1 text-accent">Made for you</div>
        <div className="truncate font-display text-base font-bold tracking-tight text-strong transition group-hover:text-accent sm:text-lg">
          Made for you
        </div>
        <div className="mt-0.5 text-xs text-mute">
          {songs.length} tracks · based on your listening
        </div>
      </button>

      <div className="flex shrink-0 items-center gap-1.5">
        <button type="button" className="btn btn-primary !px-3 !py-2 text-xs" onClick={onPlayAll}>
          <PlayIcon size={14} />
          Play
        </button>
        <button
          type="button"
          className="btn btn-ghost !px-3 !py-2 text-xs"
          onClick={onShuffle}
          aria-label="Shuffle Made for you"
        >
          <ShuffleIcon size={14} />
        </button>
        <button
          type="button"
          className="btn btn-ghost !px-3 !py-2 text-xs"
          onClick={() => void save()}
          disabled={saving}
          aria-label="Save Made for you as a playlist"
        >
          {saving ? (
            <ListIcon size={14} />
          ) : (
            <>
              <PlusIcon size={14} />
              Save
            </>
          )}
        </button>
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
  const songPool = useAsync(() => client!.getRandomSongs(200), [client]);

  const { events, metadata } = useMemo(
    () => enrichHistory(undefined, songPool.data ?? []),
    [songPool.data],
  );
  const recs = useRecs(events, metadata, { enabled: songPool.data != null });

  // Resolve recommended itemIds into playable Song objects.
  const recommendedSongs = useMemo(() => {
    if (!songPool.data) return [];
    const byId = new Map(songPool.data.map((s) => [s.id, s]));
    const out: Song[] = [];
    for (const item of recs.items) {
      const s = byId.get(item.itemId);
      if (s && !out.some((x) => x.id === s.id)) out.push(s);
    }
    return out;
  }, [recs.items, songPool.data]);

  const recent = recentDistinct(10);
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

      {!recs.loading && recommendedSongs.length > 0 ? (
        <MadeForYouPanel
          songs={recommendedSongs}
          onPlayAll={() => play(recommendedSongs)}
          onShuffle={() => play(shuffle(recommendedSongs))}
        />
      ) : hero ? (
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
      ) : newest.loading ? (
        <HeroSkeleton />
      ) : newest.data?.[0] ? (
        <Hero
          item={{
            id: newest.data[0].id,
            title: newest.data[0].name,
            artist: newest.data[0].artist,
            albumId: newest.data[0].id,
            coverArt: newest.data[0].coverArt,
          }}
          label="New release"
          onPlay={() => void playAlbum(newest.data![0].id)}
          onOpenAlbum={() =>
            navigate({ kind: "album", id: newest.data![0].id })
          }
        />
      ) : null}

      {recent.length > 1 && (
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