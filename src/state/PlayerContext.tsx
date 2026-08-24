import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Song } from "@/api/subsonic";
import { recordListenFraction, recordPlay } from "@/lib/history";
import { prefetchLyrics } from "@/lib/lyrics";
import { findSimilarSongs } from "@/lib/recs/similar";
import { loadInterfacePrefs } from "@/lib/settings";
import { useApp } from "@/state/AppContext";

export type RepeatMode = "off" | "all" | "one";

interface PlayerContextValue {
  queue: Song[];
  index: number;
  current: Song | null;
  playing: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  muted: boolean;
  shuffle: boolean;
  repeatMode: RepeatMode;
  queueOpen: boolean;
  play: (songs: Song[], startIndex?: number) => void;
  playNext: (songs: Song[]) => void;
  addToQueue: (songs: Song[]) => void;
  toggle: () => void;
  next: () => void;
  prev: () => void;
  seek: (t: number) => void;
  /** Read the current playback position directly from the audio element (for smooth UI updates). */
  getPosition: () => number;
  setVolume: (v: number) => void;
  toggleMute: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setQueueOpen: (open: boolean) => void;
  removeFromQueue: (i: number) => void;
  moveQueue: (from: number, to: number) => void;
  clearQueue: () => void;
  jumpTo: (i: number) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

const VOLUME_KEY = "hypersonic:volume";
const QUEUE_KEY = "hypersonic:queue-state";
const POS_KEY = (id: string) => `hypersonic:pos:${id}`;

function shuffleArray<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { client } = useApp();
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const [queue, setQueue] = useState<Song[]>([]);
  const [index, setIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(() => {
    const v = Number(localStorage.getItem(VOLUME_KEY));
    return Number.isFinite(v) && v >= 0 && v <= 1 ? v : 0.9;
  });
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>("off");
  const [queueOpen, setQueueOpen] = useState(false);

  const queueRef = useRef(queue);
  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);
  const currentTimeRef = useRef(0);
  useEffect(() => {
    currentTimeRef.current = currentTime;
  }, [currentTime]);
  const indexRef = useRef(index);
  useEffect(() => {
    indexRef.current = index;
  }, [index]);
  const repeatRef = useRef(repeatMode);
  useEffect(() => {
    repeatRef.current = repeatMode;
  }, [repeatMode]);
  /** The queue as it stood before shuffle was enabled (used to restore). */
  const originalQueueRef = useRef<Song[]>([]);
  /** Position restore for the *next* loaded track. */
  const pendingSeekRef = useRef<number | null>(null);
  /** The track id that was last loaded (to record its listen fraction on switch). */
  const lastTrackIdRef = useRef<string | null>(null);
  /** Guard against parallel similar-queue fetches. */
  const fetchingMoreRef = useRef(false);

  const current = index >= 0 && index < queue.length ? queue[index] : null;

  // Restore queue / position / volume from a previous session.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(QUEUE_KEY);
      if (raw) {
        const snap = JSON.parse(raw) as {
          queue?: Song[];
          index?: number;
          repeatMode?: RepeatMode;
          shuffle?: boolean;
        };
        if (Array.isArray(snap.queue) && snap.queue.length > 0) {
          originalQueueRef.current = Array.isArray(snap.queue)
            ? snap.queue
            : [];
          setQueue(snap.queue);
          setIndex(snap.index ?? 0);
          if (snap.repeatMode) setRepeatMode(snap.repeatMode);
          setShuffle(!!snap.shuffle);
        }
      }
    } catch {
      // Corrupt or unavailable storage — start with an empty queue.
    }
  }, []);

  const play = useCallback((songs: Song[], startIndex = 0) => {
    if (songs.length === 0) return;
    originalQueueRef.current = songs;
    setQueue(songs);
    setIndex(Math.min(startIndex, songs.length - 1));
    setShuffle(false);
    setPlaying(true);
  }, []);

  const playNext = useCallback((songs: Song[]) => {
    if (songs.length === 0) return;
    const q = queueRef.current;
    if (q.length === 0) {
      originalQueueRef.current = songs;
      setQueue(songs);
      setIndex(0);
      setPlaying(true);
      return;
    }
    const at = Math.min(Math.max(indexRef.current + 1, 0), q.length);
    setQueue([...q.slice(0, at), ...songs, ...q.slice(at)]);
  }, []);

  const addToQueue = useCallback((songs: Song[]) => {
    if (songs.length === 0) return;
    setQueue((q) => [...q, ...songs]);
  }, []);

  const toggle = useCallback(() => {
    setPlaying((p) => (current ? !p : p));
  }, [current]);

  const next = useCallback(() => {
    const q = queueRef.current;
    const i = indexRef.current;
    if (i + 1 < q.length) {
      setIndex(i + 1);
      setPlaying(true);
    } else if (repeatRef.current === "all") {
      setIndex(0);
      setPlaying(true);
    }
  }, []);

  const prev = useCallback(() => {
    const el = audioRef.current;
    if (el && el.currentTime > 3) {
      el.currentTime = 0;
      return;
    }
    const i = indexRef.current;
    if (i > 0) {
      setIndex(i - 1);
      setPlaying(true);
    } else if (el) {
      el.currentTime = 0;
    }
  }, []);

  const seek = useCallback((t: number) => {
    const el = audioRef.current;
    if (el) el.currentTime = t;
    setCurrentTime(t);
  }, []);

  const getPosition = useCallback(
    () => audioRef.current?.currentTime ?? currentTimeRef.current,
    [],
  );

  const setVolume = useCallback((v: number) => {
    const clamped = Math.min(1, Math.max(0, v));
    setVolumeState(clamped);
    localStorage.setItem(VOLUME_KEY, String(clamped));
  }, []);

  const toggleMute = useCallback(() => setMuted((m) => !m), []);

  const toggleShuffle = useCallback(() => {
    const q = queueRef.current;
    if (q.length < 2) return;
    if (shuffle) {
      // Restore the pre-shuffle ordering, and keep the current song playing.
      const original = originalQueueRef.current;
      if (original.length === q.length) {
        const i = q[indexRef.current];
        const restoreIndex = Math.max(original.findIndex((s) => s.id === i?.id), 0);
        setQueue(original);
        setIndex(restoreIndex);
      }
      setShuffle(false);
      return;
    }
    const i = Math.min(indexRef.current, q.length - 1);
    const currentSong = q[i];
    const rest = shuffleArray(q.filter((_, k) => k !== i));
    originalQueueRef.current = q;
    setQueue([currentSong, ...rest]);
    setIndex(0);
    setShuffle(true);
  }, [shuffle]);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((m) => (m === "off" ? "all" : m === "all" ? "one" : "off"));
  }, []);

  const removeFromQueue = useCallback((i: number) => {
    const q = queueRef.current;
    const idx = indexRef.current;
    const nextQueue = q.filter((_, k) => k !== i);
    setQueue(nextQueue);
    if (i < idx) {
      setIndex(idx - 1);
    } else if (i === idx) {
      setIndex(nextQueue.length === 0 ? -1 : Math.min(idx, nextQueue.length - 1));
      if (nextQueue.length === 0) setPlaying(false);
    }
  }, []);

  const moveQueue = useCallback((from: number, to: number) => {
    const q = queueRef.current;
    if (from < 0 || from >= q.length || to < 0 || to >= q.length) return;
    const idx = indexRef.current;
    const nextQueue = [...q];
    const [item] = nextQueue.splice(from, 1);
    nextQueue.splice(to, 0, item);
    setQueue(nextQueue);
    if (from === idx) setIndex(to);
    else if (from < idx && to >= idx) setIndex(idx - 1);
    else if (from > idx && to <= idx) setIndex(idx + 1);
  }, []);

  const clearQueue = useCallback(() => {
    originalQueueRef.current = [];
    setQueue([]);
    setIndex(-1);
    setPlaying(false);
    setShuffle(false);
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.removeAttribute("src");
      el.load();
    }
  }, []);

  const jumpTo = useCallback((i: number) => {
    if (i < 0 || i >= queueRef.current.length) return;
    setIndex(i);
    setPlaying(true);
  }, []);

  // Auto-expand the queue with similar tracks so playback never just stops
  // after a single search-play. Starts with ~10, then when you reach the
  // 9th (index >= len - 2) it fetches the next 10 in the background.
  // Controlled by Settings → "Auto-expand queue with similar tracks".
  useEffect(() => {
    if (!loadInterfacePrefs().autoQueue) return;
    if (!client) return;
    if (fetchingMoreRef.current) return;
    if (queue.length === 0 || index < 0) return;
    if (index < queue.length - 2) return;
    const seed = queue[index];
    if (!seed) return;
    // Don't expand if we're repeating one track or shuffle just happened
    // and the queue is still being managed explicitly by the user.
    fetchingMoreRef.current = true;
    const queuedIds = new Set(queue.map((s) => s.id));
    findSimilarSongs(client, seed, 10)
      .then((songs) => {
        const fresh = songs.filter((s) => !queuedIds.has(s.id)).slice(0, 10);
        if (fresh.length > 0) {
          setQueue((q) => [...q, ...fresh]);
        }
      })
      .catch(() => {
        // best-effort — playback continues with what it has
      })
      .finally(() => {
        fetchingMoreRef.current = false;
      });
  }, [client, queue, index]);

  // Persist queue snapshot whenever it changes.
  useEffect(() => {
    if (queue.length === 0) {
      localStorage.removeItem(QUEUE_KEY);
      return;
    }
    try {
      localStorage.setItem(
        QUEUE_KEY,
        JSON.stringify({ queue, index, repeatMode, shuffle }),
      );
    } catch {
      // Storage full or unavailable — playback continues in memory.
    }
  }, [queue, index, repeatMode, shuffle]);

  // Load & start a new track when the current song changes.
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !client) return;
    // Record how much of the *previous* track was listened to before switching.
    const outgoingId = lastTrackIdRef.current;
    if (outgoingId && outgoingId !== current?.id) {
      if (Number.isFinite(el.duration) && el.duration > 0) {
        recordListenFraction(outgoingId, el.currentTime / el.duration);
      }
    }
    lastTrackIdRef.current = current?.id ?? null;
    if (!current) {
      el.pause();
      el.removeAttribute("src");
      el.load();
      pendingSeekRef.current = null;
      return;
    }
    const stored = Number(localStorage.getItem(POS_KEY(current.id)));
    pendingSeekRef.current =
      Number.isFinite(stored) && stored > 3 ? stored : null;
    el.src = client.streamUrl(current.id);
    el.load();
    if (playing) el.play().catch(() => setPlaying(false));
    // Prefetch lyrics so the Lyrics panel opens instantly.
    prefetchLyrics(client, current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, client]);

  // Record to history + notify the server about the new track.
  useEffect(() => {
    if (!current) return;
    recordPlay(current);
    client?.scrobble(current.id, false).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, client]);

  // React to explicit play/pause toggles.
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !current) return;
    if (playing) el.play().catch(() => setPlaying(false));
    else {
      el.pause();
      const id = queueRef.current[indexRef.current]?.id;
      if (id) {
        try {
          localStorage.setItem(POS_KEY(id), String(el.currentTime));
          if (Number.isFinite(el.duration) && el.duration > 0) {
            recordListenFraction(id, el.currentTime / el.duration);
          }
        } catch {
          // ignore
        }
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.volume = volume;
    el.muted = muted;
  }, [volume, muted]);

  const throttleRef = useRef(0);

  const handleTimeUpdate = () => {
    const el = audioRef.current;
    if (!el) return;
    setCurrentTime(el.currentTime);
    const now = Date.now();
    if (now - throttleRef.current > 5000) {
      throttleRef.current = now;
      const id = queueRef.current[indexRef.current]?.id;
      if (id) {
        try {
          localStorage.setItem(POS_KEY(id), String(el.currentTime));
          if (Number.isFinite(el.duration) && el.duration > 0) {
            recordListenFraction(id, el.currentTime / el.duration);
          }
        } catch {
          // ignore
        }
      }
    }
  };

  const handleLoadedMetadata = () => {
    const el = audioRef.current;
    if (!el) return;
    if (Number.isFinite(el.duration)) setDuration(el.duration);
    if (pendingSeekRef.current != null) {
      const t = pendingSeekRef.current;
      pendingSeekRef.current = null;
      if (t > 3 && t < el.duration - 4) el.currentTime = t;
    }
    setCurrentTime(el.currentTime);
  };

  const handleEnded = () => {
    const q = queueRef.current;
    const i = indexRef.current;
    const song = q[i];
    if (song) {
      client?.scrobble(song.id, true).catch(() => {});
      recordListenFraction(song.id, 1);
      try {
        localStorage.removeItem(POS_KEY(song.id));
      } catch {
        // ignore
      }
    }
    if (repeatRef.current === "one") {
      const el = audioRef.current;
      if (el) {
        el.currentTime = 0;
        void el.play().catch(() => {});
      }
      return;
    }
    if (i + 1 < q.length) {
      setIndex(i + 1);
      setPlaying(true);
    } else if (repeatRef.current === "all") {
      setIndex(0);
      setPlaying(true);
    } else {
      setPlaying(false);
    }
  };

  return (
    <PlayerContext.Provider
      value={{
        queue,
        index,
        current,
        playing,
        currentTime,
        duration,
        volume,
        muted,
        shuffle,
        repeatMode,
        queueOpen,
        play,
        playNext,
        addToQueue,
        toggle,
        next,
        prev,
        seek,
        getPosition,
        setVolume,
        toggleMute,
        toggleShuffle,
        cycleRepeat,
        setQueueOpen,
        removeFromQueue,
        moveQueue,
        clearQueue,
        jumpTo,
      }}
    >
      <audio
        ref={audioRef}
        preload="auto"
        onTimeUpdate={handleTimeUpdate}
        onLoadedMetadata={handleLoadedMetadata}
        onEnded={handleEnded}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      {children}
    </PlayerContext.Provider>
  );
}

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used within PlayerProvider");
  return ctx;
}