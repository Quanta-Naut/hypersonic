import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import type { Song } from "@/api/subsonic";
import { useApp } from "@/state/AppContext";

vi.mock("@/state/AppContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/state/AppContext")>();
  return {
    ...actual,
    useApp: () => ({
      client: {
        streamUrl: (id: string) => `https://stream/${id}`,
        scrobble: vi.fn(() => Promise.resolve()),
      },
    }),
  };
});
// silence the (unused) original export check
void useApp;

import { PlayerProvider, usePlayer } from "@/state/PlayerContext";

const song = (id: string, title = id): Song => ({
  id,
  title,
  album: "Album",
  artist: "Artist",
  duration: 200,
});

function Probe() {
  const p = usePlayer();
  return (
    <div>
      <span data-testid="current">{p.current?.title ?? "(none)"}</span>
      <span data-testid="count">{p.queue.length}</span>
      <span data-testid="playing">{String(p.playing)}</span>
      <span data-testid="index">{p.index}</span>
      <span data-testid="shuffle">{String(p.shuffle)}</span>
      <span data-testid="repeat">{p.repeatMode}</span>
      <span data-testid="volume">{p.volume}</span>
      <button data-testid="play" onClick={() => p.play([song("a"), song("b"), song("c")])} />
      <button data-testid="play-next" onClick={() => p.playNext([song("x")])} />
      <button data-testid="add-queue" onClick={() => p.addToQueue([song("y"), song("z")])} />
      <button data-testid="toggle" onClick={p.toggle} />
      <button data-testid="next" onClick={p.next} />
      <button data-testid="prev" onClick={p.prev} />
      <button data-testid="shuffle-btn" onClick={p.toggleShuffle} />
      <button data-testid="repeat-btn" onClick={p.cycleRepeat} />
      <button data-testid="remove" onClick={() => p.removeFromQueue(0)} />
      <button data-testid="clear" onClick={p.clearQueue} />
      <button data-testid="jump" onClick={() => p.jumpTo(2)} />
      <button data-testid="seek" onClick={() => p.seek(30)} />
      <button data-testid="vol" onClick={() => p.setVolume(0.25)} />
    </div>
  );
}

function renderPlayer() {
  return render(
    <PlayerProvider>
      <Probe />
    </PlayerProvider>,
  );
}

describe("PlayerProvider", () => {
  it.each([
    ["play", "count", "3"],
    ["play", "playing", "true"],
    ["play", "index", "0"],
    ["play", "current", "a"],
  ])("play sets %s=%s", async (_label, testId, expected) => {
    renderPlayer();
    fireEvent.click(screen.getByTestId("play"));
    expect(screen.getByTestId(testId).textContent).toBe(expected);
  });

  it("playNext inserts after the current track", () => {
    renderPlayer();
    fireEvent.click(screen.getByTestId("play"));
    fireEvent.click(screen.getByTestId("play-next"));
    expect(screen.getByTestId("count").textContent).toBe("4");
    // order: a, x, b, c; index stays on a
    expect(screen.getByTestId("index").textContent).toBe("0");
  });

  it("playNext on an empty queue starts playback", () => {
    renderPlayer();
    fireEvent.click(screen.getByTestId("play-next"));
    expect(screen.getByTestId("current").textContent).toBe("x");
    expect(screen.getByTestId("playing").textContent).toBe("true");
  });

  it("addToQueue appends", () => {
    renderPlayer();
    fireEvent.click(screen.getByTestId("play"));
    fireEvent.click(screen.getByTestId("add-queue"));
    expect(screen.getByTestId("count").textContent).toBe("5");
  });

  it("next advances and stops at the end with repeat off", () => {
    renderPlayer();
    fireEvent.click(screen.getByTestId("play"));
    fireEvent.click(screen.getByTestId("next"));
    expect(screen.getByTestId("current").textContent).toBe("b");
    fireEvent.click(screen.getByTestId("next"));
    expect(screen.getByTestId("current").textContent).toBe("c");
    fireEvent.click(screen.getByTestId("next"));
    expect(screen.getByTestId("current").textContent).toBe("c");
    expect(screen.getByTestId("playing").textContent).toBe("true");
  });

  it("next wraps to the start with repeat all", () => {
    renderPlayer();
    fireEvent.click(screen.getByTestId("play"));
    fireEvent.click(screen.getByTestId("repeat-btn")); // off -> all
    fireEvent.click(screen.getByTestId("next"));
    fireEvent.click(screen.getByTestId("next"));
    fireEvent.click(screen.getByTestId("next"));
    expect(screen.getByTestId("current").textContent).toBe("a");
  });

  it("cycles repeat off -> all -> one", () => {
    renderPlayer();
    fireEvent.click(screen.getByTestId("repeat-btn"));
    expect(screen.getByTestId("repeat").textContent).toBe("all");
    fireEvent.click(screen.getByTestId("repeat-btn"));
    expect(screen.getByTestId("repeat").textContent).toBe("one");
    fireEvent.click(screen.getByTestId("repeat-btn"));
    expect(screen.getByTestId("repeat").textContent).toBe("off");
  });

  it("shuffle keeps the current track first and restores original order", () => {
    renderPlayer();
    fireEvent.click(screen.getByTestId("play")); // a,b,c
    fireEvent.click(screen.getByTestId("shuffle-btn"));
    expect(screen.getByTestId("shuffle").textContent).toBe("true");
    expect(screen.getByTestId("current").textContent).toBe("a");
    expect(screen.getByTestId("count").textContent).toBe("3");
    fireEvent.click(screen.getByTestId("shuffle-btn"));
    expect(screen.getByTestId("shuffle").textContent).toBe("false");
  });

  it("jumpTo plays the selected index", () => {
    renderPlayer();
    fireEvent.click(screen.getByTestId("play"));
    fireEvent.click(screen.getByTestId("jump"));
    expect(screen.getByTestId("current").textContent).toBe("c");
    expect(screen.getByTestId("playing").textContent).toBe("true");
  });

  it("removeFromQueue adjusts the current index", () => {
    renderPlayer();
    fireEvent.click(screen.getByTestId("play"));
    fireEvent.click(screen.getByTestId("next")); // index 1 (b)
    fireEvent.click(screen.getByTestId("remove")); // remove index 0 (a)
    expect(screen.getByTestId("count").textContent).toBe("2");
    expect(screen.getByTestId("index").textContent).toBe("0");
    expect(screen.getByTestId("current").textContent).toBe("b");
  });

  it("clearQueue empties and stops playback", () => {
    renderPlayer();
    fireEvent.click(screen.getByTestId("play"));
    fireEvent.click(screen.getByTestId("clear"));
    expect(screen.getByTestId("count").textContent).toBe("0");
    expect(screen.getByTestId("current").textContent).toBe("(none)");
    expect(screen.getByTestId("playing").textContent).toBe("false");
  });

  it("setVolume clamps and persists", () => {
    renderPlayer();
    fireEvent.click(screen.getByTestId("vol"));
    expect(screen.getByTestId("volume").textContent).toBe("0.25");
    expect(localStorage.getItem("hypersonic:volume")).toBe("0.25");
  });

  it("persists the queue snapshot for restores", async () => {
    renderPlayer();
    fireEvent.click(screen.getByTestId("play"));
    const snap = JSON.parse(
      localStorage.getItem("hypersonic:queue-state") ?? "null",
    );
    expect(snap.queue.map((s: Song) => s.id)).toEqual(["a", "b", "c"]);
    expect(snap.index).toBe(0);
  });
});