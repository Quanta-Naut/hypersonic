/**
 * Tests for the YT-Music-style live signals and robustness fixes:
 * skip damping, time-of-day context affinity, artist diversification,
 * and spread-safety in score normalization.
 */

import { describe, expect, it } from "vitest";
import {
  buildModel,
  contextAffinityScores,
  diversifyRanked,
  popularityScores,
  recommend,
  recencyScores,
  SKIP_DAMPING,
  skipPenaltyScores,
} from "../../engine/engine";
import type { RecEvent, RecMetadata } from "../../engine/types";

function meta(partial: Partial<RecMetadata> & { itemId: string }): RecMetadata {
  return {
    title: partial.itemId,
    artist: "Unknown Artist",
    genre: "",
    album: "",
    tags: "",
    releaseYear: new Date().getFullYear(),
    ...partial,
  };
}

describe("skip damping", () => {
  const metadata = [
    meta({ itemId: "p1", artist: "Fleetwood Mac", genre: "soft rock", album: "Rumours" }),
    meta({ itemId: "k1", artist: "Fleetwood Mac", genre: "soft rock", album: "Rumours" }),
    meta({ itemId: "c1", artist: "The Cranberries", genre: "soft rock", album: "Everyone Else" }),
    meta({ itemId: "c2", artist: "Slayer", genre: "thrash metal", album: "Reign in Blood" }),
  ];
  const model = buildModel(
    [
      { itemId: "p1", eventType: "play", timestamp: 1000 },
      { itemId: "k1", eventType: "play", timestamp: 2000 },
      { itemId: "k1", eventType: "skip", timestamp: 2500 },
    ],
    metadata,
    {},
  );

  it("penalizes candidates similar to recently skipped tracks", () => {
    const penalties = skipPenaltyScores(
      model,
      [{ itemId: "k1", eventType: "skip", timestamp: 2500 }],
      ["c1", "c2"],
    );
    expect(penalties.get("c1") ?? 0).toBeGreaterThan(penalties.get("c2") ?? 0);
  });

  it("returns no signal without skips", () => {
    const penalties = skipPenaltyScores(model, [{ itemId: "p1", eventType: "play", timestamp: 1000 }], ["c1"]);
    expect(penalties.size).toBe(0);
  });

  it("lowers a skip-neighbor's score inside recommend()", () => {
    const calmEvents: RecEvent[] = [
      { itemId: "p1", eventType: "play", timestamp: 1000 },
      { itemId: "k1", eventType: "play", timestamp: 2000 },
    ];
    const skipEvents: RecEvent[] = [...calmEvents, { itemId: "k1", eventType: "skip", timestamp: 2500 }];

    const withoutSkip = recommend(model, metadata, calmEvents, { n: 10 });
    const withSkip = recommend(model, metadata, skipEvents, { n: 10 });
    const c1Before = withoutSkip.find((r) => r.itemId === "c1")!.score;
    const c1After = withSkip.find((r) => r.itemId === "c1")!.score;
    // The skip of k1 (same artist/genre as c1) must damp c1…
    expect(c1After).toBeLessThan(c1Before);
    // …by at most SKIP_DAMPING of its pre-damp value.
    expect(c1After).toBeGreaterThanOrEqual(c1Before * (1 - SKIP_DAMPING) - 1e-6);
    const bd = withSkip.find((r) => r.itemId === "c1")!.breakdown;
    expect(bd.session).toBeGreaterThan(0);
  });
});

describe("time-of-day context affinity", () => {
  const metadataMap = new Map([
    ["j1", meta({ itemId: "j1", artist: "Bill Evans", genre: "jazz", album: "Sunday" })],
    ["m1", meta({ itemId: "m1", artist: "Rezz", genre: "techno", album: "Mass Manipulation" })],
    ["cj", meta({ itemId: "cj", artist: "Keith Jarrett", genre: "jazz", album: "Koln" })],
    ["cm", meta({ itemId: "cm", artist: "Amelie Lens", genre: "techno", album: "EP" })],
  ]);

  function morningJazzEvents(atHourTs: number): RecEvent[] {
    return [
      { itemId: "j1", eventType: "play", timestamp: atHourTs - 86_400_000 },
      { itemId: "j1", eventType: "play", timestamp: atHourTs - 2 * 86_400_000 },
      { itemId: "j1", eventType: "favorite", timestamp: atHourTs - 3 * 86_400_000 },
      // Techno happens in a different bucket entirely.
      { itemId: "m1", eventType: "play", timestamp: atHourTs + 6 * 3_600_000 },
    ];
  }

  it("boosts candidates matching the current bucket's learned profile", () => {
    const at = new Date();
    at.setHours(8, 30, 0, 0); // bucket 2
    const scores = contextAffinityScores(morningJazzEvents(at.getTime()), metadataMap, ["cj", "cm"], at.getTime());
    expect(scores.get("cj")!).toBeGreaterThan(scores.get("cm") ?? 0);
    expect(scores.get("cj")!).toBeGreaterThan(0);
  });

  it("gives no signal for buckets with too little history", () => {
    const lateNight = new Date();
    lateNight.setHours(23, 30, 0, 0); // bucket 5 — no plays recorded there
    const at = new Date();
    at.setHours(8, 30, 0, 0);
    const scores = contextAffinityScores(
      morningJazzEvents(at.getTime()),
      metadataMap,
      ["cj", "cm"],
      lateNight.getTime(),
    );
    expect(scores.size).toBe(0);
  });
});

describe("artist diversification", () => {
  it("breaks up same-artist clusters while keeping near-rank order", () => {
    const ranked = [
      { itemId: "a1", artist: "Aurora" },
      { itemId: "a2", artist: "Aurora" },
      { itemId: "a3", artist: "Aurora" },
      { itemId: "b1", artist: "BORNS" },
    ];
    const out = diversifyRanked(ranked);
    expect(out.map((x) => x.itemId)).toEqual(["a1", "a2", "b1", "a3"]);
    for (let i = 2; i < out.length; i++) {
      const threeInARow =
        out[i].artist === out[i - 1].artist && out[i].artist === out[i - 2].artist;
      expect(threeInARow).toBe(false);
    }
  });

  it("enforces the artist share cap in the top window", () => {
    // Disable the run breaker so the share cap is the active mechanism.
    const ranked = [
      ...Array.from({ length: 12 }, (_, i) => ({ itemId: `a${i}`, artist: "Aurora" })),
      ...Array.from({ length: 14 }, (_, i) => ({ itemId: `b${i}`, artist: "BORNS" })),
    ];
    const out = diversifyRanked(ranked, { maxConsecutive: 99 });
    const auroraInTop = out.slice(0, 20).filter((x) => x.artist === "Aurora").length;
    expect(auroraInTop).toBeLessThanOrEqual(8); // 40% of 20
    expect(out).toHaveLength(26);
  });

  it("leaves tiny and artist-less lists alone", () => {
    expect(diversifyRanked([{ itemId: "x" }])).toHaveLength(1);
    const noArtist = [{ itemId: "x1" }, { itemId: "x2" }, { itemId: "x3" }];
    expect(diversifyRanked(noArtist).map((x) => x.itemId)).toEqual(["x1", "x2", "x3"]);
  });
});

describe("robustness", () => {
  it("popularityScores survives huge input without spreading (stack safety)", () => {
    const events: RecEvent[] = Array.from({ length: 150_000 }, (_, i) => ({
      itemId: `s${i % 7}`,
      eventType: "play",
      timestamp: i,
    }));
    const pop = popularityScores(events);
    expect(pop.size).toBe(7);
  });

  it("recency decays against the real current year, not a hardcoded one", () => {
    const thisYear = new Date().getFullYear();
    const scores = recencyScores([
      meta({ itemId: "new", releaseYear: thisYear }),
      meta({ itemId: "old", releaseYear: thisYear - 8 }),
    ]);
    expect(scores.get("new")).toBeCloseTo(1, 5);
    expect(scores.get("old")).toBeCloseTo(0.5, 5);
  });
});
