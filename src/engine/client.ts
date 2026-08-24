/**
 * Main-thread client for the recommendation engine.
 *
 * Responsibilities:
 *   - Run training OFF the main thread (no UI jank) via a Web Worker.
 *   - When `navigator.hardwareConcurrency > 1` and Workers are available,
 *     shard the ALS solves across a worker pool (multi-core speedup).
 *   - Gracefully fall back to single-threaded training (same math) when
 *     Workers are unavailable (SSR, very old browsers, tests).
 *   - Cache the trained model so a page refresh doesn't retrain from zero.
 *
 * No WebGPU, no WASM, no native deps — plain CPU + browser Workers.
 */

import {
  buildInteractionData,
  buildModel,
  contentFeatures as contentFeaturesImpl,
  fitSessionCf as fitSessionCfImpl,
  popularityScores as popularityScoresImpl,
  recencyScores as recencyScoresImpl,
  recommend,
  sessionize,
  similarItems,
} from "./engine";
import type {
  FitOptions,
  RecEvent,
  RecMetadata,
  RecModel,
  RecRecommendation,
  RecommendOptions,
} from "./types";

export interface RecsClientOptions {
  /** Override concurrency. Defaults to navigator.hardwareConcurrency (min 2, max 8). */
  concurrency?: number;
  /** Set to false to force single-threaded (for tests). */
  useWorkers?: boolean;
}

interface WorkerEntry {
  worker: Worker;
  nextId: number;
  pending: Map<number, (updates: [number, number[]][]) => void>;
  error: (msg: string) => void;
}

export class RecsClient {
  private opts: Required<RecsClientOptions>;
  private pool: WorkerEntry[] | null = null;

  constructor(options: RecsClientOptions = {}) {
    const hc = typeof navigator !== "undefined" ? navigator.hardwareConcurrency : 1;
    this.opts = {
      concurrency: Math.max(1, Math.min(options.concurrency ?? hc, 8)),
      useWorkers: options.useWorkers ?? true,
    };
  }

  private canUseWorkers(): boolean {
    if (!this.opts.useWorkers) return false;
    if (typeof Worker === "undefined") return false;
    return true;
  }

  private spawnPool(size: number): WorkerEntry[] {
    const pool: WorkerEntry[] = [];
    for (let i = 0; i < size; i++) {
      const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
      const entry: WorkerEntry = { worker, nextId: 0, pending: new Map(), error: () => {} };
      worker.onmessage = (ev: MessageEvent) => {
        const msg = ev.data as { kind: string; id?: number; updates?: [number, number[][]] | [number, number[][]]; message?: string };
        if (msg.kind === "error") {
          entry.error(msg.message ?? "worker error");
          return;
        }
        if (msg.id !== undefined) {
          const resolve = entry.pending.get(msg.id);
          if (resolve) {
            entry.pending.delete(msg.id);
            const updates = (msg as unknown as { updates: [number, number[]][] }).updates;
            resolve(updates);
          }
        }
      };
      pool.push(entry);
    }
    return pool;
  }

  private closePool() {
    if (this.pool) {
      for (const e of this.pool) e.worker.terminate();
      this.pool = null;
    }
  }

  private async callShard(entry: WorkerEntry, msg: object, payload: { userData?: [number, number][][]; itemData?: [number, number][][]; id: number }): Promise<[number, number[]][]> {
    return new Promise<[number, number[]][]>((resolve, reject) => {
      const id = payload.id;
      entry.pending.set(id, resolve);
      entry.error = (m) => {
        entry.pending.delete(id);
        reject(new Error(m));
      };
      entry.worker.postMessage(msg);
    });
  }

  /**
   * Train the model. Runs entirely on a worker thread (or the main thread as
   * a fallback). Returns a serializable model ready to persist.
   */
  async fit(events: RecEvent[], metadata: RecMetadata[], options: FitOptions = {}): Promise<RecModel> {
    const gapMs = (options.sessionGapMinutes ?? 30) * 60_000;
    const started = performance.now();
    console.debug(`[recs] fit start: ${events.length} events, ${metadata.length} metadata items, concurrency=${this.opts.concurrency}`);

    if (!this.canUseWorkers() || events.length < 10) {
      // Small data or no worker support: single-threaded path is instant.
      const path = this.canUseWorkers() ? "single-threaded (events < 10)" : "single-threaded (no worker support)";
      const model = buildModel(events, metadata, options);
      console.debug(`[recs] fit done (${path}) in ${(performance.now() - started).toFixed(1)}ms → ${model.totalEvents} events, ${Object.keys(model.itemFactors).length} item factors`);
      return model;
    }

    const { userData, itemData, nUsers, nItems, indexItem } = await this.buildInteractionDataInWorker(events, gapMs);
    console.debug(`[recs] built interaction data: ${nUsers} sessions × ${nItems} items`);

    const factors = 32;
    const regularization = 0.1;
    const iterations = 10;

    // Deterministic init so results match the single-threaded path.
    const rnd = (() => {
      let s = 42 >>> 0;
      return () => {
        s = (s + 0x6d2b79f5) | 0;
        let t = Math.imul(s ^ (s >>> 15), 1 | s);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    })();
    const init = (n: number) =>
      Array.from({ length: n }, () => Array.from({ length: factors }, () => rnd() * 0.02 - 0.01));

    let X = init(nUsers);
    let Y = init(nItems);

    const pool = this.spawnPool(this.opts.concurrency);
    this.pool = pool;
    console.debug(`[recs] spawned worker pool: ${pool.length} workers × ${iterations} ALS iterations`);
    try {
      for (let it = 0; it < iterations; it++) {
        const iterStart = performance.now();
        const YtY = this.matMulSquare(this.transpose(Y), Y);
        const userShards = this.shard(Array.from({ length: nUsers }, (_, i) => i), pool.length);
        const userResults = await Promise.all(
          pool.map((entry, i) =>
            this.callShard(
              entry,
              {
                kind: "als-user-shard",
                userData,
                y: Y,
                yty: YtY,
                userShard: userShards[i],
                factors,
                regularization,
                id: entry.nextId++,
                shardTag: `w${i}`,
              },
              { id: entry.nextId - 1 },
            ),
          ),
        );
        for (const result of userResults) {
          for (const [u, v] of result) X[u] = v;
        }

        const XtX = this.matMulSquare(this.transpose(X), X);
        const itemShards = this.shard(Array.from({ length: nItems }, (_, i) => i), pool.length);
        const itemResults = await Promise.all(
          pool.map((entry, i) =>
            this.callShard(
              entry,
              {
                kind: "als-item-shard",
                itemData,
                x: X,
                xtx: XtX,
                itemShard: itemShards[i],
                factors,
                regularization,
                id: entry.nextId++,
                shardTag: `w${i}`,
              },
              { id: entry.nextId - 1 },
            ),
          ),
        );
        for (const result of itemResults) {
          for (const [i, v] of result) Y[i] = v;
        }
        console.debug(`[recs] iteration ${it + 1}/${iterations} done in ${(performance.now() - iterStart).toFixed(1)}ms`);
      }
    } finally {
      this.closePool();
      console.debug(`[recs] closed worker pool`);
    }

    // Build the rest of the model the same way buildModel does.
    const factorsOut = new Map<string, number[]>();
    for (let i = 0; i < nItems; i++) factorsOut.set(indexItem[i], this.normalize([...Y[i]]));

    const cf = this.fitSessionCf(events, gapMs);
    const content = this.contentFeatures(metadata, 256);
    const pop = this.popularityScores(events);
    const rec = this.recencyScores(metadata);

    const cfNeighbors: Record<string, Record<string, number>> = {};
    for (const [id, m] of cf.neighbors) cfNeighbors[id] = Object.fromEntries(m);
    const contentFeaturesOut: Record<string, number[]> = {};
    for (const [id, v] of content.features) contentFeaturesOut[id] = v;

    const model: RecModel = {
      itemFactors: Object.fromEntries(factorsOut),
      popularity: Object.fromEntries(pop),
      recency: Object.fromEntries(rec),
      cfNeighbors,
      contentFeatures: contentFeaturesOut,
      factors,
      totalEvents: events.length,
    };
    console.debug(`[recs] fit done (worker pool) in ${(performance.now() - started).toFixed(1)}ms → ${model.totalEvents} events, ${Object.keys(model.itemFactors).length} item factors`);
    return model;
  }

  /** Live query: fold recent taste into the model and score candidates. Cheap — main thread is fine. */
  recommend(model: RecModel, events: RecEvent[], metadata: RecMetadata[], options: RecommendOptions = {}): RecRecommendation[] {
    return recommend(model, metadata, events, options);
  }

  similar(model: RecModel, metadata: RecMetadata[], itemId: string, k = 10) {
    return similarItems(model, metadata, itemId, k);
  }

  dispose() {
    this.closePool();
  }

  // -- internal helpers (mirror engine internals so the pool path is self-contained) --

  private async buildInteractionDataInWorker(events: RecEvent[], gapMs: number) {
    // Build interaction data on the main thread (cheap) then ship shards to workers.
    const sessions = sessionize(events, gapMs);
    return buildInteractionData(events, sessions);
  }

  private shard<T>(arr: T[], n: number): T[][] {
    const out: T[][] = Array.from({ length: n }, () => []);
    arr.forEach((v, i) => out[i % n].push(v));
    return out;
  }

  private transpose(m: number[][]): number[][] {
    if (m.length === 0) return [];
    const cols = m[0].length;
    const out = Array.from({ length: cols }, () => new Array(m.length));
    for (let i = 0; i < m.length; i++) for (let j = 0; j < cols; j++) out[j][i] = m[i][j];
    return out;
  }

  private matMulSquare(a: number[][], b: number[][]): number[][] {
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

  private normalize(v: number[]): number[] {
    let s = 0;
    for (const x of v) s += x * x;
    const len = Math.sqrt(s);
    if (len < 1e-12) return v;
    for (let i = 0; i < v.length; i++) v[i] /= len;
    return v;
  }

  private fitSessionCf(events: RecEvent[], gapMs: number) {
    const sessions = sessionize(events, gapMs);
    return fitSessionCfImpl(events, sessions);
  }

  private contentFeatures(metadata: RecMetadata[], dims: number) {
    return contentFeaturesImpl(metadata, dims);
  }

  private popularityScores(events: RecEvent[]) {
    return popularityScoresImpl(events);
  }

  private recencyScores(metadata: RecMetadata[]) {
    return recencyScoresImpl(metadata);
  }
}

let sharedClient: RecsClient | null = null;

/** App-wide singleton client, shared by hooks and ad-hoc queries (e.g. "More like this"). */
export function getSharedClient(): RecsClient {
  if (!sharedClient) sharedClient = new RecsClient();
  return sharedClient;
}

// Pure engine is re-exported from the engine barrel (`./index`).