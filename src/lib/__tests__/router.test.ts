import { describe, expect, it } from "vitest";
import { parseHash, viewIsOn, viewToHash, DEFAULT_VIEW } from "@/lib/router";

describe("parseHash", () => {
  it("defaults to home", () => {
    expect(parseHash("")).toEqual(DEFAULT_VIEW);
    expect(parseHash("#/")).toEqual(DEFAULT_VIEW);
    expect(parseHash("#/nonsense")).toEqual(DEFAULT_VIEW);
  });

  it("parses search with query", () => {
    expect(parseHash("#/search?q=daft+punk")).toEqual({
      kind: "search",
      query: "daft punk",
    });
    expect(parseHash("#/search")).toEqual({ kind: "search", query: "" });
  });

  it("parses library tabs", () => {
    expect(parseHash("#/library/songs")).toEqual({ kind: "library", tab: "songs" });
    expect(parseHash("#/library/unknown")).toEqual({ kind: "library", tab: "albums" });
    expect(parseHash("#/albums")).toEqual({ kind: "library", tab: "albums" });
  });

  it("parses detail pages", () => {
    expect(parseHash("#/albums/abc")).toEqual({ kind: "album", id: "abc" });
    expect(parseHash("#/artists/xyz")).toEqual({ kind: "artist", id: "xyz" });
    expect(parseHash("#/playlists/pl-1")).toEqual({ kind: "playlist", id: "pl-1" });
  });

  it("parses static routes", () => {
    expect(parseHash("#/playlists")).toEqual({ kind: "playlists" });
    expect(parseHash("#/favorites")).toEqual({ kind: "favorites" });
    expect(parseHash("#/history")).toEqual({ kind: "history" });
    expect(parseHash("#/recently-added")).toEqual({ kind: "recently-added" });
    expect(parseHash("#/made-for-you")).toEqual({ kind: "made-for-you" });
    expect(parseHash("#/settings")).toEqual({ kind: "settings" });
  });
});

describe("viewToHash", () => {
  it("round-trips detail pages", () => {
    expect(viewToHash({ kind: "album", id: "a b" })).toBe("/albums/a%20b");
    expect(viewToHash({ kind: "artist", id: "x" })).toBe("/artists/x");
    expect(viewToHash({ kind: "playlist", id: "p" })).toBe("/playlists/p");
    expect(viewToHash({ kind: "made-for-you" })).toBe("/made-for-you");
  });

  it("round-trips search queries", () => {
    expect(viewToHash({ kind: "search", query: "hello world" })).toBe(
      "/search?q=hello%20world",
    );
    // parse then serialize restores the same canonical hash
    const v = parseHash("#/search?q=a+b");
    expect(viewToHash(v)).toBe("/search?q=a%20b");
  });
});

describe("viewIsOn", () => {
  it("matches the same kind", () => {
    expect(viewIsOn({ kind: "home" }, "home")).toBe(true);
    expect(viewIsOn({ kind: "home" }, "search")).toBe(false);
  });

  it("treats album/artist pages as inside the library", () => {
    expect(viewIsOn({ kind: "album", id: "a" }, "library")).toBe(true);
    expect(viewIsOn({ kind: "artist", id: "b" }, "library")).toBe(true);
  });
});