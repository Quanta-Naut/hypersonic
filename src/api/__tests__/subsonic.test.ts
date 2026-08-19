import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SubsonicClient } from "@/api/subsonic";
import { authParams } from "@/config";

function okResponse(payload: unknown): Response {
  return new Response(JSON.stringify({ "subsonic-response": payload }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

const client = () =>
  new SubsonicClient("https://music.example", authParams("tok", "salt", "alice"));

const okPayload = (methodKey: string, value: unknown) => ({
  status: "ok" as const,
  version: "1.16.0",
  type: "music" as const,
  [methodKey]: value,
});

describe("SubsonicClient", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it("builds API URLs with auth and extra params", () => {
    const url = client().url("getAlbumList2", { type: "newest", size: "12" });
    const u = new URL(url);
    expect(u.origin + u.pathname).toBe("https://music.example/rest/getAlbumList2");
    expect(u.searchParams.get("u")).toBe("alice");
    expect(u.searchParams.get("t")).toBe("tok");
    expect(u.searchParams.get("s")).toBe("salt");
    expect(u.searchParams.get("f")).toBe("json");
    expect(u.searchParams.get("c")).toBe("hypersonic");
    expect(u.searchParams.get("type")).toBe("newest");
    expect(u.searchParams.get("size")).toBe("12");
  });

  it("ping returns true on ok", async () => {
    fetchMock.mockResolvedValueOnce(okResponse(okPayload("ping", {})));
    await expect(client().ping()).resolves.toBe(true);
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain("/rest/ping?");
  });

  it("ping returns false on failure", async () => {
    fetchMock.mockResolvedValueOnce(
      okResponse({
        status: "failed",
        version: "1.16.0",
        type: "music",
        error: { code: 40, message: "Wrong username or password." },
      }),
    );
    await expect(client().ping()).resolves.toBe(false);
  });

  it("parses getAlbumList2", async () => {
    fetchMock.mockResolvedValueOnce(
      okResponse(okPayload("albumList2", { album: [{ id: "a1", name: "Glass" }] })),
    );
    const albums = await client().getAlbumList2("newest", 4);
    expect(albums).toEqual([{ id: "a1", name: "Glass" }]);
  });

  it("passes genre through to getAlbumList2", async () => {
    fetchMock.mockResolvedValueOnce(okResponse(okPayload("albumList2", {})));
    await client().getAlbumList2("byGenre", 20, 0, "Rock");
    const url = fetchMock.mock.calls[0][0] as string;
    expect(new URL(url).searchParams.get("genre")).toBe("Rock");
  });

  it("runs search3 with counts", async () => {
    fetchMock.mockResolvedValueOnce(
      okResponse(
        okPayload("searchResult3", { song: [{ id: "s1", title: "T" }] }),
      ),
    );
    const res = await client().search3("daft", { songs: 10, albums: 5, artists: 5 });
    const url = fetchMock.mock.calls[0][0] as string;
    const p = new URL(url).searchParams;
    expect(p.get("query")).toBe("daft");
    expect(p.get("songCount")).toBe("10");
    expect(res.songs).toHaveLength(1);
  });

  it("calls scrobble with correct submission flag", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(okResponse(okPayload("scrobble", {}))),
    );
    await client().scrobble("id9", true);
    await client().scrobble("id9", false);
    const first = new URL(fetchMock.mock.calls[0][0] as string).searchParams;
    const second = new URL(fetchMock.mock.calls[1][0] as string).searchParams;
    expect(first.get("submission")).toBe("true");
    expect(second.get("submission")).toBe("false");
  });

  it("parses getGenres tolerating the Navidrome value field", async () => {
    fetchMock.mockResolvedValueOnce(
      okResponse(
        okPayload("genres", {
          genre: [
            { songCount: 12, albumCount: 2, value: "Rock" },
            { songCount: 4, albumCount: 1, name: "Ambient" },
            { songCount: 0, albumCount: 0 },
          ],
        }),
      ),
    );
    const genres = await client().getGenres();
    expect(genres).toEqual([
      { name: "Rock", albumCount: 2, songCount: 12 },
      { name: "Ambient", albumCount: 1, songCount: 4 },
    ]);
  });

  it("stars and unstars with joined ids", async () => {
    fetchMock.mockImplementation(() =>
      Promise.resolve(okResponse(okPayload("star", {}))),
    );
    await client().star(["a", "b"]);
    await client().unstar(["a", "b"]);
    expect(
      new URL(fetchMock.mock.calls[0][0] as string).searchParams.get("id"),
    ).toBe("a,b");
    expect(fetchMock.mock.calls[1][0]).toContain("/rest/unstar?");
  });

  it("throws a typed SubsonicError with the server error code", async () => {
    fetchMock.mockResolvedValueOnce(
      okResponse({
        status: "failed",
        version: "1.16.0",
        type: "music",
        error: { code: 70, message: "Not found." },
      }),
    );
    const err = await client()
      .getAlbum("nope")
      .then(() => null)
      .catch((e) => e as { code?: number; subsonicMessage?: string });
    expect(err?.code).toBe(70);
    expect(err?.subsonicMessage).toMatch(/not found/i);
  });

  it("maps network failures to code -1", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const err = await client()
      .getPlaylists()
      .then(() => null)
      .catch((e) => e as { code?: number });
    expect(err?.code).toBe(-1);
  });

  it("throws on a malformed response body", async () => {
    fetchMock.mockResolvedValueOnce(new Response("not json", { status: 200 }));
    const err = await client()
      .getPlaylists()
      .then(() => null)
      .catch((e) => e as { code?: number; message?: string });
    expect(err?.message).toContain("malformed");
  });
});