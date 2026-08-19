import { useState } from "react";
import { PlaylistArt } from "@/components/PlaylistArt";
import { SongList } from "@/components/SongList";
import { EmptyState, ListSkeleton } from "@/components/States";
import { ListIcon, PlayIcon, PlusIcon, ShuffleIcon, SparklesIcon } from "@/components/icons";
import { shuffle } from "@/lib/format";
import { useMadeForYou, saveMadeForYouPlaylist } from "@/lib/recs/useMadeForYou";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";
import { useToast } from "@/state/ToastContext";

export function MadeForYouView() {
  const { client, navigate } = useApp();
  const { play } = usePlayer();
  const { toast } = useToast();
  const { songs, loading } = useMadeForYou();
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (saving || songs.length === 0) return;
    setSaving(true);
    try {
      const p = await saveMadeForYouPlaylist(client!, songs);
      toast(p.name === "Made for you" ? "Playlist updated" : "Playlist saved", "success");
      navigate({ kind: "playlist", id: p.id });
    } catch {
      toast("Couldn't save the playlist", "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 sm:p-8">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:gap-8">
        <PlaylistArt songs={songs} size="lg" className="shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="label flex items-center gap-1.5 text-accent">
            <SparklesIcon size={14} />
            Made for you
          </div>
          <h1 className="mt-1 font-display text-3xl leading-tight tracking-tight text-strong sm:text-4xl">
            Made for you
          </h1>
          <p className="mt-2 max-w-lg text-sm text-mute">
            A custom playlist based on your listening habits — refreshed as you
            keep listening.
          </p>
          <p className="mt-1 text-sm text-mute">
            {songs.length} songs
            {songs.length > 0
              ? ` · ${Math.round(
                  songs.reduce((t, s) => t + (s.duration ?? 0), 0) / 60,
                )} min`
              : ""}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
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
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void save()}
              disabled={saving || songs.length === 0}
            >
              {saving ? <ListIcon size={16} /> : <PlusIcon size={16} />}
              {saving ? "Saving…" : "Save to playlists"}
            </button>
          </div>
        </div>
      </div>

      <div className="mt-8">
        {loading ? (
          <ListSkeleton n={10} />
        ) : songs.length === 0 ? (
          <div className="py-10">
            <EmptyState
              title="No recommendations yet"
              subtitle="Listen to more tracks (at least 20) and this playlist will build itself from your habits."
            />
          </div>
        ) : (
          <SongList songs={songs} showCover showAlbum />
        )}
      </div>
    </div>
  );
}