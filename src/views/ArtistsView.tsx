import { UsersIcon } from "@/components/icons";
import { ErrorView, LoadingView } from "@/components/States";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";

export function ArtistsView({ embedded = false }: { embedded?: boolean }) {
  const { client, navigate } = useApp();
  const { data, loading, error, retry } = useAsync(
    () => client!.getArtists(),
    [client],
  );

  if (loading) return <LoadingView />;
  if (error || !data) return <ErrorView message={error?.message} onRetry={retry} />;

  return (
    <div className={embedded ? "" : "p-4 sm:p-6"}>
      {!embedded && <h1 className="page-title">Artists</h1>}

      <div className={`grid grid-cols-1 gap-x-8 gap-y-8 md:grid-cols-2 ${embedded ? "mt-0" : "mt-6"}`}>
        {data.map((bucket) => (
          <div key={bucket.name}>
            <div className="label mb-2">{bucket.name}</div>
            <div className="mt-1 flex flex-col">
              {bucket.artist?.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => navigate({ kind: "artist", id: a.id })}
                  className="flex items-center gap-3 rounded-lg px-2 py-1.5 text-left transition hover:bg-hover"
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
          </div>
        ))}
      </div>
    </div>
  );
}