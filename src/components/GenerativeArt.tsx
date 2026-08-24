import { useEffect, useRef } from "react";
import { drawGenerativeArt } from "@/lib/artwork/generative";
import type { ArtStyle } from "@/lib/artwork/generative";

const BASE = 512;

/**
 * Deterministic generated cover art. Renders once per (seed, style); purely
 * static, so `prefers-reduced-motion` needs no special handling.
 */
export function GenerativeArt({
  seed,
  style,
  className = "",
}: {
  seed: string;
  style: ArtStyle;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = BASE * dpr;
    canvas.height = BASE * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawGenerativeArt(ctx, BASE, seed, style);
  }, [seed, style]);

  return <canvas ref={ref} className={className} aria-hidden="true" />;
}
