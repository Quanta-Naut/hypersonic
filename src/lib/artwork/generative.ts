/**
 * Deterministic generative artwork for personalized playlists.
 *
 * Every style is pure canvas drawing driven by a seeded PRNG: the same
 * (style, seed) pair always paints the identical image, so a playlist keeps
 * its cover for the day and changes when the mix changes. No network, no
 * CORS, works offline.
 *
 * Styles (one per discovery mode — see MODE_ART):
 *   mesh      — glowing color blobs blended over a dark base
 *   drift     — particle field with faint constellation lines
 *   sunburst  — retro radiating wedges around a dark core
 *   grooves   — vinyl-like concentric rings with a center label
 *   orbits    — tilted elliptical paths with planets and a central star
 */

import { hashString, seededRandom } from "@/engine";

export type ArtStyle = "mesh" | "drift" | "sunburst" | "grooves" | "orbits";

interface Palette {
  bg: string;
  colors: string[];
  /** Used sparingly — one element per composition. */
  accent: string;
}

const ACCENT = "#B8FF4A";

const PALETTES: Record<ArtStyle, Palette> = {
  mesh: { bg: "#101014", colors: ["#4f46e5", "#7c3aed", "#0ea5e9", "#14b8a6"], accent: ACCENT },
  drift: { bg: "#0b0e14", colors: ["#38bdf8", "#818cf8", "#22d3ee"], accent: ACCENT },
  sunburst: { bg: "#181008", colors: ["#f59e0b", "#ef4444", "#fb923c", "#fbbf24"], accent: ACCENT },
  grooves: { bg: "#0c0c0e", colors: ["#3f3f46", "#52525b", "#71717a", "#27272a"], accent: ACCENT },
  orbits: { bg: "#100b14", colors: ["#a78bfa", "#f472b6", "#60a5fa"], accent: ACCENT },
};

/** Which art style each discovery playlist uses. Swap freely while exploring. */
export const MODE_ART: Record<string, ArtStyle> = {
  foryou: "mesh",
  discover: "drift",
  throwbacks: "sunburst",
  deepcuts: "grooves",
  rediscover: "orbits",
};

/** Stable seed for a mix: changes only when its tracks change. */
export function mixSeed(modeId: string, songs: { id: string }[]): string {
  return `${modeId}:${songs.slice(0, 24).map((s) => s.id).join(",")}`;
}

/** hex -> rgba() string with alpha. */
function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

type Rng = () => number;

function paintBg(ctx: CanvasRenderingContext2D, S: number, bg: string): void {
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, S, S);
}

/** Darken the edges so tiles sit calmly next to photos in the UI. */
function vignette(ctx: CanvasRenderingContext2D, S: number): void {
  const g = ctx.createRadialGradient(S / 2, S / 2, S * 0.35, S / 2, S / 2, S * 0.74);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, "rgba(0,0,0,0.5)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

function drawMesh(ctx: CanvasRenderingContext2D, S: number, rnd: Rng, p: Palette): void {
  paintBg(ctx, S, p.bg);
  ctx.globalCompositeOperation = "lighter";
  const n = 5;
  for (let i = 0; i < n; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = S * (0.34 + rnd() * 0.44);
    const c = i === n - 1 ? p.accent : p.colors[i % p.colors.length];
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(c, i === n - 1 ? 0.32 : 0.5));
    g.addColorStop(1, rgba(c, 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  }
  ctx.globalCompositeOperation = "source-over";
  vignette(ctx, S);
}

function drawDrift(ctx: CanvasRenderingContext2D, S: number, rnd: Rng, p: Palette): void {
  paintBg(ctx, S, p.bg);
  ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 2; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const g = ctx.createRadialGradient(x, y, 0, x, y, S * 0.55);
    g.addColorStop(0, rgba(p.colors[i % p.colors.length], 0.16));
    g.addColorStop(1, rgba(p.colors[i % p.colors.length], 0));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  }
  ctx.globalCompositeOperation = "source-over";
  const pts: [number, number][] = [];
  const count = 150;
  for (let i = 0; i < count; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    pts.push([x, y]);
    const isAccent = i % 29 === 0;
    ctx.fillStyle = rgba(isAccent ? p.accent : p.colors[Math.floor(rnd() * p.colors.length)], 0.3 + rnd() * 0.55);
    ctx.beginPath();
    ctx.arc(x, y, 0.7 + rnd() * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.lineWidth = 1;
  for (let i = 0; i < count - 1; i += 7) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    if (Math.hypot(x2 - x1, y2 - y1) > S * 0.13) continue;
    ctx.strokeStyle = rgba(p.colors[0], 0.16);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }
  vignette(ctx, S);
}

function drawSunburst(ctx: CanvasRenderingContext2D, S: number, rnd: Rng, p: Palette): void {
  paintBg(ctx, S, p.bg);
  const cx = S / 2;
  const cy = S * 0.62;
  const R = S * 0.78;
  const rays = 26 + Math.floor(rnd() * 14);
  for (let i = 0; i < rays; i++) {
    const a0 = (i / rays) * Math.PI * 2;
    const a1 = a0 + ((Math.PI * 2) / rays) * (0.42 + rnd() * 0.2);
    const isAccent = i % (rays - 3) === 0;
    ctx.fillStyle = rgba(isAccent ? p.accent : p.colors[Math.floor(rnd() * p.colors.length)], isAccent ? 0.3 : 0.14 + rnd() * 0.22);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, R, a0, a1);
    ctx.closePath();
    ctx.fill();
  }
  const core = S * 0.17;
  ctx.fillStyle = p.bg;
  ctx.beginPath();
  ctx.arc(cx, cy, core, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = rgba(p.accent, 0.55);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, core * 0.72, 0, Math.PI * 2);
  ctx.stroke();
  vignette(ctx, S);
}

function drawGrooves(ctx: CanvasRenderingContext2D, S: number, rnd: Rng, p: Palette): void {
  paintBg(ctx, S, p.bg);
  const cx = S / 2;
  const cy = S / 2;
  let r = S * 0.48;
  while (r > S * 0.1) {
    const c = p.colors[Math.floor(rnd() * p.colors.length)];
    ctx.lineWidth = 1 + rnd() * 1.4;
    ctx.strokeStyle = rgba(c, 0.14 + rnd() * 0.22);
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
    if (rnd() < 0.18) {
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = rgba(p.bg, 0.85);
      ctx.beginPath();
      ctx.arc(cx, cy, r - 2.5, 0, Math.PI * 2);
      ctx.stroke();
      r -= 4;
    }
    r -= 2 + rnd() * 4;
  }
  ctx.fillStyle = p.accent;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.085, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = p.bg;
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.014, 0, Math.PI * 2);
  ctx.fill();
  vignette(ctx, S);
}

function drawOrbits(ctx: CanvasRenderingContext2D, S: number, rnd: Rng, p: Palette): void {
  paintBg(ctx, S, p.bg);
  const cx = S / 2;
  const cy = S / 2;
  const rings = 5;
  for (let i = 0; i < rings; i++) {
    const rx = S * (0.13 + i * 0.072 + rnd() * 0.025);
    const ry = rx * (0.32 + rnd() * 0.5);
    const rot = rnd() * Math.PI;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.strokeStyle = rgba(p.colors[i % p.colors.length], 0.26 + rnd() * 0.2);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
    const t = rnd() * Math.PI * 2;
    const px = rx * Math.cos(t);
    const py = ry * Math.sin(t);
    const isAccent = i === 2;
    ctx.fillStyle = rgba(isAccent ? p.accent : p.colors[(i + 1) % p.colors.length], 0.9);
    ctx.beginPath();
    ctx.arc(px, py, isAccent ? 5 : 2.5 + rnd() * 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  const halo = ctx.createRadialGradient(cx, cy, 0, cx, cy, S * 0.09);
  halo.addColorStop(0, rgba(p.accent, 0.5));
  halo.addColorStop(1, rgba(p.accent, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, S, S);
  ctx.fillStyle = p.accent;
  ctx.beginPath();
  ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
  ctx.fill();
  vignette(ctx, S);
}

const DRAWERS: Record<ArtStyle, (ctx: CanvasRenderingContext2D, S: number, rnd: Rng, p: Palette) => void> = {
  mesh: drawMesh,
  drift: drawDrift,
  sunburst: drawSunburst,
  grooves: drawGrooves,
  orbits: drawOrbits,
};

/** Paint the artwork for (style, seed) onto a context sized S×S. Deterministic. */
export function drawGenerativeArt(
  ctx: CanvasRenderingContext2D,
  S: number,
  seed: string,
  style: ArtStyle,
): void {
  const rnd = seededRandom(hashString(`${style}:${seed}`));
  DRAWERS[style](ctx, S, rnd, PALETTES[style]);
}
