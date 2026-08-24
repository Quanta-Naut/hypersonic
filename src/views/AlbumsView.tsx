import { useState } from "react";
import type { AlbumListType } from "@/api/subsonic";
import { AlbumCard } from "@/components/AlbumCard";
import { AlbumGridSkeleton, ErrorView } from "@/components/States";
import { usePlayAlbum } from "@/hooks/usePlayAlbum";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";

const TYPE_TABS: { value: AlbumListType; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "alphabeticalByName", label: "A–Z" },
  { value: "alphabeticalByArtist", label: "By artist" },
  { value: "frequent", label: "Most played" },
  { value: "recent", label: "Recently played" },
  { value: "highest", label: "Highest rated" },
  { value: "starred", label: "Starred" },
  { value: "random", label: "Random" },
];

export function AlbumsView({ embedded = false }: { embedded?: boolean }) {
  const { client, navigate } = useApp();
  const playAlbum = usePlayAlbum();
  const [type, setType] = useState<AlbumListType>("alphabeticalByName");

  const { data, loading, error, retry } = useAsync(
    () => client!.getAlbumList2(type, 60),
    [client, type],
  );

  return (
    <div className={embedded ? "" : "p-4 sm:p-6"}>
      {!embedded && <h1 className="page-title">Albums</h1>}

      <div className={`flex flex-wrap gap-x-7 gap-y-2 ${embedded ? "mt-0" : "mt-6"}`}>
        {TYPE_TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            onClick={() => setType(t.value)}
            className={`label border-b pb-1 transition ${
              type === t.value
                ? "border-accent text-strong"
                : "border-transparent hover:text-strong"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className={embedded ? "mt-4" : "mt-6"}>
        {loading ? (
          <AlbumGridSkeleton n={24} />
        ) : error ? (
          <ErrorView message={error.message} onRetry={retry} />
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {data?.map((a) => (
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