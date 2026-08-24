/**
 * Hash-based routing so that every screen is deep-linkable, refresh-safe,
 * and works when served from any static host without server-side rewrites.
 *
 *   #/                         home
 *   #/search?q=...             search
 *   #/library/:tab             library (albums | artists | songs | genres)
 *   #/albums/:id               album
 *   #/artists/:id              artist
 *   #/playlists                playlists
 *   #/playlists/:id            playlist
 *   #/favorites                favorites
 *   #/history                  history
 *   #/recently-added           recently added
 *   #/settings                 settings
 */

export type LibraryTab = "albums" | "artists" | "songs" | "genres";

export type View =
  | { kind: "home" }
  | { kind: "search"; query: string }
  | { kind: "library"; tab: LibraryTab }
  | { kind: "album"; id: string }
  | { kind: "artist"; id: string }
  | { kind: "playlists" }
  | { kind: "playlist"; id: string }
  | { kind: "made-for-you"; mode?: string }
  | { kind: "favorites" }
  | { kind: "history" }
  | { kind: "recently-added" }
  | { kind: "settings" };

export const DEFAULT_VIEW: View = { kind: "home" };

/** Read the current view from `location.hash` the first time (during boot). */
export function getInitialView(): View {
  return parseHash(window.location.hash);
}

const LIBRARY_TABS: LibraryTab[] = ["albums", "artists", "songs", "genres"];

function isLibraryTab(s: string | undefined): s is LibraryTab {
  return !!s && (LIBRARY_TABS as string[]).includes(s);
}

/** Parse a `location.hash` string (e.g. `#/albums/abc?x=1`) into a View. */
export function parseHash(hash: string): View {
  const raw = hash.replace(/^#/, "").replace(/^\/?/, "/");
  const qIndex = raw.indexOf("?");
  const path = qIndex === -1 ? raw : raw.slice(0, qIndex);
  const params = new URLSearchParams(qIndex === -1 ? "" : raw.slice(qIndex + 1));
  const parts = path.split("/").filter(Boolean);

  switch (parts[0]) {
    case "search":
      return { kind: "search", query: params.get("q") ?? "" };
    case "library": {
      const tab = parts[1];
      return isLibraryTab(tab)
        ? { kind: "library", tab }
        : { kind: "library", tab: "albums" };
    }
    case "albums":
      return parts[1] ? { kind: "album", id: parts[1] } : { kind: "library", tab: "albums" };
    case "artists":
      return parts[1] ? { kind: "artist", id: parts[1] } : { kind: "library", tab: "artists" };
    case "playlists":
      return parts[1] ? { kind: "playlist", id: parts[1] } : { kind: "playlists" };
    case "made-for-you":
      return { kind: "made-for-you", mode: params.get("mode") ?? undefined };
    case "favorites":
      return { kind: "favorites" };
    case "history":
      return { kind: "history" };
    case "recently-added":
      return { kind: "recently-added" };
    case "settings":
      return { kind: "settings" };
    default:
      return DEFAULT_VIEW;
  }
}

/** Serialize a View back into a hash (without the leading `#`). */
export function viewToHash(view: View): string {
  switch (view.kind) {
    case "home":
      return "/";
    case "search":
      return `/search?q=${encodeURIComponent(view.query)}`;
    case "library":
      return `/library/${view.tab}`;
    case "album":
      return `/albums/${encodeURIComponent(view.id)}`;
    case "artist":
      return `/artists/${encodeURIComponent(view.id)}`;
    case "playlists":
      return "/playlists";
    case "playlist":
      return `/playlists/${encodeURIComponent(view.id)}`;
    case "made-for-you":
      return view.mode ? `/made-for-you?mode=${encodeURIComponent(view.mode)}` : "/made-for-you";
    case "favorites":
      return "/favorites";
    case "history":
      return "/history";
    case "recently-added":
      return "/recently-added";
    case "settings":
      return "/settings";
  }
}

/** True if `view` is "on" the given top-level screen (for sidebar state). */
export function viewIsOn(view: View, kind: View["kind"]): boolean {
  if (view.kind === kind) return true;
  if (kind === "library" && (view.kind === "album" || view.kind === "artist")) {
    return true;
  }
  return false;
}
