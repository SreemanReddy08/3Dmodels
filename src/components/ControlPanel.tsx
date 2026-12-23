"use client";

import { Eye, EyeOff, Focus, Pause, Play, X } from "lucide-react";
import { memo, useMemo, useState } from "react";
import type { Component, Registry } from "@/core/types";
import { dispatch } from "@/state/controller";
import { useViewer } from "@/state/store";
import { Chip, IconButton, Range, Section, Switch, TextButton } from "./ui/controls";

export type Tab = "controls" | "parts" | "materials";
export const TABS: [Tab, string][] = [["controls", "Controls"], ["parts", "Parts"], ["materials", "Materials"]];

/** Built from the registry alone. A model without doors has no door section. */
export function ControlPanel({ tab }: { tab: Tab }) {
  const registry = useViewer((s) => s.registry);
  if (!registry) return null;
  return tab === "controls" ? <Controls r={registry} /> : tab === "parts" ? <Parts r={registry} /> : <Materials r={registry} />;
}

const ids = (cs: Component[]) => cs.map((c) => c.id);

function Controls({ r }: { r: Registry }) {
  const groups = useMemo(() => {
    const m = new Map<string, Component[]>();
    for (const c of r.components) {
      const movable = c.capabilities.some((x) => x === "joint" || x === "spin" || x === "light");
      if (movable && !c.assembly && !(c.capabilities.includes("spin") && c.clip)) m.set(c.group, [...(m.get(c.group) ?? []), c]);
    }
    return [...m];
  }, [r]);
  const floors = r.components.filter((c) => c.assembly && c.kind === "floor").sort((a, b) => a.order! - b.order!);
  const inside = r.components.some((c) => c.internal || c.access);
  const nothing = !groups.length && !r.clips.length;
  return (
    <>
      <SelectedCard r={r} />
      {floors.length > 1 && <Floors r={r} floors={floors} />}
      {r.views.length > 0 && r.category !== "electronics" && <Section title={r.category === "building" ? "Step inside" : "Viewpoints"}><div className="flex flex-wrap gap-2">{r.views.map((v) => <ViewChip key={v} name={v} />)}</div></Section>}
      {r.clips.map((c) => <Clip key={c.name} name={c.name} />)}
      {groups.map(([g, cs]) => <Group key={g} title={g} cs={cs} />)}
      {nothing && <p className="border-t border-line py-4 text-sm leading-relaxed text-mute">This file has no hinges, animations or lamps that can be driven, so only colour, visibility and camera controls are offered. Models made here, or files that follow the component spec, get full controls.</p>}
      {r.components.length > 1 && <Structure inside={inside} />}
    </>
  );
}

function ViewChip({ name }: { name: string }) {
  const on = useViewer((s) => s.view === name);
  return <Chip active={on} onClick={() => dispatch({ type: "view", name: on ? "hero" : name })}>{name}</Chip>;
}

function Floors({ floors }: { r: Registry; floors: Component[] }) {
  const floor = useViewer((s) => s.floor);
  return (
    <Section title="Floors">
      <div className="flex flex-wrap gap-2">
        <Chip active={floor === null} onClick={() => dispatch({ type: "floor", order: null })}>Whole</Chip>
        {floors.map((f) => <Chip key={f.id} active={floor === f.order} onClick={() => dispatch({ type: "floor", order: f.order! })}>{f.label}</Chip>)}
      </div>
    </Section>
  );
}

function Clip({ name }: { name: string }) {
  const c = useViewer((s) => s.clips[name]);
  if (!c) return null;
  return (
    <Section title={name === "Run" ? "Run the machine" : name} action={<IconButton label={c.playing ? "Pause" : "Play"} active={c.playing} onClick={() => dispatch({ type: "clip", name, play: !c.playing })}>{c.playing ? <Pause size={18} /> : <Play size={18} />}</IconButton>}>
      <label className="flex items-center gap-3 text-sm"><span className="w-14 text-mute">Speed</span><Range label={`${name} speed`} min={0.1} max={3} step={0.1} value={c.speed} onChange={(v) => dispatch({ type: "clip", name, play: c.playing, speed: v })} /><span className="w-9 text-right tabular-nums">{c.speed.toFixed(1)}×</span></label>
    </Section>
  );
}

function Group({ title, cs }: { title: string; cs: Component[] }) {
  const joints = cs.filter((c) => c.capabilities.includes("joint") && c.joint!.min >= 0 && !c.capabilities.includes("light"));
  const lights = cs.filter((c) => c.capabilities.includes("light"));
  const spins = cs.filter((c) => c.capabilities.includes("spin"));
  const [open, setOpen] = useState(cs.length <= 7);
  const anyOpen = useViewer((s) => joints.some((c) => s.parts[c.id]?.value > 0.01));
  const anyLit = useViewer((s) => lights.some((c) => s.parts[c.id]?.on));
  const anySpin = useViewer((s) => spins.some((c) => s.parts[c.id]?.spinning));
  let action = null;
  if (joints.length > 1 && !lights.length) action = <TextButton onClick={() => dispatch({ type: "joint", targets: ids(joints), value: anyOpen ? 0 : 1 })}>{anyOpen ? "Close all" : "Open all"}</TextButton>;
  else if (lights.length > 1) action = <TextButton onClick={() => dispatch({ type: "light", targets: ids(lights.filter((c) => anyLit || c.kind !== "indicator")), on: !anyLit })}>{anyLit ? "All off" : "All on"}</TextButton>;
  else if (spins.length > 1) action = <TextButton onClick={() => dispatch({ type: "spin", targets: ids(spins), on: !anySpin })}>{anySpin ? "Stop all" : "Spin all"}</TextButton>;
  return (
    <Section title={title} action={action}>
      <ul>{(open ? cs : cs.slice(0, 5)).map((c) => <Row key={c.id} c={c} />)}</ul>
      {!open && cs.length > 5 && <TextButton className="-ml-2" onClick={() => setOpen(true)}>Show {cs.length - 5} more</TextButton>}
    </Section>
  );
}

/** One part, one subscription. Moving a slider re-renders this row and nothing else. */
const Row = memo(function Row({ c, bare }: { c: Component; bare?: boolean }) {
  const p = useViewer((s) => s.parts[c.id]);
  if (!p) return null;
  const has = (x: Component["capabilities"][number]) => c.capabilities.includes(x);
  const j = c.joint;
  const name = bare ? null : <button type="button" className="min-w-0 flex-1 truncate py-2 text-left text-sm hover:text-accent" onClick={() => dispatch({ type: "select", target: c.id })}>{c.label}</button>;
  const reading = j ? j.min + (j.max - j.min) * p.value : 0;
  const text = j ? (j.type === "hinge" ? `${Math.round(reading)}°` : reading === 0 ? "0" : `${Math.round(p.value * 100)}%`) : "";
  return (
    <li className="list-none">
      <div className="flex items-center gap-3">
        {name}
        {has("light") && <Switch on={p.on} label={`${c.label} on`} onChange={(on) => dispatch({ type: "light", targets: [c.id], on })} />}
        {has("spin") && <Switch on={p.spinning} label={`Spin ${c.label}`} onChange={(on) => dispatch({ type: "spin", targets: [c.id], on })} />}
        {j && <><span className={bare ? "min-w-0 flex-1" : "w-[108px]"}><Range label={`Move ${c.label}`} text={text} value={p.value} onChange={(value) => dispatch({ type: "joint", targets: [c.id], value }, { quick: true })} /></span><span className="w-10 text-right text-sm tabular-nums text-mute">{text}</span></>}
      </div>
      {has("light") && p.on && !c.light?.blink && (
        <div className="flex items-center gap-3 pb-1">
          <label className="relative h-7 w-7 shrink-0 overflow-hidden rounded-full border border-line" style={{ background: p.color ?? c.light!.color }}><span className="sr-only">{c.label} colour</span><input type="color" className="absolute -inset-2 h-12 w-12 cursor-pointer opacity-0" value={p.color ?? c.light!.color} onChange={(e) => dispatch({ type: "light", targets: [c.id], on: true, color: e.target.value })} /></label>
          <Range label={`${c.label} brightness`} min={0.1} max={2} step={0.05} value={p.level} onChange={(level) => dispatch({ type: "light", targets: [c.id], on: true, level }, { quick: true })} />
        </div>
      )}
      {has("spin") && p.spinning && !c.clip && <Range label={`${c.label} speed`} min={0.1} max={4} step={0.1} value={p.speed} onChange={(speed) => dispatch({ type: "spin", targets: [c.id], on: true, speed })} />}
    </li>
  );
});

function SelectedCard({ r }: { r: Registry }) {
  const id = useViewer((s) => s.selected);
  const c = id ? r.byId[id] : null;
  const isolated = useViewer((s) => !!id && !!s.isolated?.includes(id));
  const tint = useViewer((s) => (id ? s.parts[id]?.tint : null));
  if (!c) return null;
  const moves = c.capabilities.some((x) => x === "joint" || x === "spin" || x === "light");
  return (
    <section className="mb-1 mt-3 rounded-xl bg-fill p-3" aria-live="polite">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><h3 className="truncate text-[15px] font-semibold">{c.label}</h3><p className="truncate text-sm text-mute">{c.materials.length ? c.materials.map(nice).slice(0, 3).join(", ") : c.group}</p></div>
        <IconButton label="Clear selection" className="-mr-1 -mt-1" onClick={() => dispatch({ type: "select", target: null })}><X size={18} /></IconButton>
      </div>
      {moves && <Row c={c} bare />}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Chip className="!bg-panel hover:!bg-line" onClick={() => dispatch({ type: "focus", targets: [c.id] })}>Zoom to</Chip>
        <Chip className={isolated ? "" : "!bg-panel hover:!bg-line"} active={isolated} onClick={() => dispatch({ type: "isolate", targets: isolated ? [] : [c.id] })}>Isolate</Chip>
        <Chip className="!bg-panel hover:!bg-line" onClick={() => { dispatch({ type: "visible", targets: [c.id], visible: false }); dispatch({ type: "select", target: null }); }}>Hide</Chip>
        {c.capabilities.includes("color") && <label className="relative flex h-9 cursor-pointer items-center gap-2 overflow-hidden rounded-lg bg-panel px-3 text-sm hover:bg-line"><span className="h-4 w-4 rounded-full border border-line" style={{ background: tint ?? "conic-gradient(#c33,#db3,#3a6,#36c,#93b,#c33)" }} />Paint<input type="color" aria-label={`Paint ${c.label}`} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" value={tint ?? "#888888"} onChange={(e) => dispatch({ type: "color", targets: [c.id], color: e.target.value })} /></label>}
      </div>
    </section>
  );
}
const nice = (s: string) => s.replace(/[_-]+/g, " ");

function Structure({ inside }: { inside: boolean }) {
  const explode = useViewer((s) => s.explode);
  const xray = useViewer((s) => s.xray);
  const internals = useViewer((s) => s.internals);
  return (
    <Section title="Look inside">
      <label className="flex items-center gap-3 text-sm"><span className="w-20 text-mute">Take apart</span><Range label="Take apart" value={explode} onChange={(value) => dispatch({ type: "explode", value }, { quick: true })} /></label>
      <div className="mt-2 flex flex-wrap gap-2">
        <Chip active={xray} onClick={() => dispatch({ type: "xray", on: !xray })}>X-ray</Chip>
        {inside && <Chip active={internals} onClick={() => dispatch({ type: "internals", on: !internals })}>Internal parts</Chip>}
      </div>
    </Section>
  );
}

function Parts({ r }: { r: Registry }) {
  const hidden = useViewer((s) => r.components.some((c) => s.parts[c.id] && !s.parts[c.id].visible) || !!s.isolated);
  const roots = r.components.filter((c) => !c.parent);
  return (
    <>
      <Section title={`${r.components.length} ${r.components.length === 1 ? "part" : "parts"}`} action={hidden && <TextButton onClick={() => { dispatch({ type: "isolate", targets: [] }); dispatch({ type: "floor", order: null }); }}>Show all</TextButton>}>
        <ul className="-mx-2">{roots.map((c) => <PartRow key={c.id} c={c} r={r} depth={0} />)}</ul>
      </Section>
      <Section title="File"><dl className="grid grid-cols-[1fr_auto] gap-y-1.5 text-sm"><dt className="text-mute">Download size</dt><dd className="tabular-nums">{size(r.stats.bytes)}</dd><dt className="text-mute">Triangles</dt><dd className="tabular-nums">{r.stats.triangles.toLocaleString("en")}</dd><dt className="text-mute">Meshes</dt><dd className="tabular-nums">{r.stats.meshes}</dd></dl></Section>
    </>
  );
}
export const size = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);

function PartRow({ c, r, depth }: { c: Component; r: Registry; depth: number }) {
  const visible = useViewer((s) => s.parts[c.id]?.visible ?? true);
  const selected = useViewer((s) => s.selected === c.id);
  const kids = r.components.filter((k) => k.parent === c.id);
  return (
    <li className="list-none">
      <div className={`flex items-center rounded-lg pl-2 ${selected ? "bg-accent text-on-accent" : "hover:bg-fill"}`} onMouseEnter={() => useViewer.setState({ hovered: c.id })} onMouseLeave={() => useViewer.setState({ hovered: null })}>
        <button type="button" className={`min-w-0 flex-1 truncate py-2 text-left text-sm ${visible ? "" : "opacity-50"}`} style={{ paddingLeft: depth * 14 }} onClick={() => dispatch({ type: "select", target: selected ? null : c.id })}>{c.label}</button>
        <button type="button" aria-label={`Zoom to ${c.label}`} className="grid h-9 w-9 place-items-center opacity-60 hover:opacity-100" onClick={() => dispatch({ type: "focus", targets: [c.id] })}><Focus size={16} /></button>
        <button type="button" aria-label={`${visible ? "Hide" : "Show"} ${c.label}`} className="grid h-9 w-9 place-items-center opacity-60 hover:opacity-100" onClick={() => dispatch({ type: "visible", targets: [c.id], visible: !visible })}>{visible ? <Eye size={16} /> : <EyeOff size={16} />}</button>
      </div>
      {kids.length > 0 && <ul>{kids.map((k) => <PartRow key={k.id} c={k} r={r} depth={depth + 1} />)}</ul>}
    </li>
  );
}

const SWATCHES = ["#b3221c", "#e8661c", "#d9a520", "#14432f", "#157a7c", "#1f4fc4", "#16264f", "#5e1224", "#c9a27c", "#7d5233", "#f2f2ef", "#c3c7ca", "#5b6164", "#141618"];

function Materials({ r }: { r: Registry }) {
  const [active, setActive] = useState(r.materials[0]?.name);
  const name = r.materials.some((m) => m.name === active) ? active : r.materials[0]?.name;
  const v = useViewer((s) => (name ? s.materials[name] : null));
  if (!name || !v) return <p className="py-4 text-sm text-mute">This model has no editable materials.</p>;
  const label = r.materials.find((m) => m.name === name)!.label;
  return (
    <>
      <Section title="Surface">
        <ul className="-mx-2">{r.materials.map((m) => <MaterialRow key={m.name} name={m.name} label={m.label} active={m.name === name} onPick={() => setActive(m.name)} />)}</ul>
      </Section>
      <Section title={label}>
        <div className="grid grid-cols-7 gap-1.5">
          {SWATCHES.map((c) => <button key={c} type="button" aria-label={`${label} ${c}`} aria-pressed={v.color === c} onClick={() => dispatch({ type: "color", materials: [name], color: c })} className={`aspect-square rounded-lg border border-line ${v.color === c ? "outline-2 outline-offset-2 outline-accent" : ""}`} style={{ background: c }} />)}
        </div>
        <label className="mt-3 flex h-11 cursor-pointer items-center justify-between rounded-lg bg-fill px-3 text-sm">Custom colour<span className="flex items-center gap-2 uppercase tabular-nums text-mute">{v.color}<input type="color" aria-label={`${label} custom colour`} value={v.color} onChange={(e) => dispatch({ type: "color", materials: [name], color: e.target.value })} className="h-7 w-9 cursor-pointer border-0 bg-transparent p-0" /></span></label>
        <label className="mt-3 flex items-center gap-3 text-sm"><span className="w-20 text-mute">Roughness</span><Range label={`${label} roughness`} value={v.roughness} onChange={(roughness) => dispatch({ type: "finish", material: name, roughness })} /></label>
        <label className="flex items-center gap-3 text-sm"><span className="w-20 text-mute">Metallic</span><Range label={`${label} metallic`} value={v.metalness} onChange={(metalness) => dispatch({ type: "finish", material: name, metalness })} /></label>
      </Section>
    </>
  );
}

function MaterialRow({ name, label, active, onPick }: { name: string; label: string; active: boolean; onPick: () => void }) {
  const color = useViewer((s) => s.materials[name]?.color);
  return <li className="list-none"><button type="button" aria-pressed={active} onClick={onPick} className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm ${active ? "bg-fill font-medium" : "hover:bg-fill"}`}><span className="h-6 w-6 rounded-md border border-line" style={{ background: color }} />{label}</button></li>;
}
