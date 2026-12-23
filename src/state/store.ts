import { create } from "zustand";
import type { Mood, PartState, Registry } from "@/core/types";
import type { Tier } from "@/core/PerformanceManager";

export interface ModelSource {
  id: string;
  title: string;
  /** URL, or bytes for imported and generated models. */
  url?: string;
  lodUrl?: string;
  data?: ArrayBuffer;
  origin: "library" | "import" | "generated";
}

export interface Message { role: "user" | "viewer"; text: string; tone?: "error" | "ok" }

export interface ViewerState {
  source: ModelSource | null;
  status: "idle" | "loading" | "ready" | "error";
  progress: number;
  error: string | null;
  registry: Registry | null;
  parts: Record<string, PartState>;
  materials: Record<string, { color: string; roughness: number; metalness: number }>;
  clips: Record<string, { playing: boolean; speed: number }>;
  selected: string | null;
  hovered: string | null;
  isolated: string[] | null;
  floor: number | null;
  explode: number;
  xray: boolean;
  internals: boolean;
  turntable: boolean;
  view: string;
  mood: Mood;
  tier: Tier;
  dpr: number;
  message: Message | null;
  busy: string | null;
}

export const useViewer = create<ViewerState>(() => ({
  source: null, status: "idle", progress: 0, error: null, registry: null,
  parts: {}, materials: {}, clips: {}, selected: null, hovered: null, isolated: null, floor: null,
  explode: 0, xray: false, internals: false, turntable: false, view: "hero", mood: "studio", tier: "high", dpr: 1.5,
  message: null, busy: null,
}));
