import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Artwork } from "@/components/Artwork";
import {
  HeartIcon,
  HeartOutlineIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  VolumeIcon,
  VolumeXIcon,
  XIcon,
} from "@/components/icons";
import { formatTime } from "@/lib/format";
import {
  cachedLyrics,
  normalizeLyrics,
  resolveLyrics,
} from "@/lib/lyrics";
import { useAsync } from "@/lib/useAsync";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";
import { usePlayerUi } from "@/state/PlayerUiContext";
import { useToast } from "@/state/ToastContext";

const AUTO_SCROLL_MS = 220;

function LyricsPanel() {
  const { client } = useApp();
  const { current, currentTime } = usePlayer();
  const activeRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrolledAway, setScrolledAway] = useState(false);
  const { data, loading } = useAsync(
    async () => {
      if (!current) return null;
      // Use the per-song cache when this track was already resolved
      // (usually by the prefetch that runs when playback starts).
      const hit = cachedLyrics(current.id);
      if (hit !== undefined) return hit;
      return resolveLyrics(client, current);
    },
    [client, current?.id],
    { enabled: !!current },
  );

  const normalized = normalizeLyrics(data);
  const activeIndex = normalized?.synced
    ? normalized.lines.findIndex((l, i) => {
        const next = normalized.lines[i + 1]?.start ?? Infinity;
        return currentTime * 1000 >= l.start && currentTime * 1000 < next;
      })
    : -1;

  // Eased, rAF-driven scroll so the active line glides into place instead of
  // snapping. Cancels any in-flight animation when the target moves again.
  const rafRef = useRef<number | null>(null);
  const smoothScrollTo = (target: number, duration = AUTO_SCROLL_MS) => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    cancelAnimationFrame(rafRef.current ?? 0);
    const start = scroller.scrollTop;
    const delta = target - start;
    const t0 = performance.now();
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / duration);
      scroller.scrollTop = start + delta * ease(t);
      if (t < 1) rafRef.current = requestAnimationFrame(step);
      else rafRef.current = null;
    };
    rafRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    const el = activeRef.current;
    const scroller = scrollRef.current;
    if (!el || !scroller || activeIndex < 0 || scrolledAway) return;

    const viewport = scroller.clientHeight;
    const target = Math.max(
      0,
      Math.min(
        el.offsetTop - viewport * 0.4,
        scroller.scrollHeight - viewport,
      ),
    );
    if (Math.abs(target - scroller.scrollTop) > 2) smoothScrollTo(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeIndex]);

  const handleScroll = () => {
    const scroller = scrollRef.current;
    const active = activeRef.current;
    if (!scroller || !active) return;
    const sTop = scroller.scrollTop;
    const sBottom = sTop + scroller.clientHeight;
    const aTop = active.offsetTop - scroller.offsetTop;
    const aBottom = aTop + active.offsetHeight;
    setScrolledAway(aTop < sTop + 8 || aBottom > sBottom - 8);
  };

  const syncToActive = () => {
    if (activeRef.current && scrollRef.current) {
      const lineTop = activeRef.current.offsetTop;
      const viewport = scrollRef.current.clientHeight;
      const target = Math.max(
        0,
        Math.min(
          lineTop - viewport * 0.4,
          scrollRef.current.scrollHeight - viewport,
        ),
      );
      smoothScrollTo(target, AUTO_SCROLL_MS);
    }
    setScrolledAway(false);
  };

  if (!current) return null;

  return (
    <div className="relative h-full">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="lyrics-scroller h-full overflow-y-auto px-2"
      >
        {loading ? (
          <p className="px-4 py-10 text-center text-sm text-mute">Loading lyrics…</p>
        ) : !normalized ? (
          <p className="px-4 py-10 text-center text-sm text-mute">No lyrics available</p>
        ) : !normalized.synced ? (
          <div className="space-y-3 px-2 py-4">
            {normalized.lines.map((l, i) => (
              <p key={i} className="text-sm leading-relaxed text-primary">
                {l.value}
              </p>
            ))}
          </div>
        ) : (
          <div className="space-y-4 px-2 py-4">
            {normalized.lines.map((l, i) => {
              const active = i === activeIndex;
              return (
                <div
                  key={i}
                  ref={active ? activeRef : undefined}
                  className={`lyric-line text-lg leading-relaxed ${
                    active
                      ? "lyric-line-active font-medium text-strong"
                      : "text-[var(--text-muted)]"
                  }`}
                >
                  {l.value}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {normalized?.synced && scrolledAway && activeIndex >= 0 && (
        <button
          type="button"
          onClick={syncToActive}
          className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-edge bg-[rgb(var(--surface-card)/0.95)] px-3 py-1.5 text-xs font-medium text-primary shadow-xl transition hover:bg-[rgb(var(--surface-hover))]"
        >
          <span aria-hidden className="text-accent">↓</span>
          Sync to current line
        </button>
      )}
    </div>
  );
}

export function NowPlayingModal() {
  const { client } = useApp();
  const { toast } = useToast();
  const { nowPlayingOpen, closeNowPlaying } = usePlayerUi();
  const {
    current,
    playing,
    toggle,
    next,
    prev,
    currentTime,
    duration,
    seek,
    volume,
    muted,
    shuffle,
    repeatMode,
    toggleShuffle,
    cycleRepeat,
    setVolume,
    toggleMute,
  } = usePlayer();
  const [favorite, setFavorite] = useState(!!current?.starred);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeNowPlaying();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [nowPlayingOpen, closeNowPlaying]);

  if (!nowPlayingOpen) return null;

  const toggleFavorite = async () => {
    if (!current) return;
    const next = !favorite;
    setFavorite(next);
    toast(next ? "Added to favorites" : "Removed from favorites", next ? "success" : "default");
    try {
      if (next) await client?.star([current.id]);
      else await client?.unstar([current.id]);
    } catch {
      setFavorite(!next);
      toast("Couldn't update favorites", "error");
    }
  };

  const coverUrl = current?.coverArt ? client?.coverUrl(current.coverArt, 600) : undefined;

  return createPortal(
    <div className="fixed inset-0 z-[65] flex flex-col bg-surface">
      {/* Blurred artwork backdrop */}
      {coverUrl && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <img
            src={coverUrl}
            alt=""
            className="h-full w-full scale-110 object-cover opacity-30 blur-2xl"
          />
          <div className="absolute inset-0 bg-[linear-gradient(to_bottom,rgb(var(--surface)/0.2),rgb(var(--surface))_70%)]" />
        </div>
      )}

      <header className="relative z-10 flex items-center justify-between px-4 py-3 sm:px-8">
        <span className="text-sm text-mute">Now playing</span>
        <button type="button" className="icon-btn" aria-label="Close" onClick={closeNowPlaying}>
          <XIcon size={20} />
        </button>
      </header>

      <div className="relative z-10 grid min-h-0 flex-1 grid-rows-[auto_auto_auto_1fr] gap-4 overflow-y-auto p-4 pb-8 sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(320px,440px)] lg:grid-rows-1 lg:items-center lg:gap-10 lg:overflow-hidden">
        <div className="flex flex-col items-center gap-5">
          <Artwork
            art={current?.coverArt}
            alt={current?.title}
            size={640}
            className="aspect-square w-full max-w-sm rounded-xl object-cover shadow-2xl sm:max-w-md"
          />
          <div className="text-center">
            <div className="text-2xl font-bold text-strong">{current?.title ?? "Nothing playing"}</div>
            <div className="mt-1 text-sm text-mute">
              {current ? `${current.artist} — ${current.album}` : " "}
            </div>
          </div>
        </div>

        <div className="lg:flex lg:h-full lg:flex-col lg:gap-6 lg:overflow-hidden">
          <div className="mx-auto flex items-center gap-3 sm:hidden">
            <button
              type="button"
              aria-label={favorite ? "Remove from favorites" : "Add to favorites"}
              onClick={toggleFavorite}
              className={`icon-btn ${favorite ? "text-accent" : ""}`}
            >
              {favorite ? <HeartIcon size={20} /> : <HeartOutlineIcon size={20} />}
            </button>
          </div>

          <div className="mx-auto flex w-full max-w-md flex-col gap-3">
            <div className="flex items-center gap-2">
              <span className="w-10 text-right text-[11px] tabular-nums text-mute">
                {formatTime(currentTime)}
              </span>
              <input
                type="range"
                min={0}
                max={duration || 1}
                step={0.5}
                value={Math.min(currentTime, duration || 0)}
                onChange={(e) => seek(Number(e.target.value))}
                disabled={!current}
                aria-label="Seek"
                className="h-1 flex-1 cursor-pointer"
              />
              <span className="w-10 text-[11px] tabular-nums text-mute">
                {formatTime(duration)}
              </span>
            </div>

            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                aria-label={shuffle ? "Shuffle on" : "Shuffle off"}
                onClick={toggleShuffle}
                className={`icon-btn ${shuffle ? "text-accent" : ""}`}
              >
                <ShuffleIcon size={20} />
              </button>
              <button type="button" aria-label="Previous" onClick={prev} className="icon-btn">
                <PrevIcon size={24} />
              </button>
              <button
                type="button"
                aria-label={playing ? "Pause" : "Play"}
                onClick={toggle}
                className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--text-strong)] text-[rgb(var(--surface))] transition hover:bg-accent hover:text-[var(--accent-ink)]"
              >
                {playing ? <PauseIcon size={24} /> : <PlayIcon size={24} />}
              </button>
              <button type="button" aria-label="Next" onClick={next} className="icon-btn">
                <NextIcon size={24} />
              </button>
              <button
                type="button"
                aria-label="Repeat"
                onClick={cycleRepeat}
                className={`icon-btn ${repeatMode !== "off" ? "text-accent" : ""}`}
              >
                {repeatMode === "one" ? <RepeatOneIcon size={20} /> : <RepeatIcon size={20} />}
              </button>
            </div>

            <div className="flex items-center justify-center gap-3">
              <button
                type="button"
                aria-label={muted ? "Unmute" : "Mute"}
                onClick={toggleMute}
                className="icon-btn"
              >
                {muted || volume === 0 ? <VolumeXIcon size={18} /> : <VolumeIcon size={18} />}
              </button>
              <input
                type="range"
                min={0}
                max={100}
                value={muted ? 0 : Math.round(volume * 100)}
                onChange={(e) => setVolume(Number(e.target.value) / 100)}
                aria-label="Volume"
                className="h-1 w-28 cursor-pointer"
              />
              <button
                type="button"
                aria-label={favorite ? "Remove from favorites" : "Add to favorites"}
                onClick={toggleFavorite}
                className={`icon-btn hidden sm:inline-flex ${favorite ? "text-accent" : ""}`}
              >
                {favorite ? <HeartIcon size={18} /> : <HeartOutlineIcon size={18} />}
              </button>
            </div>
          </div>

          <div className="mt-6 min-h-0 flex-1 lg:mt-0">
            <div className="label mb-2 px-2">Lyrics</div>
            <LyricsPanel />
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}