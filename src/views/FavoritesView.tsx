import { useState } from "react";
import { AlbumCard } from "@/components/AlbumCard";
import { Menu } from "@/components/Menu";
import { useMediaActions } from "@/components/mediaActions";
import { MoreVerticalIcon, UsersIcon } from "@/components/icons";
import { EmptyState, ErrorView, ListSkeleton } from "@/components/States";
import { SongList } from "@/components/SongList";
import { usePlayAlbum } from "@/hooks/usePlayAlbum";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";

type Tab = "songs" | "albums" | "artists";
const TABS: { value: Tab; label: string }[] = [
  { value: "songs", label: "Songs" },
  { value: "albums", label: "Albums" },
  { value: "artists", label: "Artists" },
];

export function FavoritesView() {
  const { client, navigate } = useApp();
  const playAlbum = usePlayAlbum();
  const { artistEntries } = useMediaActions();
  const [tab, setTab] = useState<Tab>("songs");

  const { data, loading, error, retry } = useAsync(
    () => client!.getStarred2(),
    [client],
  );

  if (loading)
    return (
      <div className="p-4 sm:p-6">
        <h1 className="page-title">Favorites</h1>
        <div className="mt-6"><ListSkeleton n={8} /></div>
      </div>
    );
  if (error || !data)
    return (
      <div className="p-4 sm:p-6">
        <h1 className="page-title">Favorites</h1>
        <div className="mt-6"><ErrorView message={error?.message} onRetry={retry} /></div>
      </div>
    );

  return (
    <div className="p-4 pb-10 sm:p-6">
      <h1 className="page-title">Favorites</h1>

      <div className="mt-6 flex gap-x-5">
        {TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setTab(t.value)}
            className={`label border-b pb-1 transition ${
              tab === t.value
                ? "border-accent text-strong"
                : "border-transparent hover:text-strong"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-6">
        {tab === "songs" &&
          (data.songs.length === 0 ? (
            <EmptyState
              title="No favorite songs yet"
              subtitle="Songs you favorite will appear here."
            />
          ) : (
            <SongList songs={data.songs} showCover showAlbum showArtist={false} />
          ))}

        {tab === "albums" &&
          (data.albums.length === 0 ? (
            <EmptyState
              title="No favorite albums yet"
              subtitle="Albums you favorite will appear here."
            />
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
              {data.albums.map((a) => (
                <AlbumCard
                  key={a.id}
                  album={a}
                  onOpen={() => navigate({ kind: "album", id: a.id })}
                  onPlay={() => void playAlbum(a.id)}
                />
              ))}
            </div>
          ))}

        {tab === "artists" &&
          (data.artists.length === 0 ? (
            <EmptyState
              title="No favorite artists yet"
              subtitle="Artists you favorite will appear here."
            />
          ) : (
            <div className="flex flex-col">
              {data.artists.map((a) => (
                <div
                  key={a.id}
                  className="group flex items-center gap-3 rounded-lg px-2 py-2 transition hover:bg-hover"
                >
                  <button
                    type="button"
                    onClick={() => navigate({ kind: "artist", id: a.id })}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
                      <UsersIcon size={16} />
                    </span>
                    <span className="min-w-0 flex-1 truncate font-medium text-strong">
                      {a.name}
                    </span>
                    {a.albumCount != null && (
                      <span className="text-xs text-mute">
                        {a.albumCount} {a.albumCount === 1 ? "album" : "albums"}
                      </span>
                    )}
                  </button>
                  <Menu label={`Actions for ${a.name}`} entries={artistEntries(a)}>
                    <MoreVerticalIcon size={17} />
                  </Menu>
                </div>
              ))}
            </div>
          ))}
      </div>
    </div>
  );
}