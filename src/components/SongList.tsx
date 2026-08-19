import { useEffect, useMemo, useRef, useState } from "react";
import type { Song } from "@/api/subsonic";
import { Artwork } from "@/components/Artwork";
import { HeartIcon, HeartOutlineIcon, MoreVerticalIcon, PlayIcon } from "@/components/icons";
import { Menu, useContextMenu } from "@/components/Menu";
import { useMediaActions } from "@/components/mediaActions";
import { formatTime } from "@/lib/format";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";
import { useToast } from "@/state/ToastContext";

interface SongListProps {
  songs: Song[];
  showAlbum?: boolean;
  showArtist?: boolean;
  showCover?: boolean;
}

function buildColumns(
  showCover: boolean,
  showArtist: boolean,
  showAlbum: boolean,
): string {
  const cols = ["2.25rem"];
  if (showCover) cols.push("2.5rem");
  cols.push("minmax(0, 1fr)");
  if (showArtist) cols.push("minmax(0, 0.7fr)");
  if (showAlbum) cols.push("minmax(0, 0.7fr)");
  cols.push("3.25rem");
  cols.push("2rem");
  return cols.join(" ");
}

export function SongList({
  songs,
  showAlbum = false,
  showArtist = true,
  showCover = false,
}: SongListProps) {
  const { client } = useApp();
  const { current, play, toggle } = usePlayer();
  const { toast } = useToast();
  const { songEntries } = useMediaActions();
  const activeRef = useRef<Song | null>(null);

  const initialFav = useMemo(
    () => new Set(songs.filter((s) => s.starred).map((s) => s.id)),
    [songs],
  );
  const [favorites, setFavorites] = useState<Set<string>>(initialFav);
  useEffect(() => setFavorites(initialFav), [initialFav]);

  const { open: openContext, menu } = useContextMenu(() =>
    activeRef.current
      ? songEntries(activeRef.current, {
          starred: favorites.has(activeRef.current.id),
          onToggleFavorite: (s) => void toggleFavorite(s),
        })
      : [],
  );

  const toggleFavorite = async (song: Song) => {
    const isFav = favorites.has(song.id);
    setFavorites((prev) => {
      const next = new Set(prev);
      if (isFav) next.delete(song.id);
      else next.add(song.id);
      return next;
    });
    toast(
      isFav ? "Removed from favorites" : "Added to favorites",
      isFav ? "default" : "success",
    );
    try {
      if (isFav) await client?.unstar([song.id]);
      else await client?.star([song.id]);
    } catch {
      setFavorites((prev) => {
        const next = new Set(prev);
        if (isFav) next.add(song.id);
        else next.delete(song.id);
        return next;
      });
      toast("Couldn't update favorites", "error");
    }
  };

  const columns = buildColumns(showCover, showArtist, showAlbum);
  const headerVisible = showArtist || showAlbum || showCover;

  return (
    <div className="w-full">
      {headerVisible && (
        <div
          className="grid items-center gap-3 border-b border-edge px-3 pb-2"
          style={{ gridTemplateColumns: columns }}
        >
          <span className="label text-center">#</span>
          {showCover && <span />}
          <span className="label">Title</span>
          {showArtist && <span className="label">Artist</span>}
          {showAlbum && <span className="label">Album</span>}
          <span className="label text-right">Time</span>
          <span />
        </div>
      )}

      <div>
        {songs.map((song, i) => {
          const isCurrent = current?.id === song.id;
          const isFav = favorites.has(song.id);
          return (
            <div
              key={song.id}
              onClick={() => (isCurrent ? toggle() : play(songs, i))}
              onContextMenu={(e) => {
                activeRef.current = song;
                openContext(e);
              }}
              className={`song-row group grid items-center gap-3 rounded-md px-3 py-2.5 text-sm transition hover:bg-hover ${
                isCurrent ? "bg-accent/[0.06]" : ""
              }`}
              style={{ gridTemplateColumns: columns }}
            >
              <div className="relative flex items-center justify-center">
                <span
                  className={`text-sm tabular-nums transition group-hover:opacity-0 ${
                    isCurrent ? "font-medium text-accent" : "text-mute"
                  }`}
                >
                  {song.track ?? i + 1}
                </span>
                <PlayIcon
                  size={15}
                  className="absolute text-accent opacity-0 group-hover:opacity-100"
                />
              </div>

              {showCover && (
                <Artwork
                  art={song.coverArt}
                  alt=""
                  size={48}
                  className="h-9 w-9 rounded object-cover"
                />
              )}

              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`truncate ${
                      isCurrent ? "font-medium text-accent" : "text-strong"
                    }`}
                  >
                    {song.title}
                  </span>
                  <button
                    type="button"
                    aria-label={isFav ? "Remove from favorites" : "Add to favorites"}
                    onClick={(e) => {
                      e.stopPropagation();
                      void toggleFavorite(song);
                    }}
                    className={`icon-btn h-6 w-6 ${
                      isFav ? "text-accent opacity-100" : "opacity-0 group-hover:opacity-100"
                    }`}
                  >
                    {isFav ? <HeartIcon size={14} /> : <HeartOutlineIcon size={14} />}
                  </button>
                </div>
              </div>

              {showArtist && (
                <span className="truncate text-mute">{song.artist}</span>
              )}
              {showAlbum && (
                <span className="truncate text-mute">{song.album}</span>
              )}
              <span className="text-right tabular-nums text-mute">
                {formatTime(song.duration)}
              </span>

              <div className="flex items-center justify-end">
                <Menu
                  label={`Actions for ${song.title}`}
                  entries={songEntries(song, {
                    starred: favorites.has(song.id),
                    onToggleFavorite: (s) => void toggleFavorite(s),
                  })}
                >
                  <MoreVerticalIcon size={17} />
                </Menu>
              </div>
            </div>
          );
        })}
      </div>

      {menu}
    </div>
  );
}