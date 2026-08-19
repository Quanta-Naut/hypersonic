import { useState } from "react";
import type { Playlist } from "@/api/subsonic";
import { Modal } from "@/components/Modal";
import { Menu } from "@/components/Menu";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ErrorView, LoadingView } from "@/components/States";
import {
  CopyIcon,
  ListIcon,
  MoreVerticalIcon,
  PlayIcon,
  PlusIcon,
  ShuffleIcon,
  TrashIcon,
} from "@/components/icons";
import { shuffle } from "@/lib/format";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";
import { useToast } from "@/state/ToastContext";

function CreatePlaylistDialog({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <Modal open={open} onClose={onClose} title="Create playlist">
      <form
        className="flex flex-col gap-4 px-4 py-4"
        onSubmit={(e) => {
          e.preventDefault();
          const trimmed = name.trim();
          if (!trimmed || busy) return;
          setBusy(true);
          void onCreate(trimmed).finally(() => setBusy(false));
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
            Create
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function PlaylistsView() {
  const { client, navigate } = useApp();
  const { play } = usePlayer();
  const { toast } = useToast();

  const { data, loading, error, retry } = useAsync(
    () => client!.getPlaylists(),
    [client],
  );
  const [creating, setCreating] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<Playlist | null>(null);

  if (loading) return <LoadingView />;
  if (error || !data) return <ErrorView message={error?.message} onRetry={retry} />;

  const create = async (name: string) => {
    try {
      const p = await client!.createPlaylist(name);
      toast("Playlist created", "success");
      setCreating(false);
      navigate({ kind: "playlist", id: p.id });
    } catch {
      toast("Couldn't create the playlist", "error");
      setCreating(false);
    }
  };

  const duplicate = async (p: Playlist) => {
    try {
      const detail = await client!.getPlaylist(p.id);
      const copy = await client!.createPlaylist(
        `${p.name} copy`,
        p.comment,
        (detail.songs ?? []).map((s) => s.id),
      );
      toast("Playlist duplicated", "success");
      navigate({ kind: "playlist", id: copy.id });
    } catch {
      toast("Couldn't duplicate the playlist", "error");
    }
  };

  const remove = async () => {
    if (!pendingDelete) return;
    try {
      await client!.deletePlaylist(pendingDelete.id);
      toast("Playlist deleted", "success");
      setPendingDelete(null);
      retry();
    } catch {
      toast("Couldn't delete the playlist", "error");
    }
  };

  return (
    <div className="p-6 sm:p-8">
      <div className="flex items-center justify-between">
        <h1 className="page-title">Playlists</h1>
        <button type="button" className="btn btn-primary !py-1.5 text-xs" onClick={() => setCreating(true)}>
          <PlusIcon size={15} />
          New playlist
        </button>
      </div>

      <div className="mt-6">
        {data.length === 0 && (
          <p className="py-10 text-center text-sm text-mute">
            No playlists yet. Create one to get started.
          </p>
        )}
        {data.map((p, i) => (
          <div
            key={p.id}
            className="group flex items-center gap-4 border-b border-edge py-4 transition last:border-0 hover:bg-hover"
          >
            <button
              type="button"
              onClick={() => navigate({ kind: "playlist", id: p.id })}
              className="flex min-w-0 flex-1 items-center gap-4 text-left"
            >
              <span className="w-6 shrink-0 font-display text-sm tabular-nums text-mute">
                {String(i + 1).padStart(2, "0")}
              </span>
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-edge bg-card text-mute transition group-hover:border-accent group-hover:text-accent">
                <ListIcon size={16} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display text-base text-strong transition group-hover:text-accent">
                  {p.name}
                </span>
                <span className="text-xs text-mute">
                  {p.songCount ?? 0} tracks
                  {p.comment ? ` · ${p.comment}` : ""}
                </span>
              </span>
            </button>

            <button
              type="button"
              aria-label={`Play ${p.name}`}
              onClick={() => {
                void client!.getPlaylist(p.id).then((d) => play(d.songs ?? []));
              }}
              className="icon-btn"
            >
              <PlayIcon size={18} />
            </button>
            <Menu
              label={`Actions for ${p.name}`}
              entries={[
                { label: "Play", icon: <PlayIcon size={15} />, onClick: () => void client!.getPlaylist(p.id).then((d) => play(d.songs ?? [])) },
                {
                  label: "Shuffle",
                  icon: <ShuffleIcon size={15} />,
                  onClick: () => void client!.getPlaylist(p.id).then((d) => play(shuffle(d.songs ?? []))),
                },
                { separator: true },
                { label: "Duplicate", icon: <CopyIcon size={15} />, onClick: () => void duplicate(p) },
                {
                  label: "Delete",
                  icon: <TrashIcon size={15} />,
                  danger: true,
                  onClick: () => setPendingDelete(p),
                },
              ]}
            >
              <MoreVerticalIcon size={17} />
            </Menu>
          </div>
        ))}
      </div>

      <CreatePlaylistDialog open={creating} onClose={() => setCreating(false)} onCreate={create} />
      <ConfirmDialog
        open={!!pendingDelete}
        danger
        title="Delete playlist?"
        body={`"${pendingDelete?.name}" will be permanently removed.`}
        confirmLabel="Delete playlist"
        onConfirm={() => void remove()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}