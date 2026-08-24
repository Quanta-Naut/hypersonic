import { useCallback } from "react";
import type { Album, Artist, Song } from "@/api/subsonic";
import {
  DownloadIcon,
  HeartIcon,
  HeartOutlineIcon,
  InfoIcon,
  LyricsIcon,
  MusicIcon,
  PlusIcon,
  QueueIcon,
  ShuffleIcon,
  DiscIcon,
  UsersIcon,
  SparklesIcon,
} from "@/components/icons";
import type { MenuEntry } from "@/components/Menu";
import { useSimilarSongs } from "@/lib/recs/useSimilar";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";
import { usePlaylistPicker } from "@/state/PlaylistPickerContext";
import { usePlayerUi } from "@/state/PlayerUiContext";
import { useToast } from "@/state/ToastContext";

export interface FavoriteToggle {
  starred?: boolean;
  onToggleFavorite?: (song: Song) => void;
}

/** Shareable context-menu actions for songs, albums and artists. */
export function useMediaActions() {
  const { client, navigate } = useApp();
  const { play, playNext, addToQueue } = usePlayer();
  const { toast } = useToast();
  const picker = usePlaylistPicker();
  const { openNowPlaying, openTrackInfo } = usePlayerUi();
  const { playSimilar } = useSimilarSongs();

  const goAlbum = useCallback(
    (id?: string) => {
      if (id) navigate({ kind: "album", id });
    },
    [navigate],
  );
  const goArtist = useCallback(
    (id?: string) => {
      if (id) navigate({ kind: "artist", id });
    },
    [navigate],
  );

  const loadAlbumSongs = useCallback(
    async (albumId: string) => {
      const full = await client!.getAlbum(albumId);
      return full.songs;
    },
    [client],
  );

  const playAlbum = useCallback(
    async (album: Album) => {
      try {
        play(await loadAlbumSongs(album.id));
      } catch {
        toast("Couldn't play album", "error");
      }
    },
    [play, loadAlbumSongs, toast],
  );

  const topNextAlbum = useCallback(
    async (album: Album, next: boolean) => {
      try {
        const songs = await loadAlbumSongs(album.id);
        if (next) {
          playNext(songs);
          toast("Playing next", "success");
        } else {
          addToQueue(songs);
          toast(`${songs.length} songs added to queue`, "success");
        }
      } catch {
        toast("Couldn't load album", "error");
      }
    },
    [playNext, addToQueue, loadAlbumSongs, toast],
  );

  const collectArtistSongs = useCallback(
    async (artist: Artist): Promise<Song[]> => {
      const full = await client!.getArtist(artist.id);
      const albums = full.albums ?? [];
      const tracks: Song[] = [];
      for (const album of albums.slice(0, 20)) {
        try {
          const a = await client!.getAlbum(album.id);
          tracks.push(...a.songs);
        } catch {
          // Skip albums that fail to load individually.
        }
      }
      return tracks;
    },
    [client],
  );

  const playArtist = useCallback(
    async (artist: Artist, shuffled = false) => {
      try {
        const tracks = await collectArtistSongs(artist);
        if (!tracks.length) {
          toast("No playable tracks found", "error");
          return;
        }
        play(shuffled ? [...tracks].sort(() => Math.random() - 0.5) : tracks);
      } catch {
        toast("Couldn't play artist", "error");
      }
    },
    [collectArtistSongs, play, toast],
  );

  const queueArtist = useCallback(
    async (artist: Artist) => {
      try {
        const tracks = await collectArtistSongs(artist);
        if (!tracks.length) {
          toast("No playable tracks found", "error");
          return;
        }
        addToQueue(tracks);
        toast(`${tracks.length} songs added to queue`, "success");
      } catch {
        toast("Couldn't load artist", "error");
      }
    },
    [collectArtistSongs, addToQueue, toast],
  );

  const songEntries = useCallback(
    (song: Song, favorites?: FavoriteToggle): MenuEntry[] => {
      const isFav = !!favorites?.starred;
      return [
        { label: "Play", icon: <MusicIcon size={15} />, onClick: () => play([song]) },
        {
          label: "Play next",
          icon: <QueueIcon size={15} />,
          onClick: () => {
            playNext([song]);
            toast("Playing next", "success");
          },
        },
        {
          label: "Add to queue",
          icon: <QueueIcon size={15} />,
          onClick: () => {
            addToQueue([song]);
            toast("Added to queue", "success");
          },
        },
        { separator: true },
        {
          label: "More like this",
          icon: <SparklesIcon size={15} />,
          onClick: () => void playSimilar(song),
        },
        { separator: true },
        {
          label: "Add to playlist",
          icon: <PlusIcon size={15} />,
          onClick: () => picker.open([song]),
        },
        {
          label: isFav ? "Remove from favorites" : "Add to favorites",
          icon: isFav ? <HeartIcon size={15} /> : <HeartOutlineIcon size={15} />,
          onClick: () => favorites?.onToggleFavorite?.(song),
        },
        { separator: true },
        {
          label: "Go to album",
          icon: <DiscIcon size={15} />,
          disabled: !song.albumId,
          onClick: () => goAlbum(song.albumId),
        },
        {
          label: "Go to artist",
          icon: <UsersIcon size={15} />,
          disabled: !song.artistId,
          onClick: () => goArtist(song.artistId),
        },
        {
          label: "View lyrics",
          icon: <LyricsIcon size={15} />,
          onClick: openNowPlaying,
        },
        {
          label: "Track info",
          icon: <InfoIcon size={15} />,
          onClick: () => openTrackInfo(song),
        },
        { separator: true },
        {
          label: "Download",
          icon: <DownloadIcon size={15} />,
          onClick: () => {
            const url = client?.downloadUrl(song.id);
            if (url) window.open(url, "_blank", "noopener");
          },
        },
      ];
    },
    [client, play, playNext, addToQueue, picker, openNowPlaying, openTrackInfo, goAlbum, goArtist, playSimilar, toast],
  );

  const albumEntries = useCallback(
    (album: Album, favorites?: FavoriteToggle): MenuEntry[] => {
      const isFav = !!favorites?.starred;
      return [
        { label: "Play album", icon: <MusicIcon size={15} />, onClick: () => void playAlbum(album) },
        {
          label: "Play next",
          icon: <QueueIcon size={15} />,
          onClick: () => void topNextAlbum(album, true),
        },
        {
          label: "Add to queue",
          icon: <QueueIcon size={15} />,
          onClick: () => void topNextAlbum(album, false),
        },
        { separator: true },
        {
          label: "Add to playlist",
          icon: <PlusIcon size={15} />,
          onClick: () => {
            void loadAlbumSongs(album.id).then((songs) =>
              picker.open(songs, { kind: "album", id: album.id }),
            );
          },
        },
        {
          label: isFav ? "Remove from favorites" : "Add to favorites",
          icon: isFav ? <HeartIcon size={15} /> : <HeartOutlineIcon size={15} />,
          onClick: () => favorites?.onToggleFavorite?.({
            id: album.id,
            title: album.name,
            album: album.name,
            artist: album.artist,
          } as Song),
        },
      ];
    },
    [playAlbum, topNextAlbum, loadAlbumSongs, picker],
  );

  const artistEntries = useCallback((artist: Artist): MenuEntry[] => [
    { label: "Play", icon: <MusicIcon size={15} />, onClick: () => void playArtist(artist) },
    {
      label: "Shuffle",
      icon: <ShuffleIcon size={15} />,
      onClick: () => void playArtist(artist, true),
    },
    {
      label: "Add to queue",
      icon: <QueueIcon size={15} />,
      onClick: () => void queueArtist(artist),
    },
  ], [playArtist, queueArtist]);

  return { songEntries, albumEntries, artistEntries };
}