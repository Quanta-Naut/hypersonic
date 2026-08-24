import { Artwork } from "@/components/Artwork";
import {
  HeartIcon,
  HeartOutlineIcon,
  LyricsIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  QueueIcon,
  RepeatIcon,
  RepeatOneIcon,
  ShuffleIcon,
  VolumeIcon,
  VolumeXIcon,
} from "@/components/icons";
import { formatTime } from "@/lib/format";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";
import { usePlayerUi } from "@/state/PlayerUiContext";
import { useToast } from "@/state/ToastContext";
import { useEffect, useRef, useState } from "react";

export function PlayerBar() {
  const { client } = useApp();
  const { toast } = useToast();
  const { openNowPlaying } = usePlayerUi();
  const {
    current,
    playing,
    toggle,
    next,
    prev,
    duration,
    seek,
    getPosition,
    volume,
    muted,
    shuffle,
    repeatMode,
    toggleShuffle,
    cycleRepeat,
    setVolume,
    toggleMute,
    setQueueOpen,
    queue,
  } = usePlayer();
  const [favorite, setFavorite] = useState(!!current?.starred);
  const seekRef = useRef<HTMLInputElement | null>(null);
  const seekMiniRef = useRef<HTMLInputElement | null>(null);
  const timeRef = useRef<HTMLSpanElement | null>(null);

  // Drive the seek bar fill and the time label directly from the audio element
  // on every frame. The input and label are *uncontrolled* (no React `value` /
  // text child bound to `currentTime`), otherwise every ~4Hz timeupdate
  // re-render snaps them back and the rAF loop has to catch up — jitter.
  useEffect(() => {
    if (!current) return;
    let raf = 0;
    const paint = () => {
      const t = Math.min(getPosition(), duration || 0);
      for (const el of [seekRef.current, seekMiniRef.current]) {
        if (!el) continue;
        const d = duration || 1;
        el.style.setProperty("--pct", d > 0 ? (t / d).toFixed(4) : "0");
        el.value = String(t);
      }
      if (timeRef.current) timeRef.current.textContent = formatTime(t);
    };
    paint();
    const tick = () => {
      paint();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [current, duration, getPosition]);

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

  return (
    <>
      {/* Mobile mini player: cover + title + play/next. Tap expands. */}
      <div className="relative z-30 flex h-16 shrink-0 items-center gap-3 border-t border-edge bg-card px-3 md:hidden">
        <input
          ref={seekMiniRef}
          type="range"
          min={0}
          max={duration || 1}
          step="any"
          defaultValue={0}
          onChange={(e) => seek(Number(e.target.value))}
          disabled={!current}
          aria-label="Seek"
          className="player-progress absolute inset-x-0 top-0 z-20 disabled:opacity-40"
        />
        <button
          type="button"
          aria-label="Expand player"
          onClick={openNowPlaying}
          className="flex min-w-0 flex-1 items-center gap-3 py-2 text-left"
        >
          <Artwork
            art={current?.coverArt}
            alt={current?.title}
            size={80}
            className="h-11 w-11 shrink-0 rounded-md object-cover"
          />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold text-strong">
              {current?.title ?? "Nothing playing"}
            </span>
            <span className="block truncate text-xs text-mute">
              {current?.artist ?? "Pick a song to get started"}
            </span>
          </span>
        </button>
        <button
          type="button"
          aria-label={playing ? "Pause" : "Play"}
          disabled={!current}
          onClick={toggle}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--text-strong)] text-[rgb(var(--surface))] transition active:bg-accent active:text-[var(--accent-ink)] disabled:opacity-40"
        >
          {playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
        </button>
        <button
          type="button"
          aria-label="Next"
          disabled={!current}
          onClick={next}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-mute transition hover:bg-hover hover:text-strong disabled:opacity-40"
        >
          <NextIcon size={22} />
        </button>
      </div>

      {/* Desktop player */}
      <div className="relative z-30 hidden h-20 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-t border-edge bg-card px-4 sm:px-6 md:grid">
      <input
        ref={seekRef}
        type="range"
        min={0}
        max={duration || 1}
        step="any"
        defaultValue={0}
        onChange={(e) => seek(Number(e.target.value))}
        disabled={!current}
        aria-label="Seek"
        className="player-progress absolute inset-x-0 top-0 z-20 disabled:opacity-40"
      />

      {/* Now playing */}
      <div className="flex min-w-0 items-center gap-3 justify-self-start">
        <button
          type="button"
          aria-label="Expand player"
          onClick={openNowPlaying}
          className="group relative shrink-0"
        >
          <Artwork
            art={current?.coverArt}
            alt={current?.title}
            size={80}
            className="h-14 w-14 rounded-md object-cover transition group-hover:brightness-90"
          />
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-strong">
              {current?.title ?? "Nothing playing"}
            </span>
            {current && (
              <button
                type="button"
                aria-label={favorite ? "Remove from favorites" : "Add to favorites"}
                onClick={toggleFavorite}
                className={`shrink-0 ${favorite ? "text-accent" : "text-mute hover:text-strong"}`}
              >
                {favorite ? <HeartIcon size={15} /> : <HeartOutlineIcon size={15} />}
              </button>
            )}
          </div>
          <div className="truncate text-xs text-mute">
            {current ? `${current.artist} · ${current.album}` : "Pick a song to get started"}
          </div>
        </div>
      </div>

      {/* Transport */}
      <div className="flex flex-col items-center gap-1 justify-self-center">
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label={shuffle ? "Shuffle on" : "Shuffle off"}
            onClick={toggleShuffle}
            disabled={!current}
            className={`icon-btn disabled:opacity-40 ${shuffle ? "text-accent" : ""}`}
          >
            <ShuffleIcon size={18} />
          </button>
          <button
            type="button"
            aria-label="Previous"
            disabled={!current}
            onClick={prev}
            className="icon-btn disabled:opacity-40"
          >
            <PrevIcon size={20} />
          </button>
          <button
            type="button"
            aria-label={playing ? "Pause" : "Play"}
            disabled={!current}
            onClick={toggle}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--text-strong)] text-[rgb(var(--surface))] transition hover:bg-accent hover:text-[var(--accent-ink)] disabled:opacity-40"
          >
            {playing ? <PauseIcon size={18} /> : <PlayIcon size={18} />}
          </button>
          <button
            type="button"
            aria-label="Next"
            disabled={!current}
            onClick={next}
            className="icon-btn disabled:opacity-40"
          >
            <NextIcon size={20} />
          </button>
          <button
            type="button"
            aria-label={
              repeatMode === "off"
                ? "Repeat off"
                : repeatMode === "all"
                  ? "Repeat queue"
                  : "Repeat track"
            }
            onClick={cycleRepeat}
            disabled={!current}
            className={`icon-btn disabled:opacity-40 ${
              repeatMode !== "off" ? "text-accent" : ""
            }`}
          >
            {repeatMode === "one" ? (
              <RepeatOneIcon size={18} />
            ) : (
              <RepeatIcon size={18} />
            )}
          </button>
        </div>
      </div>

      {/* Timer + volume + lyrics + queue */}
      <div className="flex min-w-0 items-center justify-end gap-1 justify-self-end">
        <div className="mr-1 hidden items-center gap-1 md:flex">
          <span
            ref={timeRef}
            className="w-10 text-right text-[11px] tabular-nums text-mute"
          />
          <span className="text-[11px] text-muted">/</span>
          <span className="w-10 text-[11px] tabular-nums text-mute">
            {formatTime(duration)}
          </span>
        </div>
        <button
          type="button"
          aria-label="Lyrics"
          onClick={openNowPlaying}
          className="hidden icon-btn md:inline-flex"
        >
          <LyricsIcon size={19} />
        </button>
        <button
          type="button"
          aria-label={muted ? "Unmute" : "Mute"}
          onClick={toggleMute}
          className="icon-btn"
        >
          {muted || volume === 0 ? (
            <VolumeXIcon size={20} />
          ) : (
            <VolumeIcon size={20} />
          )}
        </button>
        <input
          type="range"
          min={0}
          max={100}
          value={muted ? 0 : Math.round(volume * 100)}
          onChange={(e) => setVolume(Number(e.target.value) / 100)}
          aria-label="Volume"
          className="hidden h-1 w-20 cursor-pointer sm:block md:w-24"
        />
        <button
          type="button"
          aria-label="Queue"
          onClick={() => setQueueOpen(true)}
          className="icon-btn relative"
        >
          <QueueIcon size={20} />
          {queue.length > 0 && (
            <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-[var(--accent-ink)]">
              {queue.length}
            </span>
          )}
        </button>
      </div>
      </div>
    </>
  );
}