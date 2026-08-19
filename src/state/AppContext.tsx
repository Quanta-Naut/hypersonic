import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { SubsonicClient } from "@/api/subsonic";
import { createMockClient } from "@/api/mock";
import {
  authParams,
  clearConfig,
  loadConfig,
  saveConfig,
  DEFAULT_CONFIG,
  type SessionConfig,
} from "@/config";
import { generateSalt, generateToken } from "@/lib/crypto";
import { getInitialView } from "@/lib/router";
import { parseHash, viewToHash, type View } from "@/lib/router";

export type { View } from "@/lib/router";

interface AppContextValue {
  /** True while the persisted session is being re-validated on boot. */
  checking: boolean;
  config: SessionConfig | null;
  client: SubsonicClient | null;
  view: View;
  /** True only while a demo (mock) client is active. */
  demo: boolean;
  /** True when the server most recently answered a ping. */
  online: boolean;
  navigate: (view: View) => void;
  login: (server: string, username: string, password: string) => Promise<void>;
  loginDemo: () => void;
  logout: () => void;
  toggleTheme: () => void;
  /** Merge a partial patch into the active session config. */
  updateConfig: (patch: Partial<SessionConfig>) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const DEMO_CONFIG: SessionConfig = {
  navidromeBase: "",
  username: "demo",
  token: "demo-token",
  salt: "demo",
  theme: "dark",
  accent: DEFAULT_CONFIG.accent,
  density: DEFAULT_CONFIG.density,
};

function normalizeBase(raw: string): string {
  const s = raw.trim().replace(/\/+$/, "");
  if (!s) return "";
  return /^https?:\/\//i.test(s) ? s : `http://${s}`;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [checking, setChecking] = useState(true);
  const [config, setConfig] = useState<SessionConfig | null>(null);
  const [client, setClient] = useState<SubsonicClient | null>(null);
  const [demo, setDemo] = useState(false);
  const [view, setView] = useState<View>(getInitialView);
  const [online, setOnline] = useState(true);

  // Restore a persisted session on boot; drop it if the server rejects it.
  useEffect(() => {
    const cfg = loadConfig();
    if (cfg.username && cfg.token && cfg.salt) {
      const c = new SubsonicClient(
        cfg.navidromeBase,
        authParams(cfg.token, cfg.salt, cfg.username),
      );
      c.ping()
        .then((ok) => {
          if (ok) {
            setConfig(cfg);
            setClient(c);
          } else {
            clearConfig();
          }
        })
        .finally(() => setChecking(false));
    } else {
      setChecking(false);
    }
  }, []);

  // Derive the current view from the URL hash.
  useEffect(() => {
    const onHash = () => setView(parseHash(window.location.hash));
    onHash();
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  // Keep <html data-theme> in sync with the config (resolving "system").
  useEffect(() => {
    const theme = config?.theme ?? "dark";
    const resolved =
      theme === "system"
        ? window.matchMedia("(prefers-color-scheme: light)").matches
          ? "light"
          : "dark"
        : theme;
    document.documentElement.dataset.theme = resolved;
    document.documentElement.style.colorScheme = resolved;
    document.documentElement.dataset.density = config?.density ?? "comfortable";
    document.documentElement.style.setProperty(
      "--color-accent",
      config?.accent ?? "#b8ff4a",
    );
  }, [config?.theme, config?.accent, config?.density]);

  // Poll the server so the connection indicator stays honest.
  useEffect(() => {
    if (!client) return;
    setOnline(true);
    let cancelled = false;
    const check = () =>
      client.ping().then((ok) => {
        if (!cancelled) setOnline(ok);
      });
    check();
    const id = window.setInterval(check, 45_000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [client]);

  const navigate = useCallback((v: View) => {
    const target = viewToHash(v);
    if (window.location.hash === `#${target}`) {
      setView(v);
    } else {
      window.location.hash = target;
    }
  }, []);

  const login = useCallback(
    async (server: string, username: string, password: string) => {
      const base = normalizeBase(server);
      const salt = generateSalt();
      const token = await generateToken(password, salt);
      const c = new SubsonicClient(base, authParams(token, salt, username));
      const ok = await c.ping();
      if (!ok) {
        throw new Error("Cannot reach server, or credentials are invalid.");
      }
      const prev = loadConfig();
      const cfg: SessionConfig = {
        navidromeBase: base,
        username,
        token,
        salt,
        theme: prev.theme,
        accent: prev.accent,
        density: prev.density,
      };
      saveConfig(cfg);
      setConfig(cfg);
      setClient(c);
      navigate({ kind: "home" });
    },
    [navigate],
  );

  const loginDemo = useCallback(() => {
    setConfig({ ...DEMO_CONFIG, theme: loadConfig().theme });
    setClient(createMockClient());
    setDemo(true);
    navigate({ kind: "home" });
  }, [navigate]);

  const logout = useCallback(() => {
    if (!demo) clearConfig();
    setConfig(null);
    setClient(null);
    setDemo(false);
    navigate({ kind: "home" });
  }, [demo, navigate]);

  const toggleTheme = useCallback(() => {
    setConfig((cfg) => {
      if (!cfg) return cfg;
      const next: SessionConfig = {
        ...cfg,
        theme: cfg.theme === "dark" ? "light" : "dark",
      };
      if (!demo) saveConfig(next);
      return next;
    });
  }, [demo]);

  const updateConfig = useCallback(
    (patch: Partial<SessionConfig>) => {
      setConfig((cfg) => {
        if (!cfg) return cfg;
        const next: SessionConfig = { ...cfg, ...patch };
        if (!demo) saveConfig(next);
        return next;
      });
    },
    [demo],
  );

  return (
    <AppContext.Provider
      value={{
        checking,
        config,
        client,
        view,
        demo,
        online,
        navigate,
        login,
        loginDemo,
        logout,
        toggleTheme,
        updateConfig,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}