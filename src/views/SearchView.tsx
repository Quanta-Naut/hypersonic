import { AlbumCard } from "@/components/AlbumCard";
import { SearchIcon, UsersIcon } from "@/components/icons";
import { SongList } from "@/components/SongList";
import { ErrorView, LoadingView, SectionTitle } from "@/components/States";
import { usePlayAlbum } from "@/hooks/usePlayAlbum";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";

export function SearchView({ query }: { query: string }) {
  const { client, navigate } = useApp();
  const playAlbum = usePlayAlbum();
  const { data, loading, error, retry } = useAsync(
    () => client!.search3(query, { albums: 12, artists: 12, songs: 40 }),
    [client, query],
  );

  if (!query.trim()) {
    return (
      <div className="flex flex-col items-center gap-3 p-16 text-mute">
        <SearchIcon size={36} className="opacity-40" />
        <p>Search for songs, albums and artists.</p>
      </div>
    );
  }

  if (loading) return <LoadingView />;
  if (error || !data) return <ErrorView message={error?.message} onRetry={retry} />;

  const hasResults =
    (data.songs?.length ?? 0) + (data.albums?.length ?? 0) +
      (data.artists?.length ?? 0) >
    0;

  return (
    <div className="p-4 sm:p-6">
      <h1 className="page-title">
        Results for &ldquo;{query}&rdquo;
      </h1>

      {!hasResults && (
        <p className="mt-4 text-mute">Nothing matched your search.</p>
      )}

      {data.songs && data.songs.length > 0 && (
        <>
          <SectionTitle>Songs</SectionTitle>
          <SongList songs={data.songs} showArtist showAlbum />
        </>
      )}

      {data.albums && data.albums.length > 0 && (
        <>
          <SectionTitle>Albums</SectionTitle>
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
        </>
      )}

      {data.artists && data.artists.length > 0 && (
        <>
          <SectionTitle>Artists</SectionTitle>
          <div className="flex flex-col">
            {data.artists.map((a) => (
              <button
                key={a.id}
                type="button"
                onClick={() => navigate({ kind: "artist", id: a.id })}
                className="flex items-center gap-3 rounded-lg px-2 py-2 text-left transition hover:bg-hover"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent">
                  <UsersIcon size={16} />
                </span>
                <span className="min-w-0 flex-1 truncate font-medium text-strong">
                  {a.name}
                </span>
                {a.albumCount != null && (
                  <span className="text-xs text-mute">{a.albumCount}</span>
                )}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}