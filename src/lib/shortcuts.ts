import { useEffect } from "react";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";
import { usePlayerUi } from "@/state/PlayerUiContext";

interface ShortcutDef {
  keys: string;
  label: string;
}

/** Shared metadata so Settings and the handler stay in sync. */
export const SHORTCUTS: ShortcutDef[] = [
  { keys: "Space", label: "Play / pause" },
  { keys: "N", label: "Next track" },
  { keys: "P", label: "Previous track" },
  { keys: "S", label: "Toggle shuffle" },
  { keys: "R", label: "Cycle repeat" },
  { keys: "M", label: "Mute / unmute" },
  { keys: "↑ / ↓", label: "Volume" },
  { keys: "← / →", label: "Seek ±5s" },
  { keys: "/", label: "Focus search" },
  { keys: "Q", label: "Toggle queue" },
  { keys: "L", label: "Open now playing" },
  { keys: "Esc", label: "Close dialog" },
];

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable
  );
}

/** Global keyboard shortcuts (§68). Mount once inside the app shell. */
export function useGlobalShortcuts() {
  const { navigate } = useApp();
  const player = usePlayer();
  const playerUi = usePlayerUi();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      switch (e.key) {
        case " ":
          e.preventDefault();
          player.toggle();
          break;
        case "n":
        case "N":
          e.preventDefault();
          player.next();
          break;
        case "p":
        case "P":
          e.preventDefault();
          player.prev();
          break;
        case "s":
        case "S":
          player.toggleShuffle();
          break;
        case "r":
        case "R":
          player.cycleRepeat();
          break;
        case "m":
        case "M":
          player.toggleMute();
          break;
        case "ArrowUp":
          e.preventDefault();
          player.setVolume(player.volume + 0.05);
          break;
        case "ArrowDown":
          e.preventDefault();
          player.setVolume(player.volume - 0.05);
          break;
        case "ArrowLeft":
          e.preventDefault();
          player.seek(player.currentTime - 5);
          break;
        case "ArrowRight":
          e.preventDefault();
          player.seek(player.currentTime + 5);
          break;
        case "/":
          e.preventDefault();
          window.dispatchEvent(new Event("tut:focus-search"));
          break;
        case "q":
        case "Q":
          player.setQueueOpen(!player.queueOpen);
          break;
        case "l":
        case "L":
          playerUi.openNowPlaying();
          break;
        default:
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [player, playerUi, navigate]);
}

export type { ShortcutDef };