import { useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ACCENTS } from "@/config";
import { clearHistory } from "@/lib/history";
import { clearRecsModel } from "@/engine";
import {
  loadInterfacePrefs,
  saveInterfacePrefs,
  type InterfacePrefs,
} from "@/lib/settings";
import { SHORTCUTS } from "@/lib/shortcuts";
import { useApp } from "@/state/AppContext";
import { usePlayer } from "@/state/PlayerContext";
import { useToast } from "@/state/ToastContext";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="card p-5">
      <h2 className="label mb-4">{title}</h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function Row({ label, hint, control }: { label: string; hint?: string; control: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="min-w-0">
        <div className="text-sm font-medium text-strong">{label}</div>
        {hint && <div className="mt-0.5 text-xs text-mute">{hint}</div>}
      </div>
      <div className="shrink-0">{control}</div>
    </div>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex rounded-lg border border-edge bg-surface p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`rounded-md px-3 py-1 text-xs font-medium transition ${
            value === o.value ? "bg-card text-strong shadow" : "text-mute hover:text-strong"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 rounded-full transition ${
        checked ? "bg-accent" : "bg-[rgb(var(--border)_/_0.2)]"
      }`}
    >
      <span
        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
          checked ? "left-4.5" : "left-0.5"
        }`}
      />
    </button>
  );
}

export function SettingsView() {
  const { config, client, online, logout, updateConfig } = useApp();
  const { setVolume } = usePlayer();
  const { toast } = useToast();
  const [prefs, setPrefs] = useState<InterfacePrefs>(() => loadInterfacePrefs());
  const [confirmingCache, setConfirmingCache] = useState(false);

  if (!config) return null;

  const updatePrefs = (patch: Partial<InterfacePrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    saveInterfacePrefs(next);
  };

  const clearCache = () => {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith("hypersonic:"))
        .forEach((k) => localStorage.removeItem(k));
    } catch {
      // ignore quota errors
    }
    toast("Cached data cleared", "success");
    setConfirmingCache(false);
    window.location.reload();
  };

  return (
    <div className="mx-auto max-w-2xl p-6 pb-12">
      <h1 className="page-title">Settings</h1>

      <div className="mt-8 space-y-6">
        <Section title="Account">
          <Row label="Username" control={<span className="text-sm text-strong">{config.username}</span>} />
          <Row
            label="Server"
            hint={config.navidromeBase || "Same origin"}
            control={<span className="max-w-[16rem] truncate text-sm text-mute">{client?.base ?? ""}</span>}
          />
          <Row
            label="Connection"
            control={
              <span className={`text-xs font-medium ${online ? "text-success" : "text-error"}`}>
                {online ? "Connected" : "Offline"}
              </span>
            }
          />
          <button type="button" className="btn btn-ghost" onClick={logout}>
            Sign out
          </button>
        </Section>

        <Section title="Appearance">
          <Row
            label="Theme"
            control={
              <Segmented
                value={config.theme}
                options={[
                  { value: "dark", label: "Dark" },
                  { value: "light", label: "Light" },
                  { value: "system", label: "System" },
                ]}
                onChange={(theme) => updateConfig({ theme })}
              />
            }
          />
          <Row
            label="Accent color"
            hint="Used for playback, selection and primary actions."
            control={
              <div className="flex gap-2">
                {ACCENTS.map((a) => (
                  <button
                    key={a.value}
                    type="button"
                    aria-label={a.name}
                    title={a.name}
                    onClick={() => updateConfig({ accent: a.value })}
                    className={`h-7 w-7 rounded-full border-2 transition ${
                      config.accent === a.value
                        ? "border-strong"
                        : "border-transparent hover:scale-110"
                    }`}
                    style={{ background: a.value }}
                  />
                ))}
              </div>
            }
          />
          <Row
            label="Density"
            hint="Compact mode fits more content on screen."
            control={
              <Segmented
                value={config.density}
                options={[
                  { value: "comfortable", label: "Comfortable" },
                  { value: "compact", label: "Compact" },
                ]}
                onChange={(density) => updateConfig({ density })}
              />
            }
          />
        </Section>

        <Section title="Interface">
          <Row
            label="Show album years"
            control={
              <Toggle
                checked={prefs.showYears}
                onChange={(v) => updatePrefs({ showYears: v })}
                label="Show album years"
              />
            }
          />
          <Row
            label="Show track numbers"
            control={
              <Toggle
                checked={prefs.showTrackNumbers}
                onChange={(v) => updatePrefs({ showTrackNumbers: v })}
                label="Show track numbers"
              />
            }
          />
        </Section>

        <Section title="Playback">
          <Row
            label="Default volume"
            hint="Used for new sessions."
            control={
              <input
                type="range"
                min={0}
                max={100}
                defaultValue={80}
                aria-label="Default volume"
                className="h-1 w-28 cursor-pointer"
                onChange={(e) => setVolume(Number(e.target.value) / 100)}
              />
            }
          />
          <Row
            label="Auto-expand queue"
            hint="When a queue runs low, append similar tracks so playback keeps going."
            control={
              <Toggle
                checked={prefs.autoQueue}
                onChange={(v) => updatePrefs({ autoQueue: v })}
                label="Auto-expand queue"
              />
            }
          />
        </Section>

        <Section title="Recommendations & training">
          <Row
            label="Session gap"
            hint="Silence longer than this starts a new listening session for training."
            control={
              <Segmented
                value={String(prefs.recSessionGapMin)}
                options={[
                  { value: "15", label: "15m" },
                  { value: "30", label: "30m" },
                  { value: "60", label: "1h" },
                  { value: "120", label: "2h" },
                ]}
                onChange={(v) => updatePrefs({ recSessionGapMin: Number(v) })}
              />
            }
          />
          <Row
            label="Familiar ↔ Discover"
            hint={
              prefs.discoveryBias < 0.4
                ? "Leaning familiar — more of what you already love."
                : prefs.discoveryBias > 0.6
                  ? "Leaning adventurous — deeper cuts and new artists."
                  : "Balanced between comfort and discovery."
            }
            control={
              <div className="flex items-center gap-2">
                <span className="text-[0.65rem] text-mute">Familiar</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(prefs.discoveryBias * 100)}
                  aria-label="Discovery bias"
                  className="h-1 w-32 cursor-pointer"
                  onChange={(e) => updatePrefs({ discoveryBias: Number(e.target.value) / 100 })}
                />
                <span className="text-[0.65rem] text-mute">Discover</span>
              </div>
            }
          />
          <Row
            label="Mix refresh window"
            hint="How long your five mixes stay frozen before regenerating."
            control={
              <Segmented
                value={String(prefs.mixTtlHours)}
                options={[
                  { value: "4", label: "4h" },
                  { value: "10", label: "10h" },
                  { value: "24", label: "24h" },
                  { value: "48", label: "48h" },
                ]}
                onChange={(v) => updatePrefs({ mixTtlHours: Number(v) })}
              />
            }
          />
          <Row
            label="Train on new releases"
            hint="Blend recently added albums into the candidate pool."
            control={
              <Toggle
                checked={prefs.includeNewReleases}
                onChange={(v) => updatePrefs({ includeNewReleases: v })}
                label="Train on new releases"
              />
            }
          />
          <Row
            label="Reset trained model"
            hint="Deletes the learned model and retrains from your current history."
            control={
              <button
                type="button"
                className="btn btn-ghost !py-1 text-xs"
                onClick={() => {
                  clearRecsModel();
                  toast("Model reset — retraining from scratch", "success");
                  window.location.reload();
                }}
              >
                Reset & retrain
              </button>
            }
          />
        </Section>

        <Section title="Keyboard shortcuts">
          <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {SHORTCUTS.map((s) => (
              <div key={s.keys} className="flex items-center justify-between py-0.5">
                <span className="text-sm text-primary">{s.label}</span>
                <kbd className="rounded border border-edge bg-surface px-2 py-0.5 text-[0.7rem] text-strong">
                  {s.keys}
                </kbd>
              </div>
            ))}
          </div>
        </Section>

        <Section title="Advanced">
          <Row
            label="Clear play history"
            control={
              <button
                type="button"
                className="btn btn-ghost !py-1 text-xs"
                onClick={() => {
                  clearHistory();
                  toast("Play history cleared", "success");
                }}
              >
                Clear
              </button>
            }
          />
          <Row
            label="Clear cached data"
            hint="Removes queue, history and interface preferences."
            control={
              <button
                type="button"
                className="btn btn-ghost !py-1 text-xs"
                onClick={() => setConfirmingCache(true)}
              >
                Clear
              </button>
            }
          />
          <div className="pt-1 text-xs text-mute">
            Server: {config.navidromeBase || "same origin"} · API v1.16.0 · OpenSubsonic
          </div>
        </Section>
      </div>

      <ConfirmDialog
        open={confirmingCache}
        danger
        title="Clear cached data?"
        body="This removes your queue, play history and interface preferences, then reloads the app."
        confirmLabel="Clear data"
        onConfirm={clearCache}
        onCancel={() => setConfirmingCache(false)}
      />
    </div>
  );
}