import { useState } from "react";
import type { AlbumListType } from "@/api/subsonic";
import { AlbumCard } from "@/components/AlbumCard";
import { EmptyState, ErrorView } from "@/components/States";
import { AlbumGridSkeleton } from "@/components/States";
import { usePlayAlbum } from "@/hooks/usePlayAlbum";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";

const SORTS: { value: AlbumListType; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "alphabeticalByName", label: "Album" },
  { value: "alphabeticalByArtist", label: "Artist" },
];

export function RecentlyAddedView() {
  const { client, navigate } = useApp();
  const playAlbum = usePlayAlbum();
  const [sort, setSort] = useState<AlbumListType>("newest");

  const { data, loading, error, retry } = useAsync(
    () => client!.getAlbumList2(sort, 60),
    [client, sort],
  );

  return (
    <div className="p-4 pb-10 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="page-title">Recently Added</h1>
        <div className="flex items-center gap-2">
          <span className="label">Sort</span>
          <select
            aria-label="Sort albums"
            value={sort}
            onChange={(e) => setSort(e.target.value as AlbumListType)}
            className="input-field !w-auto"
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-6">
        {loading ? (
          <AlbumGridSkeleton n={24} />
        ) : error ? (
          <ErrorView message={error.message} onRetry={retry} />
        ) : (data ?? []).length === 0 ? (
          <EmptyState
            title="Nothing added yet"
            subtitle="New albums in your library will appear here."
          />
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {(data ?? []).map((a) => (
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
    </div>
  );
}