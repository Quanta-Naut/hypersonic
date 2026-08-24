/**
 * Pure TypeScript port of the PixelPlayer hybrid recommender.
 *
 * Everything here is dependency-free and side-effect-free (pure functions
 * on plain data), so it runs identically in a Web Worker, on the main
 * thread, or under test. No DOM, no node, no WebGPU — plain CPU math.
 *
 * Signals:
 *   - ALS      : implicit-feedback factorization of the session x item matrix.
 *                Keeps only item factors; "current taste" is folded in at
 *                query time using the closed-form ALS row solve.
 *   - SessionCF: item-item cosine similarity over the session x item matrix.
 *   - Content  : cosine similarity over TF-IDF-ish term vectors built from
 *                artist/genre/album/tags.
 *   - Popularity / Recency: this person's own play counts + release-year decay.
 *
 * All five are min-max normalized and blended; below the cold-start threshold
 * the blend shifts hard toward content + popularity.
 */

import {
  EVENT_WEIGHTS,
  type FitOptions,
  type RecEvent,
  type RecMetadata,
  type RecModel,
  type RecRecommendation,
  type RecommendOptions,
} from "./types";

// ---------------------------------------------------------------------------
// Tiny dense linear algebra (no numpy dependency)
// ---------------------------------------------------------------------------

/** Dot product of two arrays of equal length. */
export function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** Solve A x = b for a dense NxN matrix A (Gaussian elimination w/ partial pivot). */
export function solveLinear(A: number[][], b: number[]): number[] {
  const n = A.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    // partial pivot
    let piv = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    }
    if (Math.abs(M[piv][col]) < 1e-12) continue;
    [M[col], M[piv]] = [M[piv], M[col]];
    const div = M[col][col];
    for (let c = col; c <= n; c++) M[col][c] /= div;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col];
      if (f === 0) continue;
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row) => row[n]);
}

/** Normalize a vector in place to unit length. Returns the input array. */
export function normalize(v: number[]): number[] {
  const len = Math.sqrt(dot(v, v));
  if (len < 1e-12) return v;
  for (let i = 0; i < v.length; i++) v[i] /= len;
  return v;
}

/** Simple deterministic string hash (for seeding + feature hashing). */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// ---------------------------------------------------------------------------
// Sessionization
// ---------------------------------------------------------------------------

/** Assign a session id to each event; a new session starts after a gap. */
export function sessionize(events: RecEvent[], gapMs: number): number[] {
  const sorted = [...events].sort((a, b) => a.timestamp - b.timestamp);
  const sessions: number[] = [];
  let session = -1;
  let prevTs: number | null = null;
  for (const e of sorted) {
    if (prevTs === null || e.timestamp - prevTs > gapMs) session++;
    sessions.push(session);
    prevTs = e.timestamp;
  }
  return sessions;
}

// ---------------------------------------------------------------------------
// Session x item matrix
// ---------------------------------------------------------------------------

/** Collapse events into a sparse session x item confidence matrix. */
export function buildInteractionMatrix(
  events: RecEvent[],
  sessions: number[],
): {
  /** itemIndex -> sessionIndex -> confidence */
  rows: Map<number, Map<number, number>>;
  /** itemId -> index */
  itemIndex: Map<string, number>;
  /** index -> itemId */
  indexItem: string[];
} {
  const itemIndex = new Map<string, number>();
  const indexItem: string[] = [];
  const rows = new Map<number, Map<number, number>>();

  events.forEach((e, i) => {
    if (!itemIndex.has(e.itemId)) {
      itemIndex.set(e.itemId, indexItem.length);
      indexItem.push(e.itemId);
    }
    const item = itemIndex.get(e.itemId)!;
    const sess = sessions[i];
    const weight = Math.max(0, EVENT_WEIGHTS[e.eventType] ?? 1);
    let m = rows.get(item);
    if (!m) {
      m = new Map();
      rows.set(item, m);
    }
    m.set(sess, (m.get(sess) ?? 0) + weight);
  });
  return { rows, itemIndex, indexItem };
}

// ---------------------------------------------------------------------------
// ALS with fold-in
// ---------------------------------------------------------------------------

export interface AlsResult {
  /** itemId -> factor vector */
  factors: Map<string, number[]>;
  itemIndex: Map<string, number>;
  indexItem: string[];
  factorsDim: number;
}

/** Deterministic PRNG (mulberry32). Same seed → same matrices → same model. */
export function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function transpose(m: number[][]): number[][] {
  if (m.length === 0) return [];
  const cols = m[0].length;
  const out = Array.from({ length: cols }, () => new Array(m.length));
  for (let i = 0; i < m.length; i++) for (let j = 0; j < cols; j++) out[j][i] = m[i][j];
  return out;
}

function matMulSquare(a: number[][], b: number[][]): number[][] {
  const rows = a.length;
  const inner = a[0]?.length ?? 0;
  const cols = b[0]?.length ?? 0;
  const out = Array.from({ length: rows }, () => new Array(cols).fill(0));
  for (let i = 0; i < rows; i++) {
    const aRow = a[i];
    const outRow = out[i];
    for (let k = 0; k < inner; k++) {
      const aik = aRow[k];
      if (aik === 0) continue;
      const bRow = b[k];
      if (!bRow) continue;
      for (let j = 0; j < cols; j++) outRow[j] += aik * bRow[j];
    }
  }
  return out;
}

/**
 * Sparse interaction data, row- and column-major.
 * `userData[u]` = [ [itemIdx, conf], ... ]; `itemData[i]` = [ [userIdx, conf], ... ].
 */
export interface InteractionData {
  userData: [number, number][][];
  itemData: [number, number][][];
  nUsers: number;
  nItems: number;
  itemIndex: Map<string, number>;
  indexItem: string[];
}

/** Build sparse interaction data in both orientations from raw events + session ids. */
export function buildInteractionData(events: RecEvent[], sessions: number[]): InteractionData {
  const { rows, itemIndex, indexItem } = buildInteractionMatrix(events, sessions);
  // Loop (not Math.max(...)) — safe for very long event logs.
  let nUsers = 0;
  for (const s of sessions) if (s + 1 > nUsers) nUsers = s + 1;
  const nItems = indexItem.length;
  const userData: [number, number][][] = Array.from({ length: nUsers }, () => []);
  const itemData: [number, number][][] = Array.from({ length: nItems }, () => []);
  for (let i = 0; i < nItems; i++) {
    const sessMap = rows.get(i);
    if (!sessMap) continue;
    for (const [sessIdx, conf] of sessMap) {
      userData[sessIdx].push([i, conf]);
      itemData[i].push([sessIdx, conf]);
    }
  }
  return { userData, itemData, nUsers, nItems, itemIndex, indexItem };
}

/** Solve X rows for a shard of users, given fixed item factors. Pure. */
export function solveUserShard(
  userData: [number, number][][],
  Y: number[][],
  YtY: number[][],
  userShard: number[],
  factors: number,
  regularization: number,
): Map<number, number[]> {
  const out = new Map<number, number[]>();
  for (const u of userShard) {
    const items = userData[u];
    if (items.length === 0) continue;
    const A = YtY.map((row) => [...row]);
    const b = new Array(factors).fill(0);
    for (const [itemIdx, conf] of items) {
      const confMinus1 = conf - 1;
      const y = Y[itemIdx];
      for (let i = 0; i < factors; i++) {
        b[i] += conf;
        for (let j = 0; j < factors; j++) A[i][j] += confMinus1 * y[i] * y[j];
      }
    }
    for (let i = 0; i < factors; i++) A[i][i] += regularization;
    out.set(u, solveLinear(A, b));
  }
  return out;
}

/** Solve Y rows for a shard of items, given fixed user factors. Pure. */
export function solveItemShard(
  itemData: [number, number][][],
  X: number[][],
  XtX: number[][],
  itemShard: number[],
  factors: number,
  regularization: number,
): Map<number, number[]> {
  const out = new Map<number, number[]>();
  for (const i of itemShard) {
    const users = itemData[i];
    if (users.length === 0) continue;
    const A = XtX.map((row) => [...row]);
    const b = new Array(factors).fill(0);
    for (const [u, conf] of users) {
      const confMinus1 = conf - 1;
      const x = X[u];
      for (let j = 0; j < factors; j++) {
        b[j] += conf;
        for (let k = 0; k < factors; k++) A[j][k] += confMinus1 * x[j] * x[k];
      }
    }
    for (let j = 0; j < factors; j++) A[j][j] += regularization;
    out.set(i, solveLinear(A, b));
  }
  return out;
}

/**
 * Implicit-feedback ALS (Hu/Koren/Volinsky). Trains on the session x item
 * matrix and keeps only item factors; sessions are discarded after training
 * (they're only needed for fold-in at query time, never re-queried).
 *
 * Single-threaded. Identical math to the parallel worker-pool version,
 * which just splits the shards across cores.
 */
export function fitAls(
  events: RecEvent[],
  sessions: number[],
  dims: { factors?: number; regularization?: number; alpha?: number; iterations?: number; seed?: number },
): AlsResult {
const factors = dims.factors ?? 32;
  const regularization = dims.regularization ?? 0.1;
  const iterations = dims.iterations ?? 15;
  const seed = dims.seed ?? 42;

  const { userData, itemData, nUsers, nItems, itemIndex, indexItem } = buildInteractionData(events, sessions);

  const rnd = seededRandom(seed);
  const X: number[][] = Array.from({ length: nUsers }, () =>
    Array.from({ length: factors }, () => rnd() * 0.02 - 0.01),
  );
  const Y: number[][] = Array.from({ length: nItems }, () =>
    Array.from({ length: factors }, () => rnd() * 0.02 - 0.01),
  );

  const allUsers = Array.from({ length: nUsers }, (_, i) => i);
  const allItems = Array.from({ length: nItems }, (_, i) => i);

  for (let it = 0; it < iterations; it++) {
    const YtY = matMulSquare(transpose(Y), Y);
    const userUpdates = solveUserShard(userData, Y, YtY, allUsers, factors, regularization);
    for (const [u, v] of userUpdates) X[u] = v;

    const XtX = matMulSquare(transpose(X), X);
    const itemUpdates = solveItemShard(itemData, X, XtX, allItems, factors, regularization);
    for (const [i, v] of itemUpdates) Y[i] = v;
  }

  const out = new Map<string, number[]>();
  for (let i = 0; i < nItems; i++) out.set(indexItem[i], normalize([...Y[i]]));
  return { factors: out, itemIndex, indexItem, factorsDim: factors };
}

// ---------------------------------------------------------------------------
// Session-based item-item CF
// ---------------------------------------------------------------------------

export function fitSessionCf(events: RecEvent[], sessions: number[]): {
  neighbors: Map<string, Map<string, number>>;
  itemIndex: Map<string, number>;
  indexItem: string[];
} {
  const { rows, itemIndex, indexItem } = buildInteractionMatrix(events, sessions);
  const n = indexItem.length;
  // Loop (not Math.max(...)) — safe for very long event logs.
  let sessCount = 0;
  for (const s of sessions) if (s + 1 > sessCount) sessCount = s + 1;
  // Cap to last 200 sessions and apply recency decay so old taste doesn't dominate.
  const CAP = 200;
  let offset = 0;
  if (sessCount > CAP) {
    offset = sessCount - CAP;
    sessCount = CAP;
  }
  const decayFor = (sess: number): number => Math.exp(-(sessCount - 1 - (sess - offset)) / 28);
  const vecs: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    const v = new Array(sessCount).fill(0);
    for (const [sess, w] of rows.get(i) ?? new Map()) {
      if (sess < offset) continue;
      v[sess - offset] = w * decayFor(sess);
    }
    vecs[i] = normalize(v);
  }
  const neighbors = new Map<string, Map<string, number>>();
  for (let i = 0; i < n; i++) {
    const sims = new Map<string, number>();
    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const s = dot(vecs[i], vecs[j]);
      if (s > 0) sims.set(indexItem[j], s);
    }
    neighbors.set(indexItem[i], sims);
  }
  return { neighbors, itemIndex, indexItem };
}

// ---------------------------------------------------------------------------
// Content similarity (feature-hashed TF-IDF-ish vectors)
// ---------------------------------------------------------------------------

export function contentFeatures(metadata: RecMetadata[], dims = 256): {
  features: Map<string, number[]>;
  itemIndex: Map<string, number>;
  indexItem: string[];
} {
  const itemIndex = new Map<string, number>();
  const indexItem: string[] = [];
  metadata.forEach((m) => {
    if (!itemIndex.has(m.itemId)) {
      itemIndex.set(m.itemId, indexItem.length);
      indexItem.push(m.itemId);
    }
  });

  const docFreq = new Map<number, number>();
  const raw = new Map<string, Map<number, number>>();
  for (const m of metadata) {
    const terms = `${m.artist} ${m.genre} ${m.album} ${m.tags}`.toLowerCase().split(/\s+/).filter(Boolean);
    const counts = new Map<number, number>();
    const seen = new Set<number>();
    for (const t of terms) {
      const h = hashString(t) % dims;
      counts.set(h, (counts.get(h) ?? 0) + 1);
      if (!seen.has(h)) {
        seen.add(h);
        docFreq.set(h, (docFreq.get(h) ?? 0) + 1);
      }
    }
    raw.set(m.itemId, counts);
  }

  const features = new Map<string, number[]>();
  for (const [id, counts] of raw) {
    const vec = new Array(dims).fill(0);
    for (const [h, count] of counts) {
      const df = docFreq.get(h) ?? 1;
      // Floor the IDF: in tiny or single-genre-dominated pools, terms present
      // in most documents would otherwise weigh exactly 0 and wipe out all
      // genre-level similarity. The floor keeps a little signal alive while
      // rare terms still dominate.
      const idf = Math.max(Math.log(metadata.length / (1 + df)), 0.05);
      vec[h] = (1 + Math.log(count)) * idf;
    }
    features.set(id, normalize(vec));
  }
  return { features, itemIndex, indexItem };
}

// ---------------------------------------------------------------------------
// Popularity + recency
// ---------------------------------------------------------------------------

export function popularityScores(events: RecEvent[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const e of events) counts.set(e.itemId, (counts.get(e.itemId) ?? 0) + 1);
  let min = Infinity;
  let max = -Infinity;
  for (const v of counts.values()) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (!Number.isFinite(min) || max === min) return new Map([...counts.keys()].map((k) => [k, 1]));
  const out = new Map<string, number>();
  for (const [k, v] of counts) out.set(k, (v - min) / (max - min));
  return out;
}

/** Release-year decay against the *actual* current year — never hardcode one. */
export function recencyScores(metadata: RecMetadata[], halfLifeYears = 8, currentYear = new Date().getFullYear()): Map<string, number> {
  const out = new Map<string, number>();
  for (const m of metadata) {
    const age = Math.max(currentYear - (m.releaseYear || currentYear), 0);
    out.set(m.itemId, Math.pow(0.5, age / halfLifeYears));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Live session signals (computed at query time, no extra training)
// ---------------------------------------------------------------------------

/** How strongly a recent skip damps candidates that *sound like* it.
 *  Applied multiplicatively, so 0.35 means "up to -35% score". */
export const SKIP_DAMPING = 0.35;
/** Max share of the final blend given to the time-of-day signal. */
export const CONTEXT_WEIGHT = 0.08;

/**
 * Negative feedback, radio-style: skipping a track should push not just that
 * track but its *neighbors* away. Builds a centroid of recently skipped
 * tracks in content space; candidates near it get damped. O(candidates·dim).
 */
export function skipPenaltyScores(
  model: RecModel,
  events: RecEvent[],
  candidates: string[],
  maxSkips = 8,
): Map<string, number> {
  const sorted = [...events].sort((a, b) => b.timestamp - a.timestamp);
  const skipped: string[] = [];
  for (const e of sorted) {
    if (e.eventType === "skip") {
      skipped.push(e.itemId);
      if (skipped.length >= maxSkips) break;
    }
  }
  const dim = Object.values(model.contentFeatures)[0]?.length ?? 0;
  if (skipped.length === 0 || dim === 0) return new Map();

  const centroid = new Array(dim).fill(0);
  let n = 0;
  for (const id of skipped) {
    const v = model.contentFeatures[id];
    if (!v) continue;
    for (let i = 0; i < dim; i++) centroid[i] += v[i];
    n++;
  }
  if (n === 0) return new Map();
  normalize(centroid);

  const out = new Map<string, number>();
  for (const id of candidates) {
    const v = model.contentFeatures[id];
    if (!v) continue;
    // Clip at 0: only *similarity* to skips matters, anti-similarity shouldn't boost.
    out.set(id, Math.max(0, dot(centroid, v)));
  }
  return out;
}

/** Time-of-day buckets (4h each). Six bins keep per-bin history dense enough
 *  to learn from without storing anything beyond the event list itself. */
const CONTEXT_BINS = 6;

function timeBin(ts: number): number {
  return Math.floor(new Date(ts).getHours() / (24 / CONTEXT_BINS)) % CONTEXT_BINS;
}

/**
 * "Morning jazz, night synth" — learns which genres/artists the user plays
 * in the current time-of-day bucket and scores how well each candidate fits
 * that profile. Pure function over data already in memory; no persistence.
 */
export function contextAffinityScores(
  events: RecEvent[],
  metaById: Map<string, RecMetadata>,
  candidates: string[],
  now = Date.now(),
): Map<string, number> {
  const bin = timeBin(now);
  const genreMass = new Map<string, number>();
  const artistMass = new Map<string, number>();
  let total = 0;

  const sorted = [...events].sort((a, b) => b.timestamp - a.timestamp);
  for (let i = 0; i < sorted.length; i++) {
    const e = sorted[i];
    if (timeBin(e.timestamp) !== bin) continue;
    const m = metaById.get(e.itemId);
    if (!m) continue;
    // Newest plays matter most; favorites weigh double.
    const decay = Math.exp(-i / 120) * (e.eventType === "favorite" ? 2 : 1);
    total += decay;
    const artist = m.artist.trim().toLowerCase();
    if (artist) artistMass.set(artist, (artistMass.get(artist) ?? 0) + decay);
    for (const g of m.genre.split(/[,/|&;]/).map((s) => s.trim().toLowerCase()).filter(Boolean)) {
      genreMass.set(g, (genreMass.get(g) ?? 0) + decay);
    }
  }

  const out = new Map<string, number>();
  // Too little evidence in this bucket → no context signal at all.
  if (total < 3) return out;
  for (const id of candidates) {
    const m = metaById.get(id);
    if (!m) continue;
    let mass = 0;
    for (const g of m.genre.split(/[,/|&;]/).map((s) => s.trim().toLowerCase()).filter(Boolean)) {
      mass += genreMass.get(g) ?? 0;
    }
    const artist = m.artist.trim().toLowerCase();
    // Artist match counts double: more specific than a genre match.
    if (artist) mass += 2 * (artistMass.get(artist) ?? 0);
    out.set(id, mass / total);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Diversification (MMR-lite re-ranker)
// ---------------------------------------------------------------------------

export interface DiversifyOptions {
  /** No more than this many consecutive tracks by one artist. Default 2. */
  maxConsecutive?: number;
  /** One artist may hold at most this share of the top `window` slots. Default 0.4. */
  maxShare?: number;
  /** Prefix length over which the share cap is enforced. Default 20. */
  window?: number;
}

/**
 * Greedy spread pass over an already-ranked list: keeps scores nearly intact
 * but prevents any single artist from clustering at the top (the #1 tell of
 * an over-fit recommender). O(n · lookahead); runs on lists ≤ ~100 items so
 * cost is negligible.
 */
export function diversifyRanked<T extends { itemId: string; artist?: string }>(
  ranked: T[],
  opts: DiversifyOptions = {},
): T[] {
  const maxRun = opts.maxConsecutive ?? 2;
  const share = opts.maxShare ?? 0.4;
  const window = opts.window ?? 20;
  if (ranked.length <= 2) return ranked;

  const artistOf = (x: T): string | null => {
    const a = x.artist?.trim().toLowerCase();
    return a ? a : null;
  };

  const out: T[] = [];
  const remaining = [...ranked];
  while (remaining.length > 0) {
    // Constraints computed from the current tail of the output.
    let blockedArtist: string | null = null;
    if (out.length >= maxRun) {
      const last = artistOf(out[out.length - 1]);
      let run = 0;
      for (let i = out.length - 1; i >= 0 && artistOf(out[i]) === last; i--) run++;
      if (run >= maxRun) blockedArtist = last;
    }
    let cappedArtist: string | null = null;
    if (out.length < window) {
      const counts = new Map<string, number>();
      for (let i = Math.max(0, out.length - window); i < out.length; i++) {
        const a = artistOf(out[i]);
        if (a) counts.set(a, (counts.get(a) ?? 0) + 1);
      }
      const limit = Math.max(1, Math.floor(window * share));
      for (const [a, c] of counts) if (c >= limit) { cappedArtist = a; break; }
    }

    // Take the best-ranked item that satisfies both constraints; if the next
    // 12 can't, give up gracefully rather than dropping quality further.
    let pickIdx = -1;
    const lookahead = Math.min(remaining.length, 12);
    for (let i = 0; i < lookahead; i++) {
      const a = artistOf(remaining[i]);
      if ((blockedArtist && a === blockedArtist) || (cappedArtist && a === cappedArtist)) continue;
      pickIdx = i;
      break;
    }
    if (pickIdx === -1) pickIdx = 0;
    out.push(...remaining.splice(pickIdx, 1));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Robust min-max normalization (percentile clipping before scaling)
// ---------------------------------------------------------------------------

function normalizeScores(map: Map<string, number>): Map<string, number> {
  const vals = [...map.values()];
  if (vals.length === 0) return new Map();
  if (vals.length < 10) {
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    if (max - min < 1e-9) return new Map([...map.keys()].map((k) => [k, 0]));
    const out = new Map<string, number>();
    for (const [k, v] of map) out.set(k, (v - min) / (max - min));
    return out;
  }
  const sorted = [...vals].sort((a, b) => a - b);
  const n = sorted.length;
  const p1 = sorted[Math.floor(n * 0.01)];
  const p99 = sorted[Math.floor(n * 0.99)];
  const lo = Math.min(p1, p99);
  const hi = Math.max(p1, p99);
  if (hi - lo < 1e-9) return new Map([...map.keys()].map((k) => [k, 0]));
  const out = new Map<string, number>();
  for (const [k, v] of map) {
    const clipped = Math.min(Math.max(v, lo), hi);
    out.set(k, (clipped - lo) / (hi - lo));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Model build + recommend (the "worker payload")
// ---------------------------------------------------------------------------

export function buildModel(events: RecEvent[], metadata: RecMetadata[], options: FitOptions = {}): RecModel {
  const gapMs = (options.sessionGapMinutes ?? 30) * 60_000;
  const sessions = sessionize(events, gapMs);

  const als = fitAls(events, sessions, {
    factors: 32,
    iterations: 10,
  });
  const cf = fitSessionCf(events, sessions);
  const content = contentFeatures(metadata, 256);

  const pop = popularityScores(events);
  const rec = recencyScores(metadata);

  const itemFactors: Record<string, number[]> = {};
  for (const [id, v] of als.factors) itemFactors[id] = v;
  const cfNeighbors: Record<string, Record<string, number>> = {};
  for (const [id, m] of cf.neighbors) cfNeighbors[id] = Object.fromEntries(m);
  const contentFeaturesOut: Record<string, number[]> = {};
  for (const [id, v] of content.features) contentFeaturesOut[id] = v;

  return {
    itemFactors,
    popularity: Object.fromEntries(pop),
    recency: Object.fromEntries(rec),
    cfNeighbors,
    contentFeatures: contentFeaturesOut,
    factors: als.factorsDim,
    totalEvents: events.length,
  };
}

/** Fold the most recent events into the item-factor space for a live taste vector.
 *  Recent events are weighted by recency decay (exp(-i/18)) so a short binge
 *  doesn't dominate the vector until it ages out of the window entirely. */
export function foldTasteVector(model: RecModel, recent: RecEvent[], alpha = 40, regularization = 0.1): number[] {
  const f = model.factors;
  const weights = new Map<string, number>();
  for (let i = 0; i < recent.length; i++) {
    const e = recent[i];
    const base = Math.max(0, EVENT_WEIGHTS[e.eventType] ?? 1);
    const decay = Math.exp(-i / 18);
    const w = base * decay;
    weights.set(e.itemId, (weights.get(e.itemId) ?? 0) + w);
  }
  const ids = [...weights.keys()].filter((id) => model.itemFactors[id]);
  if (ids.length === 0) return new Array(f).fill(0);

  const Y = ids.map((id) => model.itemFactors[id]);
  const confs = ids.map((id) => 1 + alpha * weights.get(id)!);
  const YtY = matMulSquare(transpose(Y), Y);
  const A = YtY.map((row) => [...row]);
  const b = new Array(f).fill(0);
  for (let i = 0; i < ids.length; i++) {
    const confMinus1 = confs[i] - 1;
    const y = Y[i];
    for (let j = 0; j < f; j++) {
      b[j] += confs[i] * 1;
      for (let k = 0; k < f; k++) A[j][k] += confMinus1 * y[j] * y[k];
    }
  }
  for (let i = 0; i < f; i++) A[i][i] += regularization;
  return solveLinear(A, b);
}

/** Full recommend pass. Returns items sorted by blended score, top `n` first. */
export function recommend(
  model: RecModel,
  metadata: RecMetadata[],
  events: RecEvent[],
  options: RecommendOptions = {},
): RecRecommendation[] {
  const n = options.n ?? 10;
  const recentWindow = 40;

  const allTimeSeen = new Set(events.map((e) => e.itemId));
  const exclude = new Set(options.exclude ?? []);
  if (options.excludeAllTimeSeen) for (const id of allTimeSeen) exclude.add(id);

  const candidates = metadata.map((m) => m.itemId).filter((id) => !exclude.has(id));

  const recent = [...events].sort((a, b) => b.timestamp - a.timestamp).slice(0, recentWindow);
  const recentIds = new Set(recent.map((e) => e.itemId));
  // Never-heard items have no ALS factors, but they're still valid cold-start
  // candidates via content/popularity/recency. Score ALS only when factors exist.
  const usableCandidates = candidates.filter(
    (id) => !recentIds.has(id) && (!options.filter || options.filter(id)),
  );

  const taste = foldTasteVector(model, recent);

  const weights: { als?: number; cf?: number; content?: number; recency?: number; popularity?: number } = options.weights ?? {};
  const cold: { als: number; cf: number; content: number; recency: number; popularity: number } = {
    als: 0.05,
    cf: 0.05,
    content: 0.45,
    recency: 0.15,
    popularity: 0.3,
  };
  const warm = {
    als: weights.als ?? 0.35,
    cf: weights.cf ?? 0.25,
    content: weights.content ?? 0.2,
    recency: weights.recency ?? 0.1,
    popularity: weights.popularity ?? 0.1,
  };
  const t = Math.min(1, Math.max(0, (model.totalEvents - 5) / 20));
  const w =
    t >= 1
      ? warm
      : t <= 0
        ? cold
        : {
            als: cold.als * (1 - t) + warm.als * t,
            cf: cold.cf * (1 - t) + warm.cf * t,
            content: cold.content * (1 - t) + warm.content * t,
            recency: cold.recency * (1 - t) + warm.recency * t,
            popularity: cold.popularity * (1 - t) + warm.popularity * t,
          };

  const alsScores = new Map<string, number>();
  const cfScores = new Map<string, number>();
  const contentScores = new Map<string, number>();

  // Content query: mean content vector of recent plays (matches feature dim).
  let contentTaste: number[] = [];
  {
    const dim = Object.values(model.contentFeatures)[0]?.length ?? model.factors;
    const acc = new Array(dim).fill(0);
    let cnt = 0;
    for (const e of recent) {
      const v = model.contentFeatures[e.itemId];
      if (!v) continue;
      for (let i = 0; i < dim; i++) acc[i] += v[i];
      cnt++;
    }
    if (cnt > 0) {
      for (let i = 0; i < dim; i++) acc[i] /= cnt;
      contentTaste = acc;
    }
  }

  const metaById = new Map(metadata.map((m) => [m.itemId, m]));

  // Live signals: recent-skip damping ("not that vibe") and time-of-day fit.
  // Both are pure query-time math over data already in memory — no storage,
  // no training, negligible cost at typical pool sizes (≤ a few hundred).
  const skipRaw = skipPenaltyScores(model, events, usableCandidates);
  const skipNorm = normalizeScores(skipRaw);
  const contextRaw = contextAffinityScores(events, metaById, usableCandidates);
  const contextNorm = normalizeScores(contextRaw);

  for (const id of usableCandidates) {
    alsScores.set(id, model.itemFactors[id] ? dot(taste, model.itemFactors[id]) : 0);
    const neighbors = model.cfNeighbors[id] ?? {};
    let cfSum = 0;
    let cfN = 0;
    for (const [nid, s] of Object.entries(neighbors)) {
      if (allTimeSeen.has(nid)) {
        cfSum += s;
        cfN++;
      }
    }
    cfScores.set(id, cfN > 0 ? cfSum / cfN : 0);
    contentScores.set(id, dot(model.contentFeatures[id] ?? contentTaste, contentTaste));
  }

  const alsNorm = normalizeScores(alsScores);
  const cfNorm = normalizeScores(cfScores);
  const contentNorm = normalizeScores(contentScores);

  const out: RecRecommendation[] = [];
  for (const id of usableCandidates) {
    const m = metaById.get(id)!;
    let score =
      w.als * (alsNorm.get(id) ?? 0) +
      w.cf * (cfNorm.get(id) ?? 0) +
      w.content * (contentNorm.get(id) ?? 0) +
      w.recency * (model.recency[id] ?? 0) +
      w.popularity * (model.popularity[id] ?? 0) +
      CONTEXT_WEIGHT * (contextNorm.get(id) ?? 0);
    // Skipped a similar track minutes ago? Ease off that direction.
    score *= 1 - SKIP_DAMPING * (skipNorm.get(id) ?? 0);
    out.push({
      itemId: id,
      title: m.title,
      artist: m.artist,
      score: Math.round(score * 10000) / 10000,
      breakdown: {
        als: Math.round((alsNorm.get(id) ?? 0) * 1000) / 1000,
        cf: Math.round((cfNorm.get(id) ?? 0) * 1000) / 1000,
        content: Math.round((contentNorm.get(id) ?? 0) * 1000) / 1000,
        recency: Math.round((model.recency[id] ?? 0) * 1000) / 1000,
        popularity: Math.round((model.popularity[id] ?? 0) * 1000) / 1000,
        session: Math.round((skipNorm.get(id) ?? 0) * 1000) / 1000,
        context: Math.round((contextNorm.get(id) ?? 0) * 1000) / 1000,
      },
    });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, n);
}

export function similarItems(
  model: RecModel,
  metadata: RecMetadata[],
  itemId: string,
  k = 10,
): { itemId: string; title: string; artist: string; score: number }[] {
  const metaById = new Map(metadata.map((m) => [m.itemId, m]));
  const cfNeighbors = model.cfNeighbors[itemId] ?? {};
  const contentV = model.contentFeatures[itemId] ?? [];
  const scored = new Map<string, number>();
  for (const [nid, s] of Object.entries(cfNeighbors)) {
    if (metaById.has(nid)) scored.set(nid, 0.5 * s);
  }
  for (const [id, v] of Object.entries(model.contentFeatures)) {
    if (id === itemId || !metaById.has(id)) continue;
    scored.set(id, (scored.get(id) ?? 0) + 0.5 * dot(contentV, v));
  }
  return [...scored.entries()]
    .map(([id, score]) => ({
      itemId: id,
      title: metaById.get(id)?.title ?? id,
      artist: metaById.get(id)?.artist ?? "",
      score: Math.round(score * 10000) / 10000,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}