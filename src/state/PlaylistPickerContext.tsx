import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import type { Playlist, Song } from "@/api/subsonic";
import { PlusIcon, XIcon } from "@/components/icons";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";
import { useToast } from "@/state/ToastContext";

interface PlaylistPickerContextValue {
  /** Open the "add to playlist" picker. */
  open: (songs: Song[], source?: { kind: "album" | "playlist"; id: string }) => void;
}

const PlaylistPickerContext = createContext<PlaylistPickerContextValue | null>(
  null,
);

export function PlaylistPickerProvider({ children }: { children: ReactNode }) {
  const { client, navigate } = useApp();
  const { toast } = useToast();
  const [target, setTarget] = useState<{
    songs: Song[];
    source?: { kind: "album" | "playlist"; id: string };
  } | null>(null);

  const { data: playlists } = useAsync(
    () => client!.getPlaylists(),
    [client],
    { enabled: !!target },
  );

  const open = useCallback(
    (songs: Song[], source?: { kind: "album" | "playlist"; id: string }) => {
      setTarget({ songs, source });
    },
    [],
  );
  const close = useCallback(() => setTarget(null), []);

  const addTo = async (playlist: Playlist) => {
    if (!target) return;
    try {
      if (target.source?.kind === "playlist" && target.source.id === playlist.id) {
        toast("Already in this playlist", "error");
        return;
      }
      await client!.updatePlaylist(playlist.id, {
        songIdsToAdd: target.songs.map((s) => s.id),
      });
      toast(
        target.songs.length === 1
          ? "Added to playlist"
          : `${target.songs.length} songs added`,
        "success",
      );
      close();
    } catch {
      toast("Couldn't update the playlist", "error");
    }
  };

  const createNew = async (name: string) => {
    if (!target) return;
    try {
      const p = await client!.createPlaylist(name, undefined, target.songs.map((s) => s.id));
      toast(p.name ? `Created ${p.name}` : "Playlist created", "success");
      close();
      navigate({ kind: "playlist", id: p.id });
    } catch {
      toast("Couldn't create the playlist", "error");
    }
  };

  return (
    <PlaylistPickerContext.Provider value={{ open }}>
      {children}
      {target && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Add to playlist"
        >
          <button
            type="button"
            aria-label="Close"
            className="absolute inset-0 bg-black/50"
            onClick={close}
          />
          <div className="relative max-h-[70vh] w-full max-w-sm overflow-hidden rounded-xl border border-edge bg-card shadow-2xl">
            <div className="flex items-center justify-between border-b border-edge px-4 py-3">
              <h2 className="text-sm font-semibold text-strong">Add to playlist</h2>
              <button type="button" className="icon-btn" aria-label="Close" onClick={close}>
                <XIcon size={16} />
              </button>
            </div>
            <div className="max-h-[50vh] overflow-y-auto p-1.5">
              {(playlists ?? []).length === 0 && (
                <p className="px-3 py-2 text-sm text-mute">
                  No playlists yet — create a new one below.
                </p>
              )}
              {(playlists ?? []).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left transition hover:bg-hover"
                  onClick={() => void addTo(p)}
                >
                  <span className="truncate text-sm text-strong">{p.name}</span>
                  <span className="text-xs text-mute">{p.songCount}</span>
                </button>
              ))}
              <NewPlaylistForm onSubmit={createNew} />
            </div>
          </div>
        </div>
      )}
    </PlaylistPickerContext.Provider>
  );
}

function NewPlaylistForm({ onSubmit }: { onSubmit: (name: string) => Promise<void> }) {
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    await onSubmit(trimmed);
    setBusy(false);
  };
  return (
    <form
      className="mt-1 flex items-center gap-2 border-t border-edge px-3 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <input
        className="input-field"
        placeholder="New playlist name…"
        value={name}
        onChange={(e) => setName(e.target.value)}
        aria-label="New playlist name"
      />
      <button type="submit" className="icon-btn shrink-0" disabled={busy} aria-label="Create">
        <PlusIcon size={16} />
      </button>
    </form>
  );
}

export function usePlaylistPicker(): PlaylistPickerContextValue {
  const ctx = useContext(PlaylistPickerContext);
  if (!ctx) throw new Error("usePlaylistPicker must be used within PlaylistPickerProvider");
  return ctx;
}