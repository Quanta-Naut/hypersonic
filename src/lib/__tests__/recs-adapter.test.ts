import { describe, expect, it } from "vitest";
import {
  applySoundtrackPolicy,
  enrichHistory,
  historyToEvents,
  isSoundtrackSong,
  mergeMetadata,
  songsToMetadata,
  SOUNDTRACK_REC_COUNT,
  soundtrackSessionActive,
} from "../recs/adapter";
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

  it("historyToEvents excludes tracks listened to at most half, maps fast skips", () => {
    const listened = [
      { ...history[0], listenFraction: 0.9 },
      { ...history[1], listenFraction: 0.5 },
      { ...history[2], listenFraction: 0.1 },
    ];
    const events = historyToEvents(listened);
    expect(events.map((e) => `${e.itemId}:${e.eventType}`)).toEqual(["a1:play", "a3:skip"]);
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

  it("isSoundtrackSong catches score releases without false positives", () => {
    expect(isSoundtrackSong({ genre: "Soundtrack", album: "Interstellar" })).toBe(true);
    expect(isSoundtrackSong({ genre: "", album: "Interstellar (Original Motion Picture Soundtrack)" })).toBe(true);
    expect(isSoundtrackSong({ genre: "", album: "Hans Zimmer OST Collection" })).toBe(true);
    expect(isSoundtrackSong({ genre: "", album: "Original Game Score", albumArtist: "" })).toBe(true);
    // Regular music must not be caught:
    expect(isSoundtrackSong({ genre: "dream pop", album: "Ocean Blvd" })).toBe(false);
    expect(isSoundtrackSong({ genre: "rock", album: "Storytelling" })).toBe(false);
    expect(isSoundtrackSong({ genre: "pop", album: "Songs About Jane" })).toBe(false);
  });

  it("songsToMetadata includes every song (exposure is decided by the policy, not here)", () => {
    const mixed: Song[] = [
      ...songs,
      { id: "st1", title: "Mountains", album: "Interstellar (Original Motion Picture Soundtrack)", artist: "Hans Zimmer", genre: "Soundtrack" },
    ];
    const m = songsToMetadata(mixed);
    expect(m.map((x) => x.itemId)).toContain("st1");
  });

  it("soundtrackSessionActive is true only when the latest real play is a soundtrack", () => {
    // Regular music last → no session.
    expect(soundtrackSessionActive(history)).toBe(false);
    // Soundtrack last → session on.
    const afterSt = [
      { id: "st1", title: "Mountains", album: "Interstellar OST", artist: "Hans Zimmer", albumId: "s1", playedAt: 1200 },
      { ...history[0] },
    ];
    expect(soundtrackSessionActive(afterSt)).toBe(true);
    // A skipped soundtrack (<0.5 listened) doesn't trigger the session.
    const skippedSt = [
      { id: "st2", title: "Cornfield Chase", album: "Interstellar OST", artist: "Hans Zimmer", albumId: "s1", playedAt: 1300, listenFraction: 0.1 },
      { ...history[0] },
    ];
    expect(soundtrackSessionActive(skippedSt)).toBe(false);
    expect(soundtrackSessionActive([])).toBe(false);
  });

  it("applySoundtrackPolicy removes soundtracks completely outside a session", () => {
    const ranked = [
      { id: "1", album: "Regular", genre: "pop" },
      { id: "2", album: "Interstellar OST", genre: "Soundtrack" },
      { id: "3", album: "Regular 2", genre: "rock" },
    ];
    const out = applySoundtrackPolicy(ranked, history);
    expect(out.map((s) => s.id)).toEqual(["1", "3"]);
  });

  it("applySoundtrackPolicy promotes up to 10 soundtracks to the front during a session", () => {
    const st = (i: number) => ({ id: `st${i}`, album: "Interstellar OST", genre: "Soundtrack" });
    const reg = (i: number) => ({ id: `r${i}`, album: "Regular", genre: "pop" });
    const ranked = [reg(0), st(0), st(1), reg(1), st(2), reg(2)];
    const session = [
      { id: "st9", title: "Mountains", album: "Interstellar OST", artist: "Z", playedAt: 100 },
    ];
    const out = applySoundtrackPolicy(ranked, session);
    expect(out.map((s) => s.id)).toEqual(["st0", "st1", "st2", "r0", "r1", "r2"]);
    // More than 10 available → exactly the first 10 in rank order.
    const many = [...Array.from({ length: 15 }, (_, i) => st(i)), ...Array.from({ length: 15 }, (_, i) => reg(i))];
    expect(applySoundtrackPolicy(many, session).map((s) => s.id)).toEqual([
      ...Array.from({ length: SOUNDTRACK_REC_COUNT }, (_, i) => `st${i}`),
      ...Array.from({ length: 15 }, (_, i) => `r${i}`),
    ]);
  });

  it("enrichHistory keeps soundtrack history entries as candidates (policy decides exposure)", () => {
    const list: HistoryEntry[] = [
      { id: "st1", title: "Mountains", album: "Interstellar (Original Motion Picture Soundtrack)", artist: "Hans Zimmer", albumId: "alb9", playedAt: 1200 },
      { id: "n1", title: "T1", album: "Album One", artist: "A", albumId: "a1", playedAt: 1100 },
    ];
    const { events, metadata } = enrichHistory(list, songs);
    expect(metadata.map((m) => m.itemId)).toContain("st1");
    expect(events.map((e) => e.itemId)).toContain("st1");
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