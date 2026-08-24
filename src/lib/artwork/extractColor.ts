import { useEffect, useState } from "react";
import { useApp } from "@/state/AppContext";

const cache = new Map<string, string>();

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h /= 6;
  return [h, s, l];
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

async function extractFromUrl(url: string): Promise<string | null> {
  if (cache.has(url)) return cache.get(url) ?? null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      try {
        const c = document.createElement("canvas");
        const s = 48;
        c.width = s;
        c.height = s;
        const ctx = c.getContext("2d");
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, s, s);
        const data = ctx.getImageData(0, 0, s, s).data;
        let best: { r: number; g: number; b: number; score: number } | null = null;
        let avgR = 0,
          avgG = 0,
          avgB = 0,
          count = 0;
        for (let i = 0; i < data.length; i += 16) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const a = data[i + 3];
          if (a < 125) continue;
          // ignore near-white / near-black washes
          if (r > 250 && g > 250 && b > 250) continue;
          if (r < 12 && g < 12 && b < 12) continue;
          const [, s, l] = rgbToHsl(r, g, b);
          if (s < 0.18) continue;
          if (l < 0.18 || l > 0.88) continue;
          avgR += r;
          avgG += g;
          avgB += b;
          count++;
          // favor vivid, mid-lightness colors
          const score = s * (0.6 + 0.4 * (1 - Math.abs(l - 0.5) * 1.6)) * (0.5 + 0.5 * Math.max(r, g, b) / 255);
          if (!best || score > best.score) best = { r, g, b, score };
        }
        let hex: string | null = null;
        if (best) hex = toHex(best.r, best.g, best.b);
        else if (count > 0) hex = toHex(avgR / count, avgG / count, avgB / count);
        if (hex) cache.set(url, hex);
        resolve(hex);
      } catch {
        // tainted canvas (no CORS) — can't read pixels
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export function useCoverColor(art?: string, size = 200): string | null {
  const { client } = useApp();
  const [color, setColor] = useState<string | null>(() => (art ? (cache.get(art) ?? null) : null));

  useEffect(() => {
    if (!art || !client) {
      setColor(null);
      return;
    }
    const url = client.coverUrl(art, size);
    if (cache.has(url)) {
      setColor(cache.get(url) ?? null);
      return;
    }
    let cancelled = false;
    extractFromUrl(url).then((hex) => {
      if (!cancelled && hex) setColor(hex);
    });
    return () => {
      cancelled = true;
    };
  }, [art, client, size]);

  return color;
}

export function isDark(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  // relative luminance
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum < 0.52;
}
