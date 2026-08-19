import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";
import type { Song } from "@/api/subsonic";

interface PlayerUiContextValue {
  nowPlayingOpen: boolean;
  openNowPlaying: () => void;
  closeNowPlaying: () => void;
  trackInfo: Song | null;
  openTrackInfo: (song: Song) => void;
  closeTrackInfo: () => void;
}

const PlayerUiContext = createContext<PlayerUiContextValue | null>(null);

export function PlayerUiProvider({ children }: { children: ReactNode }) {
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [trackInfo, setTrackInfo] = useState<Song | null>(null);

  const openNowPlaying = useCallback(() => setNowPlayingOpen(true), []);
  const closeNowPlaying = useCallback(() => setNowPlayingOpen(false), []);
  const openTrackInfo = useCallback((song: Song) => setTrackInfo(song), []);
  const closeTrackInfo = useCallback(() => setTrackInfo(null), []);

  return (
    <PlayerUiContext.Provider
      value={{
        nowPlayingOpen,
        openNowPlaying,
        closeNowPlaying,
        trackInfo,
        openTrackInfo,
        closeTrackInfo,
      }}
    >
      {children}
    </PlayerUiContext.Provider>
  );
}

export function usePlayerUi(): PlayerUiContextValue {
  const ctx = useContext(PlayerUiContext);
  if (!ctx) throw new Error("usePlayerUi must be used within PlayerUiProvider");
  return ctx;
}