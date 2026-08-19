import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchExternalLyrics, parseLrc } from "@/lib/lyrics";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
  vi.restoreAllMocks();
});

function mockFetchMap(map: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      for (const [pattern, body] of Object.entries(map)) {
        if (url.includes(pattern)) {
          if (body === null) return { ok: false, status: 404, json: async () => null } as Response;
          return {
            ok: true,
            status: 200,
            json: async () => body,
          } as unknown as Response;
        }
      }
      return { ok: false, status: 404, json: async () => null } as Response;
    }),
  );
}

describe("parseLrc", () => {
  it("parses simple timestamps", () => {
    const lines = parseLrc("[00:35.66] Look at the stars\n[01:02.03] And everything you do");
    expect(lines).toEqual([
      { start: 35660, value: "Look at the stars" },
      { start: 62030, value: "And everything you do" },
    ]);
  });

  it("handles mm:ss:xx and mm:ss.xx fractional formats", () => {
    const lines = parseLrc("[01:02:10] hello\n[00:05:5] world");
    expect(lines[0].start).toBe(5500);
    expect(lines[1].start).toBe(62100);
  });

  it("expands multiple timestamps on one line", () => {
    const lines = parseLrc("[00:01.00][00:02.00] hello");
    expect(lines).toEqual([
      { start: 1000, value: "hello" },
      { start: 2000, value: "hello" },
    ]);
  });

  it("sorts output by timestamp", () => {
    const lines = parseLrc("[00:30.00] b\n[00:10.00] a");
    expect(lines.map((l) => l.value)).toEqual(["a", "b"]);
  });

  it("ignores lines without timestamps or empty text", () => {
    const lines = parseLrc("not a timestamp\n[00:01.00]\n[00:02.00] real");
    expect(lines).toEqual([{ start: 2000, value: "real" }]);
  });
});

describe("fetchExternalLyrics", () => {
  it("falls back to LRCLIB search when exact match 404s (duration mismatch)", async () => {
    mockFetchMap({
      "/api/get": null,
      "/api/search": [
        {
          artistName: "Enya",
          trackName: "Orinoco Flow",
          duration: 208,
          syncedLyrics: "[00:17.02] Let me sail\n[00:21.00] Let me sail",
        },
      ],
    });
    const lyrics = await fetchExternalLyrics("Enya", "Orinoco Flow", undefined, 225);
    expect(lyrics).not.toBeNull();
    expect(lyrics?.synced).toBe(true);
    expect(lyrics?.lines?.length).toBe(2);
  });

  it("prefers synced lyrics over plain lyrics from ovh", async () => {
    mockFetchMap({
      "/api/get": null,
      "/api/search": null,
      "/api.lyrics.ovh": { lyrics: "Let me sail, let me sail" },
    });
    const lyrics = await fetchExternalLyrics("Dido", "White Flag");
    expect(lyrics?.synced).toBe(false);
    expect(lyrics?.value).toContain("sail");
  });

  it("rejects search hits with poor artist/title similarity", async () => {
    mockFetchMap({
      "/api/get": null,
      "/api/search": [
        { artistName: "Some Other Band", trackName: "Completely Different", syncedLyrics: "[00:01.00] nope" },
      ],
    });
    const lyrics = await fetchExternalLyrics("Coldplay", "Viva La Vida");
    expect(lyrics).toBeNull();
  });

  it("returns null when all sources miss", async () => {
    mockFetchMap({});
    const lyrics = await fetchExternalLyrics("Nobody", "Nowhere");
    expect(lyrics).toBeNull();
  });
});
