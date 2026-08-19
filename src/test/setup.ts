import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

// jsdom does not implement HTMLMediaElement playback; stub the surface the
// player touches so PlayerProvider behaves like a real browser.
Object.defineProperty(HTMLMediaElement.prototype, "play", {
  configurable: true,
  value: vi.fn(() => Promise.resolve()),
});
Object.defineProperty(HTMLMediaElement.prototype, "pause", {
  configurable: true,
  value: vi.fn(),
});
Object.defineProperty(HTMLMediaElement.prototype, "load", {
  configurable: true,
  value: vi.fn(),
});

// jsdom's media elements have stub/no-op getters; expose plain writable
// properties so the player can seek, track duration and volume.
for (const prop of ["currentTime", "duration"] as const) {
  Object.defineProperty(HTMLMediaElement.prototype, prop, {
    configurable: true,
    value: 0,
    writable: true,
  });
}
for (const prop of ["volume", "muted"] as const) {
  Object.defineProperty(HTMLMediaElement.prototype, prop, {
    configurable: true,
    value: prop === "muted" ? false : 1,
    writable: true,
  });
}

afterEach(() => {
  cleanup();
  localStorage.clear();
});