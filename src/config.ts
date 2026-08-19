/**
 * Runtime configuration & session persistence.
 *
 * The connection details (Navidrome base URL) and the reusable auth token
 * are persisted in localStorage so you only re-enter your password once.
 */

const STORAGE_KEY = "hypersonic:config";

export type ThemeMode = "dark" | "light" | "system";
export type Density = "comfortable" | "compact";

export interface SessionConfig {
  /** e.g. "http://192.168.1.2:49459" or "" for same-origin (dev). */
  navidromeBase: string;
  /** Subsonic username. */
  username: string;
  /** md5(password + salt) — safe to keep; password-equivalent. */
  token: string;
  /** Random salt paired with `token`. */
  salt: string;
  /** Theme: "dark" | "light" | "system". */
  theme: ThemeMode;
  /** Accent color (hex). Defaults to the signature lime. */
  accent: string;
  /** UI density: "comfortable" | "compact". */
  density: Density;
}

export const ACCENTS: { name: string; value: string }[] = [
  { name: "Lime", value: "#b8ff4a" },
  { name: "Purple", value: "#a78bfa" },
  { name: "Blue", value: "#60a5fa" },
  { name: "Orange", value: "#fb923c" },
  { name: "Pink", value: "#f472b6" },
];

export const DEFAULT_CONFIG: SessionConfig = {
  navidromeBase: "",
  username: "",
  token: "",
  salt: "",
  theme: "dark",
  accent: ACCENTS[0].value,
  density: "comfortable",
};

export function loadConfig(): SessionConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIG;
    return { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_CONFIG;
  }
}

export function saveConfig(config: SessionConfig): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
}

export function clearConfig(): void {
  localStorage.removeItem(STORAGE_KEY);
}

/** Auth query params sent with every Subsonic request. */
export function authParams(
  token: string,
  salt: string,
  username: string,
): Record<string, string> {
  return {
    u: username,
    t: token,
    s: salt,
    f: "json",
    v: "1.16.0",
    c: "hypersonic",
  };
}
