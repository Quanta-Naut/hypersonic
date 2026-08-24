import { useMemo, useState } from "react";
import type { Song } from "@/api/subsonic";
import { Artwork } from "@/components/Artwork";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/States";
import { MoreVerticalIcon, TrashIcon } from "@/components/icons";
import { Menu, useContextMenu } from "@/components/Menu";
import { useMediaActions } from "@/components/mediaActions";
import { clearHistory, loadHistory, type HistoryEntry } from "@/lib/history";
import { formatRelative } from "@/lib/format";
import { usePlayer } from "@/state/PlayerContext";
import { useToast } from "@/state/ToastContext";

function entryToSong(e: HistoryEntry): Song {
  return {
    id: e.id,
    title: e.title,
    album: e.album,
    artist: e.artist,
    albumId: e.albumId,
    artistId: e.artistId,
    coverArt: e.coverArt,
  };
}

function groupKey(ts: number): "today" | "yesterday" | "week" | "earlier" {
  const now = new Date();
  const day = new Date(ts);
  const startOfDay = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const today = startOfDay(now);
  const yesterday = today - 86_400_000;
  const weekAgo = today - 6 * 86_400_000;
  if (day.getTime() >= today) return "today";
  if (day.getTime() >= yesterday) return "yesterday";
  if (day.getTime() >= weekAgo) return "week";
  return "earlier";
}

const GROUP_ORDER = ["today", "yesterday", "week", "earlier"] as const;
const GROUP_LABEL: Record<(typeof GROUP_ORDER)[number], string> = {
  today: "Today",
  yesterday: "Yesterday",
  week: "This Week",
  earlier: "Earlier",
};

export function HistoryView() {
  const { play } = usePlayer();
  const { toast } = useToast();
  const { songEntries } = useMediaActions();
  const [entries, setEntries] = useState<HistoryEntry[]>(() => loadHistory());
  const [confirming, setConfirming] = useState(false);
  const [active, setActive] = useState<HistoryEntry | null>(null);

  const { open: openContext, menu } = useContextMenu(() =>
    active ? songEntries(entryToSong(active)) : [],
  );

  const groups = useMemo(() => {
    const map = new Map<(typeof GROUP_ORDER)[number], HistoryEntry[]>();
    for (const e of entries) {
      const key = groupKey(e.playedAt);
      const arr = map.get(key) ?? [];
      arr.push(e);
      map.set(key, arr);
    }
    return GROUP_ORDER.filter((k) => map.has(k)).map((k) => ({
      key: k,
      label: GROUP_LABEL[k],
      items: map.get(k)!,
    }));
  }, [entries]);

  const playEntry = (e: HistoryEntry) => {
    play([entryToSong(e)]);
  };

  const onClear = () => {
    clearHistory();
    setEntries([]);
    setConfirming(false);
    toast("Play history cleared", "success");
  };

  if (entries.length === 0) {
    return (
      <div className="p-4 pb-10 sm:p-6">
        <h1 className="page-title">History</h1>
        <div className="mt-10">
          <EmptyState
            title="Nothing played yet"
            subtitle="Tracks you listen to will show up here, grouped by day."
          />
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 pb-10 sm:p-6">
      <div className="flex items-center justify-between">
        <h1 className="page-title">History</h1>
        <button
          type="button"
          className="btn btn-ghost !py-1.5 text-xs"
          onClick={() => setConfirming(true)}
        >
          <TrashIcon size={14} />
          Clear history
        </button>
      </div>

      {groups.map((group) => (
        <section key={group.key} className="mt-8">
          <h2 className="label mb-2">{group.label}</h2>
          <div className="flex flex-col">
            {group.items.map((e) => (
              <div
                key={`${e.id}-${e.playedAt}`}
                onContextMenu={(ev) => {
                  setActive(e);
                  openContext(ev);
                }}
                className="group flex cursor-pointer items-center gap-3 rounded-lg px-2 py-2 transition hover:bg-hover"
              >
                <button
                  type="button"
                  onClick={() => playEntry(e)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <Artwork
                    art={e.coverArt}
                    alt=""
                    size={48}
                    className="h-10 w-10 shrink-0 rounded object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm text-strong">{e.title}</div>
                    <div className="truncate text-xs text-mute">
                      {e.artist}
                      {e.album ? ` · ${e.album}` : ""}
                    </div>
                  </div>
                  <span className="shrink-0 text-xs text-mute">
                    {formatRelative(e.playedAt)}
                  </span>
                </button>
                <Menu
                  label={`Actions for ${e.title}`}
                  entries={songEntries(entryToSong(e))}
                >
                  <MoreVerticalIcon size={17} />
                </Menu>
              </div>
            ))}
          </div>
        </section>
      ))}

      {menu}
      <ConfirmDialog
        open={confirming}
        danger
        title="Clear play history?"
        body="This will permanently remove your local play history."
        confirmLabel="Clear history"
        onConfirm={onClear}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}