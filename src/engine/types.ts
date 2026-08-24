/** Shared types for the in-browser recommendation engine. */

export type RecEventType =
  | "play"
  | "repeat_play"
  | "favorite"
  | "playlist_add"
  | "skip"
  | "full_listen";

export interface RecEvent {
  itemId: string;
  eventType: RecEventType;
  /** Epoch ms */
  timestamp: number;
}

export interface RecMetadata {
  itemId: string;
  title: string;
  artist: string;
  genre: string;
  album: string;
  tags: string;
  releaseYear: number;
}

/** The trained model, serializable (plain JSON) so it survives page reloads. */
export interface RecModel {
  /** itemId -> factor vector */
  itemFactors: Record<string, number[]>;
  /** itemId -> all-time weight (for popularity) */
  popularity: Record<string, number>;
  /** itemId -> recency decay score */
  recency: Record<string, number>;
  /** itemId -> session-CF similarity dict (neighbors + score) */
  cfNeighbors: Record<string, Record<string, number>>;
  /** itemId -> content feature vector (dense, normalized) */
  contentFeatures: Record<string, number[]>;
  /** dimension of all factor vectors */
  factors: number;
  /** number of total events this model was trained on */
  totalEvents: number;
}

export interface RecRecommendation {
  itemId: string;
  title: string;
  artist: string;
  score: number;
  breakdown: {
    als: number;
    cf: number;
    content: number;
    recency: number;
    popularity: number;
    /** Query-time signals: recent-skip damping + time-of-day fit. */
    session?: number;
    context?: number;
  };
}

export interface FitOptions {
  /** How many recent events define "current taste" for the ALS fold-in. */
  recentWindow?: number;
  /** Total events below which we lean on content + popularity. */
  coldStartThreshold?: number;
  /** Blend weights for the five signals (all 0..1, need not sum to 1). */
  weights?: { als: number; cf: number; content: number; recency: number; popularity: number };
  /** Minutes of silence that starts a new session. */
  sessionGapMinutes?: number;
}

export interface RecommendOptions {
  n?: number;
  exclude?: string[];
  excludeAllTimeSeen?: boolean;
  /** Blend weights for the five signals (all 0..1, need not sum to 1). */
  weights?: { als: number; cf: number; content: number; recency: number; popularity: number };
  /** Additional per-candidate filter (itemId) applied after recent-exclusion. */
  filter?: (itemId: string) => boolean;
}

/** Worker message protocol. */
export type WorkerRequest =
  | { kind: "fit"; events: RecEvent[]; metadata: RecMetadata[]; options?: FitOptions }
  | { kind: "recommend"; model: RecModel; metadata: RecMetadata[]; options?: RecommendOptions }
  | { kind: "similar"; model: RecModel; metadata: RecMetadata[]; itemId: string; k?: number }
  | { kind: "dispose" }
  | {
      kind: "als-user-shard";
      userData: [number, number][][];
      y: number[][];
      yty: number[][];
      userShard: number[];
      factors: number;
      regularization: number;
      id: number;
      shardTag?: string;
    }
  | {
      kind: "als-item-shard";
      itemData: [number, number][][];
      x: number[][];
      xtx: number[][];
      itemShard: number[];
      factors: number;
      regularization: number;
      id: number;
      shardTag?: string;
    };

export type WorkerResponse =
  | { kind: "fit-result"; model: RecModel; timeMs: number }
  | { kind: "recommend-result"; items: RecRecommendation[] }
  | { kind: "similar-result"; items: { itemId: string; title: string; artist: string; score: number }[] }
  | { kind: "als-user-result"; id: number; updates: [number, number[]][] }
  | { kind: "als-item-result"; id: number; updates: [number, number[]][] }
  | { kind: "error"; id?: number; message: string };

export const EVENT_WEIGHTS: Record<RecEventType, number> = {
  play: 1.0,
  repeat_play: 2.0,
  favorite: 4.0,
  playlist_add: 3.0,
  skip: 0.25,
  full_listen: 1.5,
};