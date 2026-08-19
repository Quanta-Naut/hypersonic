import { describe, expect, it } from "vitest";
import { createMockClient } from "@/api/mock";
import { saveMadeForYouPlaylist } from "@/lib/recs/useMadeForYou";

describe("saveMadeForYouPlaylist", () => {
  it("creates a playlist when none named 'Made for you' exists", async () => {
    const client = createMockClient();
    const pool = await client.getRandomSongs(4);
    const created = await saveMadeForYouPlaylist(client, pool);
    expect(created.name).toBe("Made for you");

    const lists = await client.getPlaylists();
    expect(lists.filter((p) => p.name === "Made for you")).toHaveLength(1);
  });

  it("updates the existing 'Made for you' playlist instead of duplicating it", async () => {
    const client = createMockClient();
    const pool = await client.getRandomSongs(4);
    await saveMadeForYouPlaylist(client, pool);

    const updated = await saveMadeForYouPlaylist(client, [pool[0]]);
    const lists = await client.getPlaylists();
    const madeForYou = lists.filter((p) => p.name === "Made for you");
    expect(madeForYou).toHaveLength(1);
    expect(updated.id).toBe(madeForYou[0].id);

    const detail = await client.getPlaylist(madeForYou[0].id);
    expect((detail.songs ?? []).map((s) => s.id)).toEqual([pool[0].id]);
  });

  it("keeps a single 'Made for you' playlist across repeated saves", async () => {
    const client = createMockClient();
    const pool = await client.getRandomSongs(4);
    await saveMadeForYouPlaylist(client, pool);
    await saveMadeForYouPlaylist(client, pool);
    await saveMadeForYouPlaylist(client, pool);

    const lists = await client.getPlaylists();
    expect(lists.filter((p) => p.name === "Made for you")).toHaveLength(1);
  });
});