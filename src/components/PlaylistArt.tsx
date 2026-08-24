import { useMemo } from "react";
import type { Song } from "@/api/subsonic";
import { Artwork } from "@/components/Artwork";
import { GenerativeArt } from "@/components/GenerativeArt";
import { SparklesIcon } from "@/components/icons";
import type { ArtStyle } from "@/lib/artwork/generative";

export interface PlaylistArtProps {
  songs: Song[];
  /** "card" fills its container width (1:1) for grid tiles. */
  size?: "md" | "lg" | "xl" | "card";
  className?: string;
  /** When set (and the mix has songs), renders generated artwork instead of the collage. */
  generative?: { seed: string; style: ArtStyle };
}

/**
 * Select up to 4 unique covers for a playlist collage:
 * 1. Prioritize up to 4 distinct artists.
 * 2. If fewer than 4 artists, fill remaining slots with distinct albums.
 * 3. If still needed, fill with remaining distinct coverArt.
 */
export function getPlaylistCovers(songs: Song[], max = 4): string[] {
  if (!songs || songs.length === 0) return [];

  const covers: string[] = [];
  const seenCovers = new Set<string>();
  const seenArtists = new Set<string>();
  const seenAlbums = new Set<string>();

  // Pass 1: One cover per unique artist
  for (const s of songs) {
    if (!s.coverArt) continue;
    const artistKey = (s.artist || s.artistId || "").trim().toLowerCase();
    if (artistKey && !seenArtists.has(artistKey) && !seenCovers.has(s.coverArt)) {
      seenArtists.add(artistKey);
      seenCovers.add(s.coverArt);
      if (s.album || s.albumId) {
        seenAlbums.add((s.album || s.albumId || "").trim().toLowerCase());
      }
      covers.push(s.coverArt);
      if (covers.length >= max) return covers;
    }
  }

  // Pass 2: Unique albums if we haven't reached max
  if (covers.length < max) {
    for (const s of songs) {
      if (!s.coverArt || seenCovers.has(s.coverArt)) continue;
      const albumKey = (s.album || s.albumId || "").trim().toLowerCase();
      if (albumKey && !seenAlbums.has(albumKey)) {
        seenAlbums.add(albumKey);
        seenCovers.add(s.coverArt);
        covers.push(s.coverArt);
        if (covers.length >= max) return covers;
      }
    }
  }

  // Pass 3: Any remaining unique coverArt
  if (covers.length < max) {
    for (const s of songs) {
      if (!s.coverArt || seenCovers.has(s.coverArt)) continue;
      seenCovers.add(s.coverArt);
      covers.push(s.coverArt);
      if (covers.length >= max) return covers;
    }
  }

  return covers;
}

/**
 * Playlist artwork: a 2x2 collage of up to 4 unique artists / album covers,
 * falling back to a tasteful accent tile when there isn't enough artwork to fill it.
 */
export function PlaylistArt({ songs, size = "md", className = "", generative }: PlaylistArtProps) {
  const covers = useMemo(() => getPlaylistCovers(songs, 4), [songs]);

  const box =
    size === "card"
      ? "aspect-square w-full"
      : size === "xl"
        ? "h-28 w-28 sm:h-36 sm:w-36 lg:h-44 lg:w-44"
        : size === "lg"
          ? "h-28 w-28 sm:h-36 sm:w-36"
          : "h-16 w-16 sm:h-20 sm:w-20";

  const iconSize = size === "xl" ? 48 : size === "lg" || size === "card" ? 40 : 26;

  if (generative && songs.length > 0) {
    return (
      <div
        className={`overflow-hidden rounded-lg border border-edge ${box} ${className}`}
        role="img"
        aria-label="Playlist artwork"
      >
        <GenerativeArt seed={generative.seed} style={generative.style} className="h-full w-full" />
      </div>
    );
  }

  if (covers.length === 0) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg border border-edge bg-gradient-to-br from-accent/20 via-card to-hover text-accent ${box} ${className}`}
        role="img"
        aria-label="Playlist artwork"
      >
        <SparklesIcon size={iconSize} />
      </div>
    );
  }

  const layout =
    covers.length === 1
      ? "grid-cols-1 grid-rows-1"
      : covers.length === 2
        ? "grid-cols-2 grid-rows-1"
        : "grid-cols-2 grid-rows-2";

  return (
    <div
      className={`grid gap-px overflow-hidden rounded-lg border border-edge bg-hover ${layout} ${box} ${className}`}
      role="img"
      aria-label="Playlist artwork"
    >
      {covers.map((c, i) => (
        <Artwork
          key={`${c}-${i}`}
          art={c}
          alt=""
          size={size === "xl" || size === "card" ? 240 : 160}
          className="h-full w-full object-cover"
        />
      ))}
      {covers.length === 3 && (
        <div className="flex items-center justify-center bg-hover">
          <SparklesIcon size={iconSize - 16} className="opacity-60" />
        </div>
      )}
    </div>
  );
}