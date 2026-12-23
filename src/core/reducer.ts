import type { Action, Component, ComponentMeta, PartState, Registry } from "./types";
import type { ViewerState } from "@/state/store";

export function initialParts(registry: Registry, meta: (id: string) => ComponentMeta | undefined): Record<string, PartState> {
  return Object.fromEntries(registry.components.map((c) => [c.id, {
    value: c.joint?.rest ?? 0, spinning: false, speed: 1, on: !!meta(c.id)?.on, level: 1, color: null, tint: null, visible: true, ghost: false,
  }]));
}

/** Kinds that enclose something. They turn translucent in X-ray view. */
const SHELLS = new Set(["panel", "roof", "wall", "housing", "frame", "door", "hood", "trunk", "cover", "lid", "floor", "window", "body", "motor", "keyboard", "button"]);

export function shellIds(r: Registry): string[] {
  const s = r.components.filter((c) => SHELLS.has(c.kind) && !c.internal && !c.assembly).map((c) => c.id);
  return s.length === r.components.length ? s.slice(0, 1) : s;
}

/** Actions a registry cannot honour are reported, never faked. */
export function validateAction(a: Action, r: Registry): string | null {
  const need = (ids: string[], cap: Component["capabilities"][number], verb: string) => {
    if (!ids.length) return "No matching part.";
    const bad = ids.find((id) => !r.byId[id]?.capabilities.includes(cap));
    return bad ? `${r.byId[bad]?.label ?? bad} can't ${verb}.` : null;
  };
  switch (a.type) {
    case "joint": return need(a.targets, "joint", "be opened or moved");
    case "spin": return need(a.targets, "spin", "spin");
    case "light": return need(a.targets, "light", "light up");
    case "visible": case "isolate": case "focus": return need(a.targets, "visibility", "be shown or hidden");
    case "color":
      if (a.materials?.some((m) => !r.materials.find((x) => x.name === m))) return "That material isn't on this model.";
      if (!a.materials?.length) return need(a.targets ?? [], "color", "be recoloured");
      return null;
    case "finish": return r.materials.some((m) => m.name === a.material) ? null : "That material isn't on this model.";
    case "clip": return r.clips.some((c) => c.name === a.name) ? null : "This model has no such animation.";
    case "floor": return a.order === null || r.components.some((c) => c.assembly && c.order === a.order) ? null : "This model has no such floor.";
    case "internals": return !a.on || r.components.some((c) => c.internal || c.access) || r.components.length > 1 ? null : "This model is a single solid part, so there is nothing inside to show.";
    case "xray": return r.components.length > 1 ? null : "This model is a single solid part, so there is nothing inside to show.";
    case "explode": return r.components.length > 1 ? null : "This model is a single part, so it can't be taken apart.";
    default: return null;
  }
}

export function reduce(s: ViewerState, a: Action): Partial<ViewerState> {
  const r = s.registry;
  if (!r) return {};
  const patch = (ids: string[], f: (p: PartState, c: Component) => Partial<PartState>) => {
    const parts = { ...s.parts };
    for (const id of ids) if (parts[id]) parts[id] = { ...parts[id], ...f(parts[id], r.byId[id]) };
    return parts;
  };
  const all = r.components.map((c) => c.id);
  switch (a.type) {
    case "joint": return { parts: patch(a.targets, () => ({ value: clamp01(a.value) })) };
    case "spin": {
      // Parts bound to a baked clip turn together, because that is how the mechanism is built.
      const clips = { ...s.clips };
      const linked = new Set<string>();
      for (const id of a.targets) { const c = r.byId[id]?.clip; if (c) linked.add(c); }
      for (const c of linked) clips[c] = { playing: a.on, speed: a.speed ?? clips[c]?.speed ?? 1 };
      const ids = [...new Set([...a.targets, ...r.components.filter((c) => c.clip && linked.has(c.clip)).map((c) => c.id)])];
      return { clips, parts: patch(ids, (p) => ({ spinning: a.on, speed: a.speed ?? p.speed })) };
    }
    case "light": return { parts: patch(a.targets, (p) => ({ on: a.on, color: a.color ?? p.color, level: a.level ?? p.level })) };
    case "color": {
      if (a.materials?.length) {
        const materials = { ...s.materials };
        for (const m of a.materials) materials[m] = { ...materials[m], color: a.color };
        return { materials };
      }
      return { parts: patch(a.targets ?? [], () => ({ tint: a.color })) };
    }
    case "finish": return { materials: { ...s.materials, [a.material]: { ...s.materials[a.material], ...(a.roughness !== undefined && { roughness: a.roughness }), ...(a.metalness !== undefined && { metalness: a.metalness }) } } };
    case "visible": return { isolated: null, parts: patch(a.targets, () => ({ visible: a.visible })) };
    case "isolate": {
      if (!a.targets.length) return { isolated: null, parts: patch(all, () => ({ ghost: false, visible: true })) };
      const keep = new Set(a.targets);
      for (const c of r.components) { let p = c.parent; while (p) { if (keep.has(p)) keep.add(c.id); p = r.byId[p]?.parent ?? null; } }
      return { isolated: a.targets, parts: patch(all, (_, c) => ({ ghost: !keep.has(c.id) && !c.assembly, visible: true })) };
    }
    case "floor": return { floor: a.order, view: a.order === null ? "hero" : "floor", parts: patch(r.components.filter((c) => c.assembly).map((c) => c.id), (_, c) => ({ visible: a.order === null || (c.order ?? 0) <= a.order, value: 0 })) };
    case "explode": return { explode: clamp01(a.value) };
    case "xray": {
      const shells = new Set(shellIds(r));
      return { xray: a.on, isolated: null, parts: patch(all, (_, c) => ({ ghost: a.on && shells.has(c.id) })) };
    }
    case "internals": {
      const access = r.components.filter((c) => c.access);
      if (access.length) return { internals: a.on, parts: patch(access.map((c) => c.id), () => ({ value: a.on ? 1 : 0, ghost: a.on })) };
      return { ...reduce(s, { type: "xray", on: a.on }), internals: a.on };
    }
    case "clip": return { clips: { ...s.clips, [a.name]: { playing: a.play, speed: a.speed ?? s.clips[a.name]?.speed ?? 1 } }, parts: patch(r.components.filter((c) => c.clip === a.name).map((c) => c.id), () => ({ spinning: a.play })) };
    case "select": return { selected: a.target };
    case "turntable": return a.degrees === undefined ? { turntable: a.on ?? !s.turntable } : {};
    case "mood": return { mood: a.mood };
    case "view": return { view: a.name };
    default: return {};
  }
}

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
