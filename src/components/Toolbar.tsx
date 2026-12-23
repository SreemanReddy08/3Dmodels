"use client";

import { Maximize, Minimize, Orbit, RotateCcw, SunMedium, Video } from "lucide-react";
import { useEffect, useState, type ReactNode, type RefObject } from "react";
import type { Mood } from "@/core/types";
import { MOODS } from "@/data/moods";
import { dispatch } from "@/state/controller";
import { useViewer } from "@/state/store";
import { IconButton } from "./ui/controls";

const VIEWS: [string, string][] = [["hero", "Three-quarter"], ["front", "Front"], ["left", "Left"], ["right", "Right"], ["back", "Back"], ["top", "Top"]];

export function Toolbar({ root, compact }: { root: RefObject<HTMLElement | null>; compact?: boolean }) {
  const view = useViewer((s) => s.view);
  const mood = useViewer((s) => s.mood);
  const turning = useViewer((s) => s.turntable);
  const [full, setFull] = useState(false);
  const [canFull, setCanFull] = useState(false);
  useEffect(() => {
    setCanFull(!!document.fullscreenEnabled);
    const f = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", f);
    return () => document.removeEventListener("fullscreenchange", f);
  }, []);
  return (
    <div className="panel pointer-events-auto flex items-center gap-1 p-1" role="toolbar" aria-label="Camera and scene">
      <Select icon={compact && <Video size={19} />} label="Camera angle" value={view} onChange={(v) => dispatch({ type: "view", name: v })} options={VIEWS.some(([v]) => v === view) ? VIEWS : [...VIEWS, [view, view === "floor" ? "Floor plan" : view]]} />
      <Select icon={compact && <SunMedium size={19} />} label="Scene lighting" value={mood} onChange={(v) => dispatch({ type: "mood", mood: v as Mood })} options={Object.entries(MOODS).map(([k, m]) => [k, m.label])} />
      <IconButton label="Turntable" active={turning} onClick={() => dispatch({ type: "turntable" })}><Orbit size={19} /></IconButton>
      <IconButton label="Reset everything" onClick={() => dispatch({ type: "reset" })}><RotateCcw size={18} /></IconButton>
      {canFull && <IconButton label={full ? "Leave full screen" : "Full screen"} onClick={() => void (full ? document.exitFullscreen() : root.current?.requestFullscreen())?.catch(() => {})}>{full ? <Minimize size={18} /> : <Maximize size={18} />}</IconButton>}
    </div>
  );
}

/** On phones the menu shrinks to an icon with the native picker laid over it. */
const Select = ({ icon, label, value, onChange, options }: { icon?: ReactNode; label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) => (
  <span className={icon ? "relative grid h-10 w-10 place-items-center rounded-lg focus-within:bg-fill" : "contents"}>
  {icon}
  <select aria-label={label} title={label} value={value} onChange={(e) => onChange(e.target.value)} className={icon ? "absolute inset-0 cursor-pointer opacity-0" : "h-10 min-w-0 cursor-pointer rounded-lg bg-transparent px-2 text-sm hover:bg-fill [&>option]:bg-panel"}>
    {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
  </select>
  </span>
);
