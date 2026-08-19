import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { AlbumCard } from "@/components/AlbumCard";
import type { Album } from "@/api/subsonic";

const play = vi.fn();
const toast = vi.fn();

vi.mock("@/state/AppContext", () => ({
  useApp: () => ({
    client: {
      star: vi.fn(),
      unstar: vi.fn(),
      coverUrl: (id: string) => `https://img/${id}`,
      downloadUrl: (id: string) => `https://dl/${id}`,
    },
    navigate: vi.fn(),
  }),
}));
vi.mock("@/state/PlayerContext", () => ({
  usePlayer: () => ({ play, playNext: vi.fn(), addToQueue: vi.fn() }),
}));
vi.mock("@/state/ToastContext", () => ({
  useToast: () => ({ toast }),
}));
vi.mock("@/state/PlaylistPickerContext", () => ({
  usePlaylistPicker: () => ({ open: vi.fn() }),
}));
vi.mock("@/state/PlayerUiContext", () => ({
  usePlayerUi: () => ({ openNowPlaying: vi.fn(), openTrackInfo: vi.fn() }),
}));
vi.mock("@/lib/settings", () => ({
  loadInterfacePrefs: () => ({ showYears: true }),
}));

const album: Album = {
  id: "a1",
  name: "Glass Hearts",
  artist: "Cobalt Static",
  artistId: "artist-1",
  year: 2024,
  coverArt: "g-1",
};

describe("AlbumCard", () => {
  it("renders name, artist and year", () => {
    render(<AlbumCard album={album} onOpen={vi.fn()} onPlay={vi.fn()} />);
    expect(screen.getByText("Glass Hearts")).toBeInTheDocument();
    expect(screen.getByText(/Cobalt Static/)).toHaveTextContent("Cobalt Static · 2024");
  });

  it("fires onOpen when the card is clicked", () => {
    const onOpen = vi.fn();
    render(<AlbumCard album={album} onOpen={onOpen} onPlay={vi.fn()} />);
    fireEvent.click(screen.getByText("Glass Hearts"));
    expect(onOpen).toHaveBeenCalled();
  });

  it("plays from the overlay play button without navigating", () => {
    const onOpen = vi.fn();
    const onPlay = vi.fn();
    render(<AlbumCard album={album} onOpen={onOpen} onPlay={onPlay} />);
    fireEvent.click(screen.getByRole("button", { name: "Play Glass Hearts" }));
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("toggles favorite through the heart and notifies", () => {
    render(<AlbumCard album={album} onOpen={vi.fn()} onPlay={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Add to favorites" }));
    expect(toast).toHaveBeenCalledWith("Added to favorites", "success");
    fireEvent.click(screen.getByRole("button", { name: "Remove from favorites" }));
    expect(toast).toHaveBeenCalledWith("Removed from favorites", "default");
  });

  it("shows a placeholder when artwork is missing", () => {
    render(
      <AlbumCard album={{ ...album, coverArt: undefined }} onOpen={vi.fn()} onPlay={vi.fn()} />,
    );
    expect(screen.getByRole("img", { name: "Glass Hearts" })).toBeInTheDocument();
  });
});