import { useEffect, useRef, useState } from "react";
import { XIcon } from "@/components/icons";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const SNOOZE_KEY = "hypersonic:install-snoozed";
const SNOOZE_MS = 7 * 24 * 3600 * 1000;
/** Let the app settle before asking — instant popups feel like ads. */
const SHOW_DELAY_MS = 2500;

function isStandalone(): boolean {
  const standalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    // iOS Safari sets this only when launched from the home screen.
    (navigator as unknown as { standalone?: boolean }).standalone === true;
  return !!standalone;
}

function snoozed(): boolean {
  try {
    const ts = Number(localStorage.getItem(SNOOZE_KEY));
    return Number.isFinite(ts) && Date.now() - ts < SNOOZE_MS;
  } catch {
    return false;
  }
}

function isIos(): boolean {
  return (
    /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (/Macintosh/.test(navigator.platform || "") && "ontouchend" in document)
  );
}

/**
 * Mobile-only install offers. Touch-primary devices (phones/tablets via
 * `pointer: coarse`) or mobile user agents qualify; desktop browsers get
 * no popup — installing there is rare and the popup just feels spammy.
 */
function isMobileDevice(): boolean {
  const coarse = window.matchMedia?.("(pointer: coarse)").matches ?? false;
  return (
    coarse ||
    /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent)
  );
}

/**
 * Custom install prompt. Chrome/Android fire `beforeinstallprompt`, which we
 * capture and re-present as our own card (the native infobar can't be
 * styled). iOS Safari never fires it, so there's an explicit
 * "Share → Add to Home Screen" guide instead. Both respect a 7-day snooze
 * and never appear once running as an installed app.
 */
export function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [showChrome, setShowChrome] = useState(false);
  const [showIos, setShowIos] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    // Desktop never sees the offer (still captures the event so the browser's
    // own UI stays suppressed and nothing double-prompts).
    if (isStandalone() || !isMobileDevice()) return;

    const onPromptAvailable = (e: Event) => {
      e.preventDefault();
      setDeferred(e as BeforeInstallPromptEvent);
      scheduleShow("chrome");
    };
    const onInstalled = () => {
      setShowChrome(false);
      setShowIos(false);
      setDeferred(null);
    };
    window.addEventListener("beforeinstallprompt", onPromptAvailable);
    window.addEventListener("appinstalled", onInstalled);

    // iOS Safari: no beforeinstallprompt — offer the manual flow instead,
    // but only in real Safari (not when already home-screen installed).
    if (!deferred && isIos() && !snoozed()) scheduleShow("ios");

    function scheduleShow(kind: "chrome" | "ios") {
      if (timerRef.current !== null) return;
      timerRef.current = window.setTimeout(() => {
        if (isStandalone() || !isMobileDevice()) return;
        if (kind === "chrome") setShowChrome(true);
        else setShowIos(true);
      }, SHOW_DELAY_MS);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", onPromptAvailable);
      window.removeEventListener("appinstalled", onInstalled);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dismiss = (snooze: boolean) => {
    setShowChrome(false);
    setShowIos(false);
    if (snooze) {
      try {
        localStorage.setItem(SNOOZE_KEY, String(Date.now()));
      } catch {
        // storage unavailable — just don't nag again this session
      }
    }
  };

  const install = async () => {
    if (!deferred) return;
    try {
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      dismiss(outcome === "dismissed");
    } catch {
      dismiss(false);
    }
  };

  if (!showChrome && !showIos) return null;

  return (
    <div
      role="dialog"
      aria-label="Install app"
      className="pop-in fixed inset-x-3 bottom-[calc(8.75rem+env(safe-area-inset-bottom))] z-[55] overflow-hidden rounded-xl border border-edge bg-card shadow-2xl sm:inset-x-auto sm:right-4 sm:bottom-[calc(6rem+env(safe-area-inset-bottom))] sm:w-88"
    >
      <button
        type="button"
        aria-label="Dismiss install prompt"
        onClick={() => dismiss(true)}
        className="icon-btn absolute right-1.5 top-1.5 text-mute hover:text-strong"
      >
        <XIcon size={15} />
      </button>
      <div className="flex items-start gap-3 p-4 pr-10">
        <img src="/icon-192.png" alt="" width={44} height={44} className="shrink-0 rounded-lg" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-strong">Install HyperSonic</p>
          {showChrome ? (
            <>
              <p className="mt-0.5 text-xs leading-relaxed text-mute">
                Add it to your home screen for fullscreen playback, faster starts and offline-aware
                browsing.
              </p>
              <div className="mt-3 flex items-center gap-2">
                <button type="button" onClick={() => void install()} className="btn btn-primary h-8 px-3 text-xs">
                  Install app
                </button>
                <button type="button" onClick={() => dismiss(true)} className="btn btn-ghost h-8 px-2.5 text-xs">
                  Not now
                </button>
              </div>
            </>
          ) : (
            <>
              <ol className="mt-1 space-y-1 text-xs leading-relaxed text-mute">
                <li>
                  1. Tap the <span className="font-semibold text-strong">Share</span> button in Safari&rsquo;s toolbar
                </li>
                <li>
                  2. Choose <span className="font-semibold text-strong">Add to Home Screen</span>
                </li>
              </ol>
              <div className="mt-3">
                <button type="button" onClick={() => dismiss(true)} className="btn btn-ghost h-8 px-2.5 text-xs">
                  Got it
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
