import { describe, expect, it, vi } from "vitest";
import {
  clearHistory,
  loadHistory,
  recentDistinct,
  recordPlay,
} from "@/lib/history";

const song = (id: string) => ({
  id,
  title: `Song ${id}`,
  album: "Album",
  artist: "Artist",
});

describe("history", () => {
  it("records plays newest-first", () => {
    const first = recordPlay(song("a"));
    expect(first[0].id).toBe("a");
    const second = recordPlay(song("b"));
    expect(second[0].id).toBe("b");
    expect(second[1].id).toBe("a");
    expect(loadHistory()).toHaveLength(2);
  });

  it("dedupes rapid re-plays of the same track", () => {
    recordPlay(song("a"));
    const again = recordPlay(song("a"));
    expect(again).toHaveLength(1);
    expect(again[0].id).toBe("a");
  });

  it("starts a new entry for the same track after 30s", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    recordPlay(song("a"));
    vi.spyOn(Date, "now").mockReturnValue(1_000_000 + 31_000);
    const again = recordPlay(song("a"));
    expect(again).toHaveLength(2);
    vi.restoreAllMocks();
  });

  it("caps the list at 500 entries", () => {
    for (let i = 0; i < 510; i++) recordPlay(song(`id-${i}`));
    expect(loadHistory()).toHaveLength(500);
  });

  it("recentDistinct returns unique tracks in play order", () => {
    recordPlay(song("a"));
    recordPlay(song("b"));
    recordPlay(song("a"));
    const distinct = recentDistinct(10);
    expect(distinct[0].id).toBe("a");
    expect(distinct[1].id).toBe("b");
    expect(distinct).toHaveLength(2);
  });

  it("clears everything", () => {
    recordPlay(song("a"));
    clearHistory();
    expect(loadHistory()).toEqual([]);
    expect(recentDistinct()).toEqual([]);
  });

  it("tolerates corrupt storage", () => {
    localStorage.setItem("hypersonic:history", "{not json");
    expect(loadHistory()).toEqual([]);
  });
});