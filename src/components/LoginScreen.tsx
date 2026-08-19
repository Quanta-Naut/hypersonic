import { useState, type FormEvent } from "react";
import { MoonIcon, SunIcon } from "@/components/icons";
import { useApp } from "@/state/AppContext";

export function LoginScreen() {
  const { config, login, loginDemo, toggleTheme } = useApp();
  const [server, setServer] = useState(config?.navidromeBase ?? "");
  const [username, setUsername] = useState(config?.username ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login(server, username, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative flex flex-1 items-center justify-center overflow-hidden p-6">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-accent/10 blur-3xl"
      />

      <button
        type="button"
        onClick={toggleTheme}
        aria-label="Toggle theme"
        className="icon-btn absolute right-5 top-5"
      >
        {config?.theme === "dark" ? <SunIcon size={20} /> : <MoonIcon size={20} />}
      </button>

      <div className="relative w-full max-w-md">
        <div className="mb-8 flex items-baseline gap-3">
          <span className="text-xl leading-none text-accent">◆</span>
          <div>
            <h1 className="font-display text-3xl leading-none tracking-tight text-strong">
              HyperSonic
            </h1>
            <p className="mt-2 text-sm text-mute">
              A Subsonic client for your music library.
            </p>
          </div>
        </div>

        <form className="flex flex-col gap-6" onSubmit={submit}>
          <label className="block">
            <span className="label mb-1.5 block">Server</span>
            <input
              className="input"
              type="text"
              placeholder="https://music.example.com"
              value={server}
              onChange={(e) => setServer(e.target.value)}
              autoComplete="url"
              required
            />
          </label>

          <label className="block">
            <span className="label mb-1.5 block">Username</span>
            <input
              className="input"
              type="text"
              placeholder="admin"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
          </label>

          <label className="block">
            <span className="label mb-1.5 block">Password</span>
            <input
              className="input"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </label>

          {error && (
            <div className="-mt-2 text-sm text-red-400">{error}</div>
          )}

          <button type="submit" className="btn btn-primary mt-2" disabled={busy}>
            {busy ? "Connecting…" : "Connect"}
          </button>
        </form>

        <div className="my-7 flex items-center gap-3">
          <span className="h-px flex-1 bg-[rgb(var(--border))]" />
          <span className="label">or</span>
          <span className="h-px flex-1 bg-[rgb(var(--border))]" />
        </div>

        <button type="button" onClick={loginDemo} className="btn btn-ghost w-full">
          Explore with sample data
        </button>

        <p className="mt-8 text-xs leading-relaxed text-mute">
          Credentials are converted into a salted token and kept only in your
          browser. Leave the server empty to use the app&apos;s own origin.
        </p>
      </div>
    </div>
  );
}