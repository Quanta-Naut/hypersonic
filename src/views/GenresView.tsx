import { useState } from "react";
import type { Album, Genre } from "@/api/subsonic";
import { AlbumCard } from "@/components/AlbumCard";
import { EmptyState, ErrorView, ListSkeleton } from "@/components/States";
import { usePlayAlbum } from "@/hooks/usePlayAlbum";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";

export function GenresView() {
  const { client, navigate } = useApp();
  const playAlbum = usePlayAlbum();
  const [genre, setGenre] = useState<Genre | null>(null);

  const { data, loading, error, retry } = useAsync(
    () => client!.getGenres(),
    [client],
  );

  const albums = useAsync(
    () => client!.getAlbumList2("byGenre", 60, 0, genre?.name ?? ""),
    [client, genre?.name],
    { enabled: !!genre?.name },
  );

  if (loading) return <ListSkeleton n={8} />;
  if (error || !data)
    return <ErrorView message={error?.message ?? "Couldn't load genres"} onRetry={retry} />;

  if (!genre) {
    return (
      <div>
        {data.length === 0 ? (
          <EmptyState title="No genres yet" subtitle="Genres from your library will show up here." />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {data.map((g) => (
              <button
                key={g.name}
                type="button"
                onClick={() => setGenre(g)}
                className="group flex flex-col items-start gap-1 rounded-lg border border-edge bg-card p-4 text-left transition hover:bg-hover"
              >
                <span className="mt-2 truncate text-sm font-semibold text-strong">
                  {g.name}
                </span>
                <span className="text-xs text-mute">
                  {(g.songCount ?? 0).toLocaleString()} songs
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 grid grid-cols-[auto_1fr_auto] items-center gap-2">
        <button
          type="button"
          className="btn btn-ghost !py-1.5 text-xs"
          onClick={() => setGenre(null)}
        >
          ← All genres
        </button>
        <h2 className="justify-self-center text-sm font-semibold text-strong">
          {genre.name}
        </h2>
        <span aria-hidden="true" />
      </div>

      {albums.loading ? (
        <AlbumGridSkeletonInline />
      ) : albums.error ? (
        <ErrorView message={albums.error.message} onRetry={albums.retry} />
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {(albums.data ?? []).map((a: Album) => (
            <AlbumCard
              key={a.id}
              album={a}
              onOpen={() => navigate({ kind: "album", id: a.id })}
              onPlay={() => void playAlbum(a.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function AlbumGridSkeletonInline() {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
      {Array.from({ length: 12 }, (_, i) => (
        <div key={i} className="animate-pulse rounded-lg bg-hover aspect-square" />
      ))}
    </div>
  );
}