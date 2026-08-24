/**
 * Web Worker entry point. Runs the engine off the main thread so training
 * never blocks the UI. For multi-core training, a pool of these workers is
 * used, each solving a shard of users/items per ALS iteration.
 *
 * Message protocol (see types.ts). The worker itself is stateless: every
 * message carries everything it needs (or a "shard" payload for parallel
 * ALS rounds).
 */

import { buildInteractionData, solveItemShard, solveUserShard } from "./engine";
import type { WorkerRequest, WorkerResponse } from "./types";

const ctx = self as unknown as Worker;

ctx.onmessage = (ev: MessageEvent<WorkerRequest>) => {
  const msg = ev.data;
  const t0 = performance.now();
  try {
    if (msg.kind === "als-user-shard") {
      const updates = solveUserShard(msg.userData, msg.y, msg.yty, msg.userShard, msg.factors, msg.regularization);
      console.debug(`[recs:worker] user shard ${msg.shardTag ?? ""}#${msg.id}: ${msg.userShard.length} users in ${(performance.now() - t0).toFixed(1)}ms`);
      const payload: WorkerResponse = { kind: "als-user-result", id: msg.id, updates: [...updates.entries()] };
      (ctx as unknown as { postMessage: (m: WorkerResponse) => void }).postMessage(payload);
    } else if (msg.kind === "als-item-shard") {
      const updates = solveItemShard(msg.itemData, msg.x, msg.xtx, msg.itemShard, msg.factors, msg.regularization);
      console.debug(`[recs:worker] item shard ${msg.shardTag ?? ""}#${msg.id}: ${msg.itemShard.length} items in ${(performance.now() - t0).toFixed(1)}ms`);
      const payload: WorkerResponse = { kind: "als-item-result", id: msg.id, updates: [...updates.entries()] };
      (ctx as unknown as { postMessage: (m: WorkerResponse) => void }).postMessage(payload);
    } else {
      const payload: WorkerResponse = { kind: "error", message: `Unknown request kind: ${msg.kind}` };
      (ctx as unknown as { postMessage: (m: WorkerResponse) => void }).postMessage(payload);
    }
  } catch (e) {
    const payload: WorkerResponse = { kind: "error", id: msg.kind === "als-user-shard" || msg.kind === "als-item-shard" ? msg.id : undefined, message: e instanceof Error ? e.message : String(e) };
    (ctx as unknown as { postMessage: (m: WorkerResponse) => void }).postMessage(payload);
  }
};

/** Utility: build interaction data inside the worker (used by tests / direct calls). */
export function prepareInteractionData(events: import("./types").RecEvent[], sessions: number[]) {
  return buildInteractionData(events, sessions);
}