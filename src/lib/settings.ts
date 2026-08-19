/** Non-appearance interface preferences, kept in their own localStorage key. */

const KEY = "hypersonic:interface";

export interface InterfacePrefs {
  showYears: boolean;
  showTrackNumbers: boolean;
  showPlayCounts: boolean;
}

export const DEFAULT_PREFS: InterfacePrefs = {
  showYears: true,
  showTrackNumbers: true,
  showPlayCounts: false,
};

export function loadInterfacePrefs(): InterfacePrefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_PREFS;
    return { ...DEFAULT_PREFS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveInterfacePrefs(prefs: InterfacePrefs): void {
  localStorage.setItem(KEY, JSON.stringify(prefs));
}