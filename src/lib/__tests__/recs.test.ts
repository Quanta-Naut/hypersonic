import { describe, expect, it } from "vitest";
import {
  buildInteractionData,
  buildModel,
  contentFeatures,
  fitAls,
  popularityScores,
  recommend,
  recencyScores,
  sessionize,
  similarItems,
  solveItemShard,
  solveLinear,
  solveUserShard,
} from "../../engine/engine";
import { RecsClient } from "../../engine/client";
import type { RecEvent, RecMetadata } from "../../engine/types";

const baseTime = Date.UTC(2026, 5, 1);

function makeEvents(): RecEvent[] {
  const evts: RecEvent[] = [];
  let t = baseTime;
  const push = (itemId: string, eventType: RecEvent["eventType"], minutesLater = 1) => {
    t += minutesLater * 60_000;
    evts.push({ itemId, eventType, timestamp: t });
  };
  // Session 1
  push("s1", "play");
  push("s1", "full_listen");
  push("s2", "play");
  push("s3", "play");
  push("s3", "full_listen");
  push("s4", "favorite");
  // gap > 30 min -> new session
  t += 40 * 60_000;
  // Session 2
  push("s1", "repeat_play");
  push("s2", "play");
  push("s5", "play");
  push("s5", "full_listen");
  t += 31 * 60_000;
  // Session 3
  push("s3", "play");
  push("s2", "playlist_add");
  push("s6", "play");
  push("s6", "skip");
  return evts;
}

function makeMetadata(): RecMetadata[] {
  return [
    { itemId: "s1", title: "The Grants", artist: "Lana Del Rey", genre: "dream pop", album: "Ocean Blvd", tags: "dream pop", releaseYear: 2023 },
    { itemId: "s2", title: "Melodrama", artist: "Lorde", genre: "pop", album: "Melodrama", tags: "pop", releaseYear: 2017 },
    { itemId: "s3", title: "Green Light", artist: "Lorde", genre: "pop", album: "Melodrama", tags: "pop", releaseYear: 2017 },
    { itemId: "s4", title: "Happier Than Ever", artist: "Billie Eilish", genre: "pop", album: "HTE", tags: "pop", releaseYear: 2021 },
    { itemId: "s5", title: "Linger", artist: "The Cranberries", genre: "alt rock", album: "Everyone Else", tags: "alt rock", releaseYear: 1993 },
    { itemId: "s6", title: "Dreams", artist: "Fleetwood Mac", genre: "soft rock", album: "Rumours", tags: "soft rock", releaseYear: 1977 },
    { itemId: "s7", title: "California Dreamin", artist: "The Mamas", genre: "folk", album: "If You Can Believe", tags: "folk", releaseYear: 1966 },
    { itemId: "s8", title: "Cherry Wine", artist: "Hozier", genre: "folk", album: "Hozier", tags: "folk", releaseYear: 2014 },
  ];
}

describe("recs engine core", () => {
  it("solves linear systems", () => {
    const x = solveLinear([[2, 1], [1, 3]], [5, 6]);
    expect(x[0]).toBeCloseTo(1.8, 5);
    expect(x[1]).toBeCloseTo(1.4, 5);
  });

  it("sessionizes by gap", () => {
    const sessions = sessionize(makeEvents(), 30 * 60_000);
    expect(Math.max(...sessions) + 1).toBe(3);
  });

  it("builds interaction data in both orientations", () => {
    const events = makeEvents();
    const sessions = sessionize(events, 30 * 60_000);
    const data = buildInteractionData(events, sessions);
    expect(data.nUsers).toBe(3);
    expect(data.nItems).toBe(6);
    // s2 appears in sessions 0, 1 and 2 (play, play, playlist_add)
    const s2Idx = data.itemIndex.get("s2")!;
    expect(data.itemData[s2Idx].length).toBe(3);
  });

  it("fitAls returns normalized factors for every item", () => {
    const events = makeEvents();
    const sessions = sessionize(events, 30 * 60_000);
    const res = fitAls(events, sessions, { factors: 8, iterations: 5 });
    expect(res.factors.size).toBe(6);
    for (const v of res.factors.values()) {
      const norm = Math.sqrt(v.reduce((a, b) => a + b * b, 0));
      expect(norm).toBeCloseTo(1, 5);
    }
  });

  it("solveUserShard and solveItemShard produce factor-sized rows", () => {
    const events = makeEvents();
    const sessions = sessionize(events, 30 * 60_000);
    const { userData, itemData, nUsers, nItems } = buildInteractionData(events, sessions);
    const factors = 4;
    const reg = 0.1;
    const X = Array.from({ length: nUsers }, () => Array.from({ length: factors }, () => Math.random()));
    const Y = Array.from({ length: nItems }, () => Array.from({ length: factors }, () => Math.random()));
    const YtY = Array.from({ length: factors }, (_, i) => Array.from({ length: factors }, (_, j) => Y.reduce((a, y) => a + y[i] * y[j], 0)));
    const allUsers = Array.from({ length: nUsers }, (_, i) => i);
    const allItems = Array.from({ length: nItems }, (_, i) => i);
    const userUpdates = solveUserShard(userData, Y, YtY, allUsers, factors, reg);
    const XtX = Array.from({ length: factors }, (_, i) => Array.from({ length: factors }, (_, j) => X.reduce((a, x) => a + x[i] * x[j], 0)));
    const itemUpdates = solveItemShard(itemData, X, XtX, allItems, factors, reg);
    for (const [, v] of userUpdates) expect(v.length).toBe(factors);
    for (const [, v] of itemUpdates) expect(v.length).toBe(factors);
    expect(userUpdates.size + itemUpdates.size).toBeGreaterThan(0);
  });

  it("buildModel produces a complete model", () => {
    const model = buildModel(makeEvents(), makeMetadata(), {});
    expect(model.factors).toBe(32);
    expect(Object.keys(model.itemFactors).length).toBe(6); // played items only
    expect(Object.keys(model.cfNeighbors).length).toBe(6); // played items only
    expect(Object.keys(model.contentFeatures).length).toBe(8); // all metadata
    expect(model.totalEvents).toBe(makeEvents().length);
  });

  it("recommend returns scored candidates", () => {
    const events = makeEvents();
    const metadata = makeMetadata();
    const model = buildModel(events, metadata, {});
    const recs = recommend(model, metadata, events, { n: 5, excludeAllTimeSeen: true });
    expect(recs.length).toBeGreaterThan(0);
    expect(recs.length).toBeLessThanOrEqual(5);
    expect(recs[0].score).toBeGreaterThanOrEqual(recs[recs.length - 1].score);
    expect(recs[0].breakdown).toHaveProperty("als");
    expect(recs[0].breakdown).toHaveProperty("content");
  });

  it("similarItems returns related tracks", () => {
    const events = makeEvents();
    const metadata = makeMetadata();
    const model = buildModel(events, metadata, {});
    const sim = similarItems(model, metadata, "s1", 3);
    expect(sim.length).toBeLessThanOrEqual(3);
    expect(sim.every((s) => s.itemId !== "s1")).toBe(true);
  });

  it("content features are normalized and distinct", () => {
    const metadata = makeMetadata();
    const cf = contentFeatures(metadata, 64);
    for (const [, v] of cf.features) {
      expect(v.length).toBe(64);
      const norm = Math.sqrt(v.reduce((a, b) => a + b * b, 0));
      expect(norm).toBeCloseTo(1, 5);
    }
  });

  it("popularity + recency are deterministic", () => {
    const events = makeEvents();
    const pop = popularityScores(events);
    const rec = recencyScores(makeMetadata());
    expect(pop.size).toBe(6); // played items only
    expect(rec.size).toBe(8); // all metadata
    expect(rec.get("s5")!).toBeLessThan(rec.get("s1")!); // 1993 vs 2023
  });
});

describe("RecsClient (single-threaded path)", () => {
  it("falls back to single-threaded when workers disabled", async () => {
    const client = new RecsClient({ useWorkers: false });
    const events = makeEvents();
    const metadata = makeMetadata();
    const model = await client.fit(events, metadata, {});
    expect(model.totalEvents).toBe(events.length);
    const recs = client.recommend(model, events, metadata, { n: 3 });
    expect(recs.length).toBeLessThanOrEqual(3);
    client.dispose();
  });

  it("small datasets take the single-threaded path", async () => {
    const client = new RecsClient({ useWorkers: true, concurrency: 2 });
    const events = makeEvents().slice(0, 4);
    const model = await client.fit(events, makeMetadata(), {});
    expect(model.totalEvents).toBe(4);
    client.dispose();
  });

  it("client model matches engine buildModel output", async () => {
    const client = new RecsClient({ useWorkers: false });
    const events = makeEvents();
    const metadata = makeMetadata();
    const clientModel = await client.fit(events, metadata, {});
    const engineModel = buildModel(events, metadata, {});
    expect(Object.keys(clientModel.itemFactors)).toEqual(Object.keys(engineModel.itemFactors));
    expect(clientModel.totalEvents).toBe(engineModel.totalEvents);
    client.dispose();
  });
});