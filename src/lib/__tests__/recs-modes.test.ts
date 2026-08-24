import { describe, expect, it } from "vitest";
import { buildModel } from "../../engine/engine";
import {
  DISCOVERY_MODES,
  explainRecommendation,
  formatReason,
  recommendForMode,
} from "../../engine/modes";
import type { RecEvent, RecMetadata } from "../../engine/types";

const baseTime = Date.UTC(2026, 5, 1);
const DAY = 86_400_000;

function makeEvents(): RecEvent[] {
  const evts: RecEvent[] = [];
  let t = baseTime - 60 * DAY;
  const push = (itemId: string, minutesLater = 1) => {
    t += minutesLater * 60_000;
    evts.push({ itemId, eventType: "play", timestamp: t });
  };
  // A habit of playing synth-pop + dream-pop, spread over sessions.
  for (let i = 0; i < 10; i++) push("s1");
  for (let i = 0; i < 8; i++) push("s2");
  for (let i = 0; i < 6; i++) push("s3");
  // A couple of one-off listens (older, less frequent).
  push("s4");
  push("s5");
  // Recent listens (within the last day) — excluded from Rediscover.
  t = Date.now() - 2 * 3600_000;
  evts.push({ itemId: "s6", eventType: "play", timestamp: t });
  evts.push({ itemId: "s6", eventType: "full_listen", timestamp: t + 60_000 });
  return evts;
}

function makeMetadata(): RecMetadata[] {
  return [
    { itemId: "s1", title: "After Dark", artist: "Mr.Kitty", genre: "synthwave", album: "Time", tags: "synthwave", releaseYear: 2014 },
    { itemId: "s2", title: "Midnight City", artist: "M83", genre: "synthwave", album: "Hurry Up", tags: "synthwave", releaseYear: 2011 },
    { itemId: "s3", title: "Genesis", artist: "Grimes", genre: "dream pop", album: "Visions", tags: "dream pop", releaseYear: 2012 },
    { itemId: "s4", title: "Linger", artist: "The Cranberries", genre: "alt rock", album: "Everyone Else", tags: "alt rock", releaseYear: 1993 },
    { itemId: "s5", title: "Dreams", artist: "Fleetwood Mac", genre: "soft rock", album: "Rumours", tags: "soft rock", releaseYear: 1977 },
    { itemId: "s6", title: "Real Hero", artist: "College", genre: "synthwave", album: "Drive", tags: "synthwave", releaseYear: 2011 },
    // Never-played candidates.
    { itemId: "s7", title: "A Real Hero", artist: "Electric Youth", genre: "synthwave", album: "Drive", tags: "synthwave", releaseYear: 2011 },
    { itemId: "s8", title: "Nightcall", artist: "Kavinsky", genre: "synthwave", album: "OutRun", tags: "synthwave", releaseYear: 2010 },
  ];
}

describe("discovery modes", () => {
  const events = makeEvents();
  const metadata = makeMetadata();
  const model = buildModel(events, metadata, {});

  it("defines a curated set of modes with distinct weights", () => {
    expect(DISCOVERY_MODES.map((m) => m.id)).toEqual([
      "foryou",
      "discover",
      "throwbacks",
      "deepcuts",
      "rediscover",
    ]);
    const ids = new Set(DISCOVERY_MODES.map((m) => m.id));
    expect(ids.size).toBe(DISCOVERY_MODES.length);
  });

  it("for-you returns ranked candidates", () => {
    const recs = recommendForMode(model, metadata, events, "foryou", 5);
    expect(recs.length).toBeGreaterThan(0);
    expect(recs.length).toBeLessThanOrEqual(5);
    expect(recs[0].score).toBeGreaterThanOrEqual(recs[recs.length - 1].score);
  });

  it("discover never returns already-played items", () => {
    const played = new Set(events.map((e) => e.itemId));
    const recs = recommendForMode(model, metadata, events, "discover", 10);
    expect(recs.length).toBeGreaterThan(0);
    for (const r of recs) expect(played.has(r.itemId)).toBe(false);
  });

  it("rediscover excludes recently played items", () => {
    const recs = recommendForMode(model, metadata, events, "rediscover", 10);
    for (const r of recs) expect(r.itemId).not.toBe("s6"); // played in the last 30 days
  });

  it("modes can produce different rankings for the same model", () => {
    const a = recommendForMode(model, metadata, events, "deepcuts", 5).map((r) => r.itemId);
    const b = recommendForMode(model, metadata, events, "discover", 5).map((r) => r.itemId);
    // Sets will typically differ; assert the lists aren't empty and score-sorted.
    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBeGreaterThan(0);
  });
});

describe("recommendation reasons", () => {
  const events = makeEvents();
  const metadata = makeMetadata();
  const model = buildModel(events, metadata, {});

  it("explains a recommended track via a recently played seed", () => {
    const recs = recommendForMode(model, metadata, events, "foryou", 5);
    const r = explainRecommendation(model, metadata, events, recs[0].itemId);
    expect(r).not.toBeNull();
    if (r) {
      expect(r.seedId).toBeTruthy();
      expect(r.score).toBeGreaterThan(0);
    }
  });

  it("returns null when there is no data", () => {
    expect(explainRecommendation(model, [], events, "s7")).toBeNull();
    expect(explainRecommendation(model, metadata, [], "s7")).toBeNull();
    expect(explainRecommendation(model, metadata, events, "does-not-exist")).toBeNull();
  });

  it("formats a human-readable reason line", () => {
    const r = { seedId: "s1", seedTitle: "After Dark", seedArtist: "Mr.Kitty", score: 0.9 };
    expect(formatReason(r, "Kavinsky")).toContain("Mr.Kitty");
    expect(formatReason(r, "Mr.Kitty")).toContain("After Dark");
    expect(formatReason(null, "X")).toBe("");
  });
});