import { Artwork } from "@/components/Artwork";
import { XIcon } from "@/components/icons";
import { formatTime } from "@/lib/format";
import { usePlayer } from "@/state/PlayerContext";

export function QueuePanel() {
  const {
    queueOpen,
    setQueueOpen,
    queue,
    current,
    jumpTo,
    removeFromQueue,
    clearQueue,
  } = usePlayer();

  if (!queueOpen) return null;

  return (
    <div className="absolute inset-y-0 right-0 z-40 flex w-full max-w-sm flex-col border-l border-edge bg-card shadow-2xl">
      <header className="flex items-center justify-between border-b border-edge px-4 py-3">
        <div>
          <h2 className="font-display text-lg text-strong">Queue</h2>
          <p className="text-xs text-mute">{queue.length} song{queue.length === 1 ? "" : "s"}</p>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            className="btn btn-ghost h-8 px-3 text-xs"
            disabled={queue.length === 0}
            onClick={clearQueue}
          >
            Clear
          </button>
          <button
            type="button"
            aria-label="Close queue"
            onClick={() => setQueueOpen(false)}
            className="icon-btn"
          >
            <XIcon size={18} />
          </button>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {queue.length === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-mute">
            The queue is empty.
          </p>
        ) : (
          queue.map((song, i) => {
            const isCurrent = current?.id === song.id;
            return (
              <div
                key={`${song.id}-${i}`}
                onClick={() => jumpTo(i)}
                className={`group flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 transition hover:bg-hover ${
                  isCurrent ? "bg-accent/10" : ""
                }`}
              >
                <Artwork
                  art={song.coverArt}
                  alt=""
                  size={48}
                  className="h-10 w-10 shrink-0 rounded object-cover"
                />
                <div className="min-w-0 flex-1">
                  <div className={`truncate text-sm ${isCurrent ? "font-medium text-accent" : "text-strong"}`}>
                    {song.title}
                  </div>
                  <div className="truncate text-xs text-mute">
                    {song.artist}
                  </div>
                </div>
                <span className="text-xs tabular-nums text-mute">
                  {formatTime(song.duration)}
                </span>
                <button
                  type="button"
                  aria-label="Remove from queue"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeFromQueue(i);
                  }}
                  className="icon-btn h-7 w-7 opacity-0 transition group-hover:opacity-100"
                >
                  <XIcon size={15} />
                </button>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}