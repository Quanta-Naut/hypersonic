import { useEffect, useState } from "react";
import type { Album } from "@/api/subsonic";
import { Artwork } from "@/components/Artwork";
import { HeartIcon, HeartOutlineIcon, MoreVerticalIcon, PlayIcon } from "@/components/icons";
import { Menu, useContextMenu } from "@/components/Menu";
import { useMediaActions } from "@/components/mediaActions";
import { loadInterfacePrefs } from "@/lib/settings";
import { useApp } from "@/state/AppContext";
import { useToast } from "@/state/ToastContext";

interface AlbumCardProps {
  album: Album;
  onOpen: () => void;
  onPlay: () => void;
}

export function AlbumCard({ album, onOpen, onPlay }: AlbumCardProps) {
  const { client } = useApp();
  const { toast } = useToast();
  const { albumEntries } = useMediaActions();
  const [favorite, setFavorite] = useState(!!album.starred);
  useEffect(() => setFavorite(!!album.starred), [album.starred]);
  const prefs = loadInterfacePrefs();

  const { open: openContext, menu } = useContextMenu(() =>
    albumEntries(album, {
      starred: favorite,
      onToggleFavorite: () => void toggleFavorite(),
    }),
  );

  const toggleFavorite = async () => {
    const next = !favorite;
    setFavorite(next);
    toast(next ? "Added to favorites" : "Removed from favorites", next ? "success" : "default");
    try {
      if (next) await client?.star([album.id]);
      else await client?.unstar([album.id]);
    } catch {
      setFavorite(!next);
      toast("Couldn't update favorites", "error");
    }
  };

  return (
    <div
      className="group cursor-pointer"
      onClick={onOpen}
      onContextMenu={(e) => openContext(e)}
    >
      <div className="relative overflow-hidden rounded-lg">
        <Artwork
          art={album.coverArt}
          alt={album.name}
          size={320}
          className="aspect-square w-full object-cover transition duration-200 group-hover:brightness-[0.85]"
        />
        <div className="absolute right-2 top-2 flex translate-y-1 flex-col gap-1 opacity-0 transition duration-200 group-hover:translate-y-0 group-hover:opacity-100">
          <button
            type="button"
            aria-label={favorite ? "Remove from favorites" : "Add to favorites"}
            onClick={(e) => {
              e.stopPropagation();
              void toggleFavorite();
            }}
            className="flex h-9 w-9 items-center justify-center rounded-lg bg-black/40 text-strong backdrop-blur transition hover:bg-black/60"
          >
            {favorite ? <HeartIcon size={16} className="text-accent" /> : <HeartOutlineIcon size={16} />}
          </button>
          <Menu
            label={`Actions for ${album.name}`}
            className="!bg-black/40 !text-strong backdrop-blur hover:!bg-black/60"
            entries={albumEntries(album, {
              starred: favorite,
              onToggleFavorite: () => void toggleFavorite(),
            })}
          >
            <MoreVerticalIcon size={16} />
          </Menu>
        </div>
        <div className="absolute inset-0 flex items-center justify-center">
          <button
            type="button"
            aria-label={`Play ${album.name}`}
            onClick={(e) => {
              e.stopPropagation();
              onPlay();
            }}
            className="flex h-11 w-11 scale-75 items-center justify-center rounded-full bg-accent text-[var(--accent-ink)] opacity-0 shadow-lg transition duration-200 group-hover:scale-100 group-hover:opacity-100"
          >
            <PlayIcon size={18} />
          </button>
        </div>
      </div>
      <div className="album-card-meta mt-2.5">
        <div className="album-name truncate text-sm font-semibold text-strong transition group-hover:text-accent">
          {album.name}
        </div>
        <div className="truncate text-xs text-mute">
          {album.artist}
          {prefs.showYears && album.year ? ` · ${album.year}` : ""}
        </div>
      </div>
      {menu}
    </div>
  );
}