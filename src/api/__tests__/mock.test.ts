import { describe, expect, it } from "vitest";
import { createMockClient } from "@/api/mock";

describe("createMockClient (demo data)", () => {
  it("ping succeeds", async () => {
    await expect(createMockClient().ping()).resolves.toBe(true);
  });

  it("getAlbumList2 returns capped sorted lists", async () => {
    const client = createMockClient();
    const newest = await client.getAlbumList2("newest", 5);
    expect(newest.length).toBeLessThanOrEqual(5);
    const star = client.getAlbumList2("alphabeticalByName", 100);
    const names = (await star).map((a) => a.name);
    expect([...names].sort()).toEqual(names);
  });

  it("getAlbumList2 filters by genre", async () => {
    const client = createMockClient();
    const rock = await client.getAlbumList2("byGenre", 100, 0, "Rock");
    expect(rock.every((a) => a.genre === "Rock")).toBe(true);
  });

  it("getAlbum returns songs", async () => {
    const client = createMockClient();
    const album = await client.getAlbum("album-0");
    expect(album.id).toBe("album-0");
    expect(album.songs.length).toBeGreaterThan(0);
  });

  it("getArtist buckets by artistId", async () => {
    const client = createMockClient();
    const artist = await client.getArtist("artist-0");
    expect(artist.albums?.every((a) => a.artistId === "artist-0")).toBe(true);
  });

  it("search3 finds by name", async () => {
    const client = createMockClient();
    const res = await client.search3("neon", { albums: 20, artists: 20, songs: 20 });
    expect(
      res.artists?.some((a) => a.name.toLowerCase().includes("neon")),
    ).toBe(true);
    const none = await client.search3("zzzznope", {});
    expect(none.albums?.length ?? 0).toBe(0);
  });

  it("returns synced lyrics", async () => {
    const lyrics = (await createMockClient().getLyrics("Artist", "Song")) as {
      synced?: boolean;
      lines?: { start?: number; value: string }[];
    };
    expect(lyrics.synced).toBe(true);
    expect((lyrics.lines?.length ?? 0)).toBeGreaterThan(0);
  });

  it("manages playlists (create, reorder, delete)", async () => {
    const client = createMockClient();
    const first = await client.getRandomSongs(3);
    const created = await client.createPlaylist(
      "Test List",
      "by tests",
      first.map((s) => s.id),
    );
    expect((await client.getPlaylists()).some((p) => p.id === created.id)).toBe(true);
    expect((await client.getPlaylist(created.id)).songs).toHaveLength(3);

    const reversed = [...first.map((s) => s.id)].reverse();
    await client.reorderPlaylist(created.id, reversed);
    const after = (await client.getPlaylist(created.id)).songs ?? [];
    expect(after.map((s) => s.id)).toEqual(reversed);

    await client.updatePlaylist(created.id, { name: "Renamed" });
    expect((await client.getPlaylist(created.id)).name).toBe("Renamed");

    await client.deletePlaylist(created.id);
    expect((await client.getPlaylists()).some((p) => p.id === created.id)).toBe(false);
  });
});