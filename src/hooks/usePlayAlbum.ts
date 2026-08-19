import { useCallback } from "react";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";

/** Fetch an album's tracks and start playing it. */
export function usePlayAlbum(): (albumId: string) => Promise<void> {
  const { client } = useApp();
  const { play } = usePlayer();

  return useCallback(
    async (albumId: string) => {
      if (!client) return;
      const album = await client.getAlbum(albumId);
      play(album.songs);
    },
    [client, play],
  );
}