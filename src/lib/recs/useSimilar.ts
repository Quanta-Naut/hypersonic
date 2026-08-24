/**
 * "More like this" hook: finds songs similar to a seed track and starts
 * playing them immediately. Used from the song context menu.
 */

import { useCallback, useRef } from "react";
import type { Song } from "@/api/subsonic";
import { findSimilarSongs } from "@/lib/recs/similar";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";
import { useToast } from "@/state/ToastContext";

export function useSimilarSongs() {
  const { client } = useApp();
  const { play } = usePlayer();
  const { toast } = useToast();
  const busy = useRef(false);

  const playSimilar = useCallback(
    async (song: Song) => {
      if (!client || busy.current) return;
      busy.current = true;
      try {
        const songs = await findSimilarSongs(client, song);
        if (songs.length === 0) {
          toast("No similar songs found", "error");
          return;
        }
        play(songs);
        toast(`Playing ${songs.length} songs like “${song.title}”`, "success");
      } catch {
        toast("Couldn't find similar songs", "error");
      } finally {
        busy.current = false;
      }
    },
    [client, play, toast],
  );

  return { playSimilar };
}