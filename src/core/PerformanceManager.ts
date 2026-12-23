export type Tier = "low" | "medium" | "high";

export interface Quality { dpr: number; shadows: number; ao: boolean; bloom: boolean; msaa: number; contact: number; lod: boolean; lamps: number }

export const QUALITY: Record<Tier, Quality> = {
  low: { dpr: 1, shadows: 512, ao: false, bloom: false, msaa: 0, contact: 256, lod: true, lamps: 3 },
  medium: { dpr: 1.5, shadows: 1024, ao: false, bloom: true, msaa: 4, contact: 512, lod: false, lamps: 6 },
  high: { dpr: 2, shadows: 2048, ao: true, bloom: true, msaa: 4, contact: 512, lod: false, lamps: 10 },
};

export function webglSupport(): boolean {
  try { return !!document.createElement("canvas").getContext("webgl2"); } catch { return false; }
}

/** First guess from what the browser reveals. Frame times then correct it. */
export function detectTier(): Tier {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } };
  const forced = new URLSearchParams(location.search).get("quality");
  if (forced === "low" || forced === "medium" || forced === "high") return forced;
  let gpu = "";
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    gpu = ext ? String(gl!.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "";
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch { /* keep the guess */ }
  if (/swiftshader|llvmpipe|software/i.test(gpu)) return "low";
  if (nav.connection?.saveData || /2g/.test(nav.connection?.effectiveType ?? "")) return "low";
  const touch = matchMedia("(pointer: coarse)").matches;
  const weak = (nav.deviceMemory ?? 8) <= 3 || (navigator.hardwareConcurrency ?? 8) <= 3;
  if (weak) return "low";
  return touch || (navigator.hardwareConcurrency ?? 8) <= 4 ? "medium" : "high";
}

/**
 * Watches real frame times. The canvas renders on demand, so only back-to-back frames count.
 * Resolution drops first, because it is the least visible; effects go next.
 */
export class PerformanceManager {
  private samples: number[] = [];
  private calm = 0;
  constructor(private get: () => { tier: Tier; dpr: number }, private set: (q: { tier?: Tier; dpr?: number }) => void, private locked = false) {}

  frame(dtMs: number) {
    if (this.locked || dtMs > 250 || document.hidden) { this.samples.length = 0; return; }
    this.samples.push(dtMs);
    if (this.samples.length < 45) return;
    const sorted = [...this.samples].sort((a, b) => a - b);
    const p75 = sorted[Math.floor(sorted.length * 0.75)];
    this.samples.length = 0;
    const { tier, dpr } = this.get();
    if (p75 > 26) {
      this.calm = 0;
      if (dpr > 1) this.set({ dpr: Math.max(1, dpr - 0.35) });
      else if (tier !== "low") { const next: Tier = tier === "high" ? "medium" : "low"; this.set({ tier: next }); }
      else if (dpr > 0.7) this.set({ dpr: 0.7 });
    } else if (p75 < 12 && ++this.calm > 8) {
      this.calm = 0;
      const cap = Math.min(QUALITY[tier].dpr, devicePixelRatio || 1);
      if (dpr < cap) this.set({ dpr: Math.min(cap, dpr + 0.25) });
    }
  }
}
