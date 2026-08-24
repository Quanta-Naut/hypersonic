/**
 * InstallPrompt behavior:
 *  - Chrome/Android: captures beforeinstallprompt, shows our own card, calls
 *    prompt(), snoozes on "Not now".
 *  - Already installed (standalone): never shows.
 *  - iOS Safari: manual "Add to Home Screen" guide instead.
 */

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InstallPrompt } from "@/components/InstallPrompt";

// Test flags read by the matchMedia stub.
declare global {
  interface Window {
    __pwaStandalone?: boolean;
    __pwaMobile?: boolean;
  }
}

// The real module exports only the component; re-declare the shape here.
type DeferredEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function makeDeferredEvent(outcome: "accepted" | "dismissed"): DeferredEvent {
  const event = new Event("beforeinstallprompt") as DeferredEvent;
  Object.assign(event, {
    prompt: vi.fn().mockResolvedValue(undefined),
    userChoice: Promise.resolve({ outcome }),
  });
  return event;
}

function fireInstallPrompt(outcome: "accepted" | "dismissed" = "accepted") {
  const event = makeDeferredEvent(outcome);
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

describe("InstallPrompt", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    // jsdom lacks matchMedia — InstallPrompt guards with ?., but standalone /
    // pointer detection needs a controllable stub. Tests default to a mobile
    // device since the prompt is mobile-only.
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches:
          (query.includes("standalone") && window.__pwaStandalone === true) ||
          (query.includes("pointer: coarse") && window.__pwaMobile !== false),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    delete (window as unknown as { __pwaStandalone?: boolean }).__pwaStandalone;
    delete (window as unknown as { __pwaMobile?: boolean }).__pwaMobile;
    cleanup();
  });

  it("shows the install card after the settle delay and prompts on click", async () => {
    render(<InstallPrompt />);
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(screen.queryByRole("dialog", { name: "Install app" })).toBeNull();

    const event = fireInstallPrompt();
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByRole("dialog", { name: "Install app" })).toBeTruthy();

    // Back to real timers so waitFor can poll.
    vi.useRealTimers();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /install app/i }));
    });
    expect((event as DeferredEvent).prompt).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Install app" })).toBeNull(),
    );
  });

  it("snoozes for a week when dismissed", async () => {
    render(<InstallPrompt />);
    fireInstallPrompt("dismissed");
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    fireEvent.click(screen.getByRole("button", { name: /not now/i }));
    expect(screen.queryByRole("dialog", { name: "Install app" })).toBeNull();
    expect(Number(localStorage.getItem("hypersonic:install-snoozed"))).toBeGreaterThan(
      Date.now() - 60_000,
    );
  });

  it("never shows when running as an installed app", () => {
    (window as unknown as { __pwaStandalone?: boolean }).__pwaStandalone = true;
    render(<InstallPrompt />);
    fireInstallPrompt();
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.queryByRole("dialog", { name: "Install app" })).toBeNull();
  });

  it("never shows on desktop (fine pointer, desktop UA)", () => {
    const ua = Object.getOwnPropertyDescriptor(Navigator.prototype, "userAgent");
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      get: () =>
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
    });
    (window as unknown as { __pwaMobile?: boolean }).__pwaMobile = false;
    try {
      render(<InstallPrompt />);
      fireInstallPrompt();
      act(() => {
        vi.advanceTimersByTime(5000);
      });
      expect(screen.queryByRole("dialog", { name: "Install app" })).toBeNull();
    } finally {
      if (ua) Object.defineProperty(Navigator.prototype, "userAgent", ua);
    }
  });

  it("shows the Add-to-Home-Screen guide on iOS Safari", () => {
    const ua = Object.getOwnPropertyDescriptor(Navigator.prototype, "userAgent");
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1",
    });
    try {
      render(<InstallPrompt />);
      act(() => {
        vi.advanceTimersByTime(3000);
      });
      expect(screen.getByText(/add to home screen/i)).toBeTruthy();
    } finally {
      if (ua) Object.defineProperty(Navigator.prototype, "userAgent", ua);
    }
  });
});
