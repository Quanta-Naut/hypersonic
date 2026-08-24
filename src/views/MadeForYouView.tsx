import { useMemo, useState } from "react";
import { SongList } from "@/components/SongList";
import { EmptyState, ListSkeleton } from "@/components/States";
import { Artwork } from "@/components/Artwork";
import { ListIcon, PlayIcon, PlusIcon, RefreshCwIcon, ShuffleIcon } from "@/components/icons";
import { DISCOVERY_MODES } from "@/engine";
import type { DiscoveryModeId } from "@/engine";
import { hashString, seededRandom } from "@/engine";
import { shuffle } from "@/lib/format";
import { saveMadeForYouPlaylist, useMadeForYou } from "@/lib/recs/useMadeForYou";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";
import { useToast } from "@/state/ToastContext";

function durationLabel(songs: { duration?: number }[]): string {
  const total = songs.reduce((t, s) => t + (s.duration ?? 0), 0);
  if (total <= 0) return "";
  const h = Math.floor(total / 3600);
  const m = Math.round((total % 3600) / 60);
  return h > 0 ? `${h} hr ${m} min` : `${m} min`;
}

/**
 * A dedicated page for one discovery playlist (For You, Discover, …).
 * Each mode is its own playlist — no in-page switching; entry points are
 * the cards on Home and deep links like #/made-for-you?mode=discover.
 */
export function MadeForYouView({ initialMode }: { initialMode?: string } = {}) {
  const { client, navigate } = useApp();
  const { play } = usePlayer();
  const { toast } = useToast();
  const { loading, modeSongs, refreshMode } = useMadeForYou();
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const activeMode: DiscoveryModeId =
    initialMode && DISCOVERY_MODES.some((m) => m.id === initialMode)
      ? (initialMode as DiscoveryModeId)
      : "foryou";
  const modeInfo = DISCOVERY_MODES.find((m) => m.id === activeMode) ?? DISCOVERY_MODES[0];

  const visibleSongs = useMemo(() => modeSongs.get(activeMode) ?? [], [modeSongs, activeMode]);

  const ready = visibleSongs.length > 0;
  const busy = loading && visibleSongs.length === 0;

  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      refreshMode(activeMode);
      toast("Mix refreshed — pulling in new releases", "success");
    } finally {
      setTimeout(() => setRefreshing(false), 600);
    }
  };

  const save = async () => {
    if (saving || visibleSongs.length === 0) return;
    setSaving(true);
    try {
      const name =
        activeMode === "foryou" ? "Made for you" : `Made for you · ${modeInfo.label}`;
      const p = await saveMadeForYouPlaylist(client!, visibleSongs, name);
      toast("Saved to playlists", "success");
      navigate({ kind: "playlist", id: p.id });
    } catch {
      toast("Couldn't save the playlist", "error");
    } finally {
      setSaving(false);
    }
  };

  const dur = durationLabel(visibleSongs);
  const headerCover = useMemo(() => visibleSongs.find((s) => s.coverArt)?.coverArt, [visibleSongs]);
  const headerBg = useMemo(() => {
    const base = ["#B8FF4A", "#22D3EE", "#FBBF24", "#A78BFA", "#F472B6"] as const;
    const TTL_MS = 10 * 3600 * 1000;
    const windowId = Math.floor(Date.now() / TTL_MS);
    const rnd = seededRandom(hashString(String(windowId)));
    const colors = [...base];
    for (let i = colors.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [colors[i], colors[j]] = [colors[j], colors[i]];
    }
    const map: Record<string, string> = {};
    DISCOVERY_MODES.forEach((m, i) => {
      map[m.id] = colors[i % colors.length];
    });
    return map[modeInfo.id] ?? "#B8FF4A";
  }, [modeInfo.id]);
  const headerDark = useMemo(() => {
    const n = parseInt(headerBg.slice(1), 16);
    const lum = (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
    return lum < 0.52;
  }, [headerBg]);

  return (
    <div className="p-6 sm:p-8">
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
        <div className="relative h-36 w-36 shrink-0 overflow-hidden rounded-xl border border-white/5 bg-card shadow-lg sm:h-44 sm:w-44">
          {headerCover ? (
            <Artwork art={headerCover} alt={modeInfo.label} size={400} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-accent/20 via-card to-hover text-2xl font-bold text-mute">
              {modeInfo.label[0]}
            </div>
          )}
          <div
            className="absolute inset-x-2 bottom-2 flex items-center rounded-lg px-3 py-2"
            style={{ background: headerBg }}
          >
            <span
              className="block truncate text-xs font-bold leading-none tracking-tight"
              style={{ color: headerDark ? "#fff" : "#0B0B0D" }}
            >
              {modeInfo.label}
            </span>
          </div>
        </div>
        <div className="min-w-0">
          <div className="label mb-2 flex items-center gap-1.5">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-accent" />
            Made for you
          </div>
          <h1 className="font-display text-3xl leading-tight tracking-tight text-strong sm:text-4xl">
            {modeInfo.label}
          </h1>
          <p className="mt-2 max-w-lg text-sm text-mute">{modeInfo.description}</p>
          <p className="mt-1 text-sm text-mute">
            {visibleSongs.length} songs{dur ? ` · ${dur}` : ""}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-primary"
              disabled={visibleSongs.length === 0}
              onClick={() => play(visibleSongs)}
            >
              <PlayIcon size={16} />
              Play
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              disabled={visibleSongs.length === 0}
              onClick={() => play(shuffle(visibleSongs))}
            >
              <ShuffleIcon size={16} />
              Shuffle
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void save()}
              disabled={saving || visibleSongs.length === 0}
            >
              {saving ? <ListIcon size={16} /> : <PlusIcon size={16} />}
              {saving ? "Saving…" : "Save to playlists"}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => void handleRefresh()}
              disabled={refreshing || loading}
              title="Refresh this mix now (pulls in new releases)"
            >
              <RefreshCwIcon size={16} className={refreshing ? "animate-spin" : ""} />
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </div>
      </div>

      <div className="mt-8">
        {busy ? (
          <ListSkeleton n={10} />
        ) : !ready || visibleSongs.length === 0 ? (
          <div className="py-10">
            <EmptyState
              title={`Nothing in ${modeInfo.label} yet`}
              subtitle="Keep listening — this mix builds itself from your habits."
            />
          </div>
        ) : (
          <SongList songs={visibleSongs} showCover showAlbum />
        )}
      </div>
    </div>
  );
}