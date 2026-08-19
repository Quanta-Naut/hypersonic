import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { PlaylistArt, getPlaylistCovers } from "@/components/PlaylistArt";
import type { Song } from "@/api/subsonic";

vi.mock("@/state/AppContext", () => ({
  useApp: () => ({
    client: {
      coverUrl: (id: string) => `https://img/${id}`,
    },
  }),
}));

describe("getPlaylistCovers", () => {
  it("returns empty array when song list is empty", () => {
    expect(getPlaylistCovers([])).toEqual([]);
  });

  it("selects 4 unique artists cover arts when available", () => {
    const songs: Song[] = [
      { id: "1", title: "T1", artist: "Artist A", album: "Album 1", coverArt: "cover-a1" },
      { id: "2", title: "T2", artist: "Artist A", album: "Album 2", coverArt: "cover-a2" },
      { id: "3", title: "T3", artist: "Artist B", album: "Album 3", coverArt: "cover-b1" },
      { id: "4", title: "T4", artist: "Artist C", album: "Album 4", coverArt: "cover-c1" },
      { id: "5", title: "T5", artist: "Artist D", album: "Album 5", coverArt: "cover-d1" },
      { id: "6", title: "T6", artist: "Artist E", album: "Album 6", coverArt: "cover-e1" },
    ];
    const covers = getPlaylistCovers(songs, 4);
    expect(covers).toEqual(["cover-a1", "cover-b1", "cover-c1", "cover-d1"]);
  });

  it("fills with unique album covers when fewer than 4 unique artists exist", () => {
    const songs: Song[] = [
      { id: "1", title: "T1", artist: "Artist A", album: "Album A1", coverArt: "cover-a1" },
      { id: "2", title: "T2", artist: "Artist A", album: "Album A2", coverArt: "cover-a2" },
      { id: "3", title: "T3", artist: "Artist A", album: "Album A3", coverArt: "cover-a3" },
      { id: "4", title: "T4", artist: "Artist B", album: "Album B1", coverArt: "cover-b1" },
      { id: "5", title: "T5", artist: "Artist B", album: "Album B2", coverArt: "cover-b2" },
    ];
    // Artist A (cover-a1), Artist B (cover-b1), then Album A2 (cover-a2), Album A3 (cover-a3)
    const covers = getPlaylistCovers(songs, 4);
    expect(covers).toHaveLength(4);
    expect(covers).toEqual(["cover-a1", "cover-b1", "cover-a2", "cover-a3"]);
  });

  it("handles duplicate cover art cleanly", () => {
    const songs: Song[] = [
      { id: "1", title: "T1", artist: "Artist A", album: "Album 1", coverArt: "cover-1" },
      { id: "2", title: "T2", artist: "Artist A", album: "Album 1", coverArt: "cover-1" },
      { id: "3", title: "T3", artist: "Artist A", album: "Album 1", coverArt: "cover-1" },
    ];
    const covers = getPlaylistCovers(songs, 4);
    expect(covers).toEqual(["cover-1"]);
  });
});

describe("PlaylistArt component", () => {
  it("renders sparkles fallback when songs have no covers", () => {
    render(<PlaylistArt songs={[]} size="md" />);
    expect(screen.getByRole("img", { name: "Playlist artwork" })).toBeInTheDocument();
  });

  it("renders 2x2 collage when 4 covers exist", () => {
    const songs: Song[] = [
      { id: "1", title: "T1", artist: "A", album: "Alb 1", coverArt: "c1" },
      { id: "2", title: "T2", artist: "B", album: "Alb 2", coverArt: "c2" },
      { id: "3", title: "T3", artist: "C", album: "Alb 3", coverArt: "c3" },
      { id: "4", title: "T4", artist: "D", album: "Alb 4", coverArt: "c4" },
    ];
    const { container } = render(<PlaylistArt songs={songs} size="xl" />);
    const wrapper = screen.getByRole("img", { name: "Playlist artwork" });
    expect(wrapper.className).toContain("grid-cols-2");
    expect(wrapper.className).toContain("lg:w-44");
    expect(container.querySelectorAll("img")).toHaveLength(4);
  });
});
