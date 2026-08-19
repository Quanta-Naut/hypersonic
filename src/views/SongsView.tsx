import { useMemo } from "react";
import { PlayIcon, ShuffleIcon } from "@/components/icons";
import { SongList } from "@/components/SongList";
import { ErrorView, ListSkeleton } from "@/components/States";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";

/**
 * Library "Songs" tab. OpenSubsonic has no "give me every track" endpoint,
 * so we sample the library with getRandomSongs and offer bulk actions.
 */
export function SongsView() {
  const { client } = useApp();
  const { play } = usePlayer();
  const { data, loading, error, retry } = useAsync(
    () => client!.getRandomSongs(200),
    [client],
  );

  const sorted = useMemo(() => data ?? [], [data]);

  if (loading) return <ListSkeleton n={12} />;
  if (error || !data)
    return <ErrorView message={error?.message ?? "Couldn't load songs"} onRetry={retry} />;

  return (
    <div>
      {data.length > 0 ? (
        <div className="mb-4 flex items-center gap-2">
          <span className="text-xs text-mute">{data.length} songs</span>
          <button
            type="button"
            className="btn btn-primary !py-1.5 text-xs"
            onClick={() => play(sorted)}
          >
            <PlayIcon size={14} />
            Play all
          </button>
          <button
            type="button"
            className="btn btn-ghost !py-1.5 text-xs"
            onClick={() =>
              play([...sorted].sort(() => Math.random() - 0.5))
            }
          >
            <ShuffleIcon size={14} />
            Shuffle
          </button>
        </div>
      ) : null}
      <SongList songs={sorted} showCover showAlbum />
    </div>
  );
}