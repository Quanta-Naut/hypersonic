import { describe, expect, it } from "vitest";
import { enrichHistory, historyToEvents, mergeMetadata, songsToMetadata } from "../recs/adapter";
import type { Song } from "@/api/subsonic";
import type { HistoryEntry } from "@/lib/history";

const history: HistoryEntry[] = [
  { id: "a1", title: "The Grants", album: "Ocean Blvd", artist: "Lana Del Rey", albumId: "alb1", playedAt: 1000 },
  { id: "a2", title: "Melodrama", album: "Melodrama", artist: "Lorde", albumId: "alb2", playedAt: 900 },
  { id: "a3", title: "Green Light", album: "Melodrama", artist: "Lorde", albumId: "alb2", playedAt: 800 },
];

const songs: Song[] = [
  { id: "a1", title: "The Grants", album: "Ocean Blvd", artist: "Lana Del Rey", genre: "dream pop", year: 2023 },
  { id: "a2", title: "Melodrama", album: "Melodrama", artist: "Lorde", genre: "pop", year: 2017 },
];

describe("recs adapter", () => {
  it("historyToEvents maps playedAt to timestamps", () => {
    const events = historyToEvents(history);
    expect(events).toHaveLength(3);
    expect(events[0]).toEqual({ itemId: "a1", eventType: "play", timestamp: 1000 });
  });

  it("historyToEvents excludes tracks listened to at most half", () => {
    const listened = [
      { ...history[0], listenFraction: 0.9 },
      { ...history[1], listenFraction: 0.5 },
      { ...history[2], listenFraction: 0.1 },
    ];
    const events = historyToEvents(listened);
    expect(events.map((e) => e.itemId)).toEqual(["a1"]);
  });

  it("historyToEvents includes entries without a recorded fraction", () => {
    const mixed = [{ ...history[0] }, { ...history[1], listenFraction: 0.4 }];
    const events = historyToEvents(mixed);
    expect(events.map((e) => e.itemId)).toEqual(["a1"]);
  });

  it("songsToMetadata includes genre/year/tags", () => {
    const m = songsToMetadata(songs);
    expect(m).toHaveLength(2);
    expect(m[0]).toMatchObject({
      itemId: "a1",
      artist: "Lana Del Rey",
      genre: "dream pop",
      releaseYear: 2023,
    });
    expect(m[0].tags).toContain("dream pop");
  });

  it("enrichHistory includes the whole song pool as candidates", () => {
    const { events, metadata } = enrichHistory(history, songs);
    expect(events).toHaveLength(3);
    expect(metadata).toHaveLength(3); // pool songs (a1, a2) + history-only a3
    const a1 = metadata.find((m) => m.itemId === "a1")!;
    expect(a1.genre).toBe("dream pop");
    expect(a1.releaseYear).toBe(2023);
  });

  it("enrichHistory adds history-only tracks as fallback candidates", () => {
    const { metadata } = enrichHistory(history, [songs[0]]); // only a1 in pool
    expect(metadata.map((m) => m.itemId).sort()).toEqual(["a1", "a2", "a3"].sort());
    const a3 = metadata.find((m) => m.itemId === "a3")!;
    expect(a3.artist).toBe("Lorde");
    expect(a3.genre).toBe("");
  });

  it("mergeMetadata dedupes by itemId", () => {
    const merged = mergeMetadata(
      [{ itemId: "x", title: "X", artist: "A", genre: "", album: "", tags: "", releaseYear: 0 }],
      [{ itemId: "x", title: "X2", artist: "B", genre: "", album: "", tags: "", releaseYear: 0 }],
    );
    expect(merged).toHaveLength(1);
    expect(merged[0].artist).toBe("B");
  });
});