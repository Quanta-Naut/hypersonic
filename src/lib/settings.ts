/** Non-appearance interface preferences, kept in their own localStorage key. */

const KEY = "hypersonic:interface";

export interface InterfacePrefs {
  showYears: boolean;
  showTrackNumbers: boolean;
  showPlayCounts: boolean;
  /** Minutes of silence that starts a new listening session (default 30). */
  recSessionGapMin: number;
  /** How long frozen mixes live before regenerating (default 10h). */
  mixTtlHours: number;
  /** 0 = favor familiar tracks, 1 = push discovery harder (default 0.5). */
  discoveryBias: number;
  /** Blend newly added releases into the training pool (default true). */
  includeNewReleases: boolean;
  /** Auto-append similar tracks so playback never stops (default true). */
  autoQueue: boolean;
}

export const DEFAULT_PREFS: InterfacePrefs = {
  showYears: true,
  showTrackNumbers: true,
  showPlayCounts: false,
  recSessionGapMin: 30,
  mixTtlHours: 10,
  discoveryBias: 0.5,
  includeNewReleases: true,
  autoQueue: true,
};

/** Clamp helper so corrupt storage can't produce nonsense values. */
function num(v: unknown, def: number, min: number, max: number): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
}

export function loadInterfacePrefs(): InterfacePrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<InterfacePrefs>;
    return {
      showYears: parsed.showYears ?? DEFAULT_PREFS.showYears,
      showTrackNumbers: parsed.showTrackNumbers ?? DEFAULT_PREFS.showTrackNumbers,
      showPlayCounts: parsed.showPlayCounts ?? DEFAULT_PREFS.showPlayCounts,
      recSessionGapMin: num(parsed.recSessionGapMin, DEFAULT_PREFS.recSessionGapMin, 10, 240),
      mixTtlHours: num(parsed.mixTtlHours, DEFAULT_PREFS.mixTtlHours, 1, 72),
      discoveryBias: num(parsed.discoveryBias, DEFAULT_PREFS.discoveryBias, 0, 1),
      includeNewReleases: parsed.includeNewReleases ?? DEFAULT_PREFS.includeNewReleases,
      autoQueue: parsed.autoQueue ?? DEFAULT_PREFS.autoQueue,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveInterfacePrefs(prefs: InterfacePrefs): void {
  localStorage.setItem(KEY, JSON.stringify(prefs));
}