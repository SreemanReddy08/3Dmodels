import type { Mood } from "@/core/types";

export const MOODS: Record<Mood, { label: string; background: string; ground: string; key: string; intensity: number; env: number; from: [number, number, number]; dark: boolean }> = {
  studio: { label: "Studio", background: "#cfd1cf", ground: "#d3d4d1", key: "#fffaf2", intensity: 2.1, env: 0.85, from: [0.55, 1.25, 0.75], dark: false },
  daylight: { label: "Daylight", background: "#a9c7d8", ground: "#c9cdc6", key: "#fff1d6", intensity: 3.8, env: 0.7, from: [-0.8, 1.1, 0.7], dark: false },
  dusk: { label: "Dusk", background: "#5a4a5c", ground: "#77656f", key: "#ff9a62", intensity: 1.5, env: 0.26, from: [-1.2, 0.42, 0.5], dark: true },
  night: { label: "Night", background: "#0e1114", ground: "#22272c", key: "#9db8e6", intensity: 0.35, env: 0.07, from: [0.6, 1.3, -0.5], dark: true },
};
