import { useEffect, useState } from "react";
import type { Song } from "@/api/subsonic";
import { Modal } from "@/components/Modal";
import { Menu, useContextMenu } from "@/components/Menu";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Artwork } from "@/components/Artwork";
import { ErrorView, LoadingView } from "@/components/States";
import {
  ChevronDownIcon,
  ChevronUpIcon,
  CopyIcon,
  HeartOutlineIcon,
  HeartIcon,
  MoreVerticalIcon,
  PencilIcon,
  PlayIcon,
  ShuffleIcon,
  TrashIcon,
} from "@/components/icons";
import { useMediaActions } from "@/components/mediaActions";
import { formatTime, shuffle } from "@/lib/format";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";
import { useToast } from "@/state/ToastContext";

function RenameDialog({
  open,
  initial,
  onClose,
  onRename,
}: {
  open: boolean;
  initial: string;
  onClose: () => void;
  onRename: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setName(initial);
  }, [open, initial]);
  return (
    <Modal open={open} onClose={onClose} title="Rename playlist">
      <form
        className="flex flex-col gap-4 px-4 py-4"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = name.trim();
          if (!trimmed || busy) return;
          setBusy(true);
          void onRename(trimmed).finally(() => setBusy(false));
        }}
      >
        <input
          autoFocus
          className="input-field"
          placeholder="Playlist name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="Playlist name"
        />
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={!name.trim() || busy}>
            Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function PlaylistView({ id }: { id: string }) {
  const { client, navigate } = useApp();
  const { play } = usePlayer();
  const { toast } = useToast();
  const songMenu = useMediaActions();

  const { data, loading, error, retry } = useAsync(
    () => client!.getPlaylist(id),
    [client, id],
  );
  const [songs, setSongs] = useState<Song[]>([]);
  const [renaming, setRenaming] = useState(false);
  const [pendingDelete, setPendingDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState<{ song: Song; index: number } | null>(null);

  useEffect(() => {
    if (data?.songs) setSongs(data.songs);
  }, [data]);

  const persistOrder = async (ordered: Song[]) => {
    setSongs(ordered);
    try {
      await client!.reorderPlaylist(data!.id, ordered.map((s) => s.id));
    } catch {
      toast("Couldn't save the new order", "error");
    }
  };

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= songs.length) return;
    const next = [...songs];
    [next[i], next[j]] = [next[j], next[i]];
    void persistOrder(next);
  };

  const remove = async (i: number) => {
    const next = songs.filter((_, k) => k !== i);
    setSongs(next);
    try {
      await client!.updatePlaylist(data!.id, { songIndexesToRemove: [i] });
    } catch {
      setSongs(songs);
      toast("Couldn't remove the track", "error");
    }
  };

  const rename = async (name: string) => {
    try {
      await client!.updatePlaylist(data!.id, { name });
      toast("Playlist renamed", "success");
      setRenaming(false);
      retry();
    } catch {
      toast("Couldn't rename the playlist", "error");
    }
  };

  const duplicate = async () => {
    try {
      const copy = await client!.createPlaylist(
        `${data!.name} copy`,
        data!.comment,
        songs.map((s) => s.id),
      );
      toast("Playlist duplicated", "success");
      navigate({ kind: "playlist", id: copy.id });
    } catch {
      toast("Couldn't duplicate the playlist", "error");
    }
  };

  const del = async () => {
    try {
      await client!.deletePlaylist(data!.id);
      toast("Playlist deleted", "success");
      navigate({ kind: "playlists" });
    } catch {
      toast("Couldn't delete the playlist", "error");
    }
  };

  const toggleFavorite = async (song: Song) => {
    const previous = songs;
    const next = previous.map((x) =>
      x.id === song.id
        ? { ...x, starred: x.starred ? undefined : new Date().toISOString() }
        : x,
    );
    setSongs(next);
    try {
      if (song.starred) await client!.unstar([song.id]);
      else await client!.star([song.id]);
    } catch {
      setSongs(previous);
      toast("Couldn't update favorites", "error");
    }
  };

  const cm = useContextMenu(() =>
    target
      ? [
          ...songMenu.songEntries(target.song, {
            starred: !!target.song.starred,
            onToggleFavorite: (song) => void toggleFavorite(song),
          }),
          { separator: true },
          {
            label: "Move up",
            icon: <ChevronUpIcon size={15} />,
            onClick: () => move(target.index, -1),
          },
          {
            label: "Move down",
            icon: <ChevronDownIcon size={15} />,
            onClick: () => move(target.index, 1),
          },
          {
            label: "Remove from playlist",
            icon: <TrashIcon size={15} />,
            danger: true,
            onClick: () => void remove(target.index),
          },
        ]
      : [],
  );

  if (loading) return <LoadingView />;
  if (error || !data) return <ErrorView message={error?.message} onRetry={retry} />;

  return (
    <div className="p-6">
      <div className="flex flex-col gap-2">
        <div className="label">Playlist</div>
        <h1 className="font-display text-3xl leading-tight tracking-tight text-strong sm:text-4xl">
          {data.name}
        </h1>
        <p className="text-sm text-mute">
          {songs.length} songs
          {songs.reduce((t, s) => t + (s.duration ?? 0), 0)
            ? ` · ${formatTime(songs.reduce((t, s) => t + (s.duration ?? 0), 0))}`
            : ""}
          {data.owner ? ` · ${data.owner}` : ""}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn btn-primary"
            disabled={songs.length === 0}
            onClick={() => play(songs)}
          >
            <PlayIcon size={16} />
            Play
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={songs.length === 0}
            onClick={() => play(shuffle(songs))}
          >
            <ShuffleIcon size={16} />
            Shuffle
          </button>
          <div className="mx-1 h-6 w-px bg-[rgb(var(--border)_/_0.1)]" />
          <button type="button" className="btn btn-ghost" onClick={() => setRenaming(true)}>
            <PencilIcon size={15} />
            Rename
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => void duplicate()}>
            <CopyIcon size={15} />
            Duplicate
          </button>
          <button
            type="button"
            className="btn btn-ghost text-error hover:bg-error/10"
            onClick={() => setPendingDelete(true)}
          >
            <TrashIcon size={15} />
            Delete
          </button>
        </div>
      </div>

      <div className="mt-8">
        {songs.length === 0 && (
          <p className="py-10 text-center text-sm text-mute">
            This playlist is empty. Add songs from any track's menu.
          </p>
        )}
        {songs.map((s, i) => {
          const entries = songMenu.songEntries(s, {
            starred: !!s.starred,
            onToggleFavorite: (song) => void toggleFavorite(song),
          });
          return (
            <div
              key={s.id}
              onContextMenu={(e) => {
                setTarget({ song: s, index: i });
                cm.open({ clientX: e.clientX, clientY: e.clientY });
              }}
              className="group grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-edge py-2 pr-2 transition last:border-0 hover:bg-hover"
            >
              <div className="flex flex-col items-center gap-0.5">
                <button
                  type="button"
                  aria-label="Move up"
                  onClick={() => move(i, -1)}
                  className="flex h-5 w-5 items-center justify-center rounded text-mute opacity-0 transition hover:text-strong group-hover:opacity-100"
                >
                  <ChevronUpIcon size={14} />
                </button>
                <span className="font-display text-xs tabular-nums text-mute">{i + 1}</span>
                <button
                  type="button"
                  aria-label="Move down"
                  onClick={() => move(i, 1)}
                  className="flex h-5 w-5 items-center justify-center rounded text-mute opacity-0 transition hover:text-strong group-hover:opacity-100"
                >
                  <ChevronDownIcon size={14} />
                </button>
              </div>

              <button
                type="button"
                className="flex min-w-0 items-center gap-3 text-left"
                onClick={() => play([s])}
              >
                <div className="relative shrink-0">
                  <Artwork
                    art={s.coverArt}
                    alt=""
                    size={96}
                    className="h-10 w-10 rounded object-cover"
                  />
                  <span className="absolute inset-0 flex items-center justify-center rounded bg-black/40 text-strong opacity-0 transition group-hover:opacity-100">
                    <PlayIcon size={14} />
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-strong">{s.title}</div>
                  <div className="truncate text-xs text-mute">
                    {s.artist}
                    {s.album ? ` · ${s.album}` : ""}
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-2">
                <span className="text-xs tabular-nums text-mute">
                  {formatTime(s.duration)}
                </span>
                {s.starred ? (
                  <HeartIcon size={15} className="text-accent" />
                ) : (
                  <HeartOutlineIcon size={15} className="text-mute" />
                )}
                <Menu
                  label={`Actions for ${s.title}`}
                  entries={[
                    ...entries,
                    { separator: true },
                    {
                      label: "Remove from playlist",
                      icon: <TrashIcon size={15} />,
                      danger: true,
                      onClick: () => void remove(i),
                    },
                  ]}
                >
                  <MoreVerticalIcon size={16} />
                </Menu>
              </div>
            </div>
          );
        })}
        {cm.menu}
      </div>

      <RenameDialog
        open={renaming}
        initial={data.name}
        onClose={() => setRenaming(false)}
        onRename={rename}
      />
      <ConfirmDialog
        open={pendingDelete}
        danger
        title="Delete playlist?"
        body={`"${data.name}" will be permanently removed.`}
        confirmLabel="Delete playlist"
        onConfirm={() => {
          if (busy) return;
          setBusy(true);
          void del().finally(() => setBusy(false));
        }}
        onCancel={() => setPendingDelete(false)}
      />
    </div>
  );
}