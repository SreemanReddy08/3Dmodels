import { Box3, Color, Light, Matrix4, Mesh, MeshStandardMaterial, Object3D, Vector3, type AnimationClip } from "three";
import type { Capability, Component, ComponentMeta, Evidence, InspectedModel, MaterialInfo, ModelMeta, PartHandle, Vec3 } from "./types";

/**
 * Reads what a model can really do. Evidence, strongest first:
 *   1. `extras.component` metadata written by the author or by our generators
 *   2. glTF animation clips and KHR_lights_punctual lights
 *   3. node names, but only when the geometry backs them up (a "wheel" must be round,
 *      a "door" must have its origin on an edge)
 * Parts without evidence can still be selected, hidden and recoloured. They get no motion control.
 */
export function inspectModel(scene: Object3D, clips: AnimationClip[], bytes = 0): InspectedModel {
  scene.updateMatrixWorld(true);
  const meta = findModelMeta(scene);
  const handles = new Map<string, PartHandle>();
  const components: Component[] = [];
  const box = new Box3().setFromObject(scene, true);

  const metaNodes: Object3D[] = [];
  scene.traverse((o) => o.userData.component && metaNodes.push(o));

  if (metaNodes.length) {
    const clipNames = new Set(clips.map((c) => c.name));
    for (const node of metaNodes) {
      const m = node.userData.component as ComponentMeta;
      add(node, m, "metadata", [0, 0, 0], clipNames);
    }
  } else {
    for (const node of partNodes(scene)) {
      const inferred = infer(node, box);
      add(node, inferred.meta, inferred.evidence, inferred.pivot);
    }
  }

  function add(node: Object3D, m: ComponentMeta, evidence: Evidence, pivot: Vec3, clipNames?: Set<string>) {
    let id = node.name || `Part_${components.length + 1}`;
    for (let n = 2; handles.has(id); n++) id = `${node.name || "Part"}_${n}`;
    handles.set(id, { id, node, meta: m, pivot });
    node.userData.partId = id;
    if (m.hidden) return;
    const caps: Capability[] = ["visibility"];
    const j = m.joint;
    if (j && j.type !== "spin") caps.push("joint");
    if (j?.type === "spin") caps.push("spin");
    if (m.light) caps.push("light");
    const mats = ownMaterials(node);
    if (mats.length) caps.push("color");
    const min = j?.min ?? 0;
    const max = j?.max ?? 0;
    components.push({
      id,
      label: m.label ?? prettify(id),
      kind: m.kind,
      group: m.group ?? "Parts",
      tags: (m.tags ?? []).map((t) => t.toLowerCase()),
      parent: null,
      capabilities: caps,
      evidence,
      joint: j && j.type !== "spin" ? { type: j.type, min, max, rest: max === min ? 0 : ((m.rest ?? Math.max(min, 0)) - min) / (max - min) } : undefined,
      rpm: j?.type === "spin" ? (m.rpm ?? 30) : undefined,
      light: m.light ? { color: m.light.color, blink: m.blink } : undefined,
      clip: m.clip && clipNames?.has(m.clip) ? m.clip : undefined,
      materials: mats.map((x) => x.name),
      internal: !!m.internal,
      access: !!m.access,
      assembly: !!m.assembly,
      order: m.order,
      index: m.index,
    });
  }

  const byId = Object.fromEntries(components.map((c) => [c.id, c]));
  for (const c of components) {
    let p = handles.get(c.id)!.node.parent;
    while (p && !(p.userData.partId && byId[p.userData.partId])) p = p.parent;
    c.parent = p ? p.userData.partId : null;
  }

  let triangles = 0;
  let meshes = 0;
  scene.traverse((o) => {
    if (o instanceof Mesh) {
      meshes++;
      triangles += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
    }
  });

  return {
    handles,
    meta,
    clips,
    registry: {
      title: meta.title ?? "Imported model",
      credit: meta.credit && /^https:\/\//.test(meta.credit.url) ? meta.credit : undefined,
      category: meta.category ?? "object",
      components,
      byId,
      materials: collectMaterials(scene),
      clips: clips.map((c) => ({ name: c.name, duration: c.duration })),
      views: Object.keys(meta.views ?? {}),
      stats: { triangles: Math.round(triangles), meshes, bytes },
    },
  };
}

function findModelMeta(scene: Object3D): ModelMeta {
  let found: ModelMeta | undefined;
  scene.traverse((o) => { found ??= o.userData.model as ModelMeta | undefined; });
  return found ?? {};
}

export function ownMaterials(node: Object3D): MeshStandardMaterial[] {
  const out = new Set<MeshStandardMaterial>();
  const visit = (o: Object3D) => {
    if (o !== node && o.userData.component) return;
    if (o instanceof Mesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) out.add(m);
    o.children.forEach(visit);
  };
  visit(node);
  return [...out];
}

function collectMaterials(scene: Object3D): MaterialInfo[] {
  const all = new Map<string, MeshStandardMaterial>();
  scene.traverse((o) => {
    if (o instanceof Mesh) for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.color && !all.has(m.name)) all.set(m.name, m);
  });
  const list = [...all.values()];
  const flagged = list.filter((m) => m.userData.editable);
  return (flagged.length ? flagged : list).map((m) => ({
    name: m.name,
    label: (m.userData.label as string) || prettify(m.name || "Material"),
    color: `#${m.color.getHexString()}`,
    roughness: m.roughness ?? 0.5,
    metalness: m.metalness ?? 0,
  }));
}

/** Descend through single-child wrappers, then treat each named branch as one part. */
function partNodes(scene: Object3D): Object3D[] {
  const hasMesh = (o: Object3D) => { let y = false; o.traverse((c) => { if (c instanceof Mesh || c instanceof Light) y = true; }); return y; };
  const out: Object3D[] = [];
  const visit = (o: Object3D, depth: number) => {
    const kids = o.children.filter(hasMesh);
    const isPart = o !== scene && (o instanceof Mesh || o instanceof Light || depth > 6 || kids.length === 0 || (kindFromName(o.name) !== null && depth > 0));
    if (isPart) out.push(o);
    else kids.forEach((k) => visit(k, kids.length > 1 ? depth + 1 : depth));
  };
  visit(scene, 0);
  return out;
}

const NAME_RULES: [RegExp, string, string][] = [
  [/head ?(light|lamp)/, "headlight", "Lights"],
  [/(tail|brake|rear) ?(light|lamp)/, "taillight", "Lights"],
  [/indicator|blinker|turn ?signal/, "indicator", "Lights"],
  [/steering ?wheel/, "steering", "Controls"],
  [/wheel|tyre|\btire/, "wheel", "Wheels"],
  [/gear|cog|sprocket|pulley/, "gear", "Rotating parts"],
  [/propeller|rotor|\bfan\b|turbine|blades?\b/, "fan", "Rotating parts"],
  [/knob|dial/, "knob", "Controls"],
  [/drawer/, "drawer", "Drawers"],
  [/bonnet|\bhood\b/, "hood", "Lids"],
  [/\bboot\b|trunk|tailgate/, "trunk", "Lids"],
  [/\blid\b/, "lid", "Lids"],
  [/window/, "window", "Windows"],
  [/door/, "door", "Doors"],
  [/screen|display|monitor/, "screen", "Lights"],
  [/lamp|\blight|bulb|\bled\b/, "lamp", "Lights"],
];

const words = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_\-.]+/g, " ").toLowerCase().trim();

export function kindFromName(name: string): { kind: string; group: string } | null {
  const w = words(name);
  for (const [re, kind, group] of NAME_RULES) if (re.test(w)) return { kind, group };
  return null;
}

export function prettify(name: string): string {
  const w = words(name).replace(/\b0+(\d)/g, "$1").replace(/\s+/g, " ")
    .replace(/\bfl\b/, "front left").replace(/\bfr\b/, "front right").replace(/\b(rl|bl)\b/, "rear left").replace(/\b(rr|br)\b/, "rear right");
  return w ? w[0].toUpperCase() + w.slice(1) : "Part";
}

/** Bounding box in the node's own space. */
function localBox(node: Object3D): Box3 {
  const inv = new Matrix4().copy(node.matrixWorld).invert();
  const out = new Box3();
  const b = new Box3();
  node.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.computeBoundingBox();
      out.union(b.copy(o.geometry.boundingBox!).applyMatrix4(new Matrix4().multiplyMatrices(inv, o.matrixWorld)));
    }
  });
  return out;
}

function infer(node: Object3D, model: Box3): { meta: ComponentMeta; evidence: Evidence; pivot: Vec3 } {
  const label = prettify(node.name);
  const tags = label.toLowerCase().split(" ").filter((t) => t.length > 1);
  if (node instanceof Light) {
    return { meta: { kind: "lamp", label, tags: [...tags, "light"], group: "Lights", light: { color: `#${node.color.getHexString()}`, emissive: 1 }, on: node.intensity > 0 }, evidence: "punctual-light", pivot: [0, 0, 0] };
  }
  const named = kindFromName(node.name);
  const plain = { meta: { kind: named?.kind ?? "part", label, tags, group: "Parts" } as ComponentMeta, evidence: "none" as Evidence, pivot: [0, 0, 0] as Vec3 };
  if (!named) return plain;
  const { kind, group } = named;
  const lb = localBox(node);
  if (lb.isEmpty()) return plain;
  const size = lb.getSize(new Vector3());
  const c = lb.getCenter(new Vector3());
  const s: Vec3 = [size.x, size.y, size.z];
  const base = { kind, label, tags: [...new Set([...tags, kind])], group };

  if (["wheel", "gear", "fan", "knob", "steering"].includes(kind)) {
    // Round about exactly one axis: the other two extents match.
    const cand = [0, 1, 2].map((a) => { const [p, q] = [0, 1, 2].filter((i) => i !== a); return { a, err: Math.abs(s[p] - s[q]) / Math.max(s[p], s[q], 1e-9), thin: s[a] / Math.max(s[p], s[q], 1e-9) }; })
      .filter((x) => x.err < 0.08 && x.thin < 0.95).sort((x, y) => x.thin - y.thin)[0];
    if (!cand) return plain;
    const axis: Vec3 = [0, 0, 0];
    axis[cand.a] = 1;
    const joint = kind === "knob" ? { type: "hinge" as const, axis, min: -150, max: 150 } : kind === "steering" ? { type: "hinge" as const, axis, min: -400, max: 400 } : { type: "spin" as const, axis };
    return { meta: { ...base, joint, rpm: 45 }, evidence: "geometry", pivot: [c.x, c.y, c.z] };
  }

  if (["door", "window", "hood", "trunk", "lid"].includes(kind)) {
    // A hinge is only believable if the author left the origin on an edge.
    const upright = kind === "door" || kind === "window";
    const span = upright ? (s[0] > s[2] ? 0 : 2) : s[0] > s[2] ? 2 : 0;
    const mid = [c.x, c.y, c.z][span];
    const off = Math.abs(mid) / (s[span] / 2 || 1);
    if (off < 0.85 || off > 1.15) return plain;
    const dir = Math.sign(mid);
    const axis: Vec3 = upright ? [0, 1, 0] : span === 2 ? [-dir, 0, 0] : [0, 0, dir];
    if (upright) {
      // Swing away from the middle of the model.
      const mc = node.worldToLocal(model.getCenter(new Vector3()));
      const out = span === 0 ? Math.sign(c.z - mc.z) : Math.sign(c.x - mc.x);
      axis[1] = (span === 0 ? -dir : dir) * (out || 1);
    }
    return { meta: { ...base, joint: { type: "hinge", axis, min: 0, max: upright ? 75 : 60 } }, evidence: "geometry", pivot: [0, 0, 0] };
  }

  if (kind === "drawer") {
    const wb = new Box3().setFromObject(node);
    const gaps: [number, Vector3][] = [
      [model.max.x - wb.max.x, new Vector3(1, 0, 0)], [wb.min.x - model.min.x, new Vector3(-1, 0, 0)],
      [model.max.z - wb.max.z, new Vector3(0, 0, 1)], [wb.min.z - model.min.z, new Vector3(0, 0, -1)],
    ];
    gaps.sort((a, b) => a[0] - b[0]);
    const dirW = gaps[0][1];
    const depth = Math.abs(wb.getSize(new Vector3()).dot(dirW));
    const inv = new Matrix4().copy(node.matrixWorld).invert();
    const d = dirW.clone().transformDirection(inv);
    const scale = new Vector3().setFromMatrixScale(node.matrixWorld);
    return { meta: { ...base, joint: { type: "slide", axis: [d.x, d.y, d.z], min: 0, max: (depth * 0.65) / (scale.x || 1) } }, evidence: "geometry", pivot: [0, 0, 0] };
  }

  // Lamps and screens: switching the surface emission is something any mesh can really do.
  const m = ownMaterials(node)[0];
  const lit = m?.emissive && m.emissive.getHex() !== 0;
  const color = lit ? `#${m.emissive.getHexString()}` : { headlight: "#eaf2ff", taillight: "#ff1a12", indicator: "#ff8a12", screen: "#8fc4e8" }[kind] ?? `#${new Color("#ffd9a0").getHexString()}`;
  return { meta: { ...base, light: { color, emissive: kind === "screen" ? 1.4 : 6 }, on: !!lit, blink: kind === "indicator" ? 1.5 : undefined, useMap: !!m?.emissiveMap }, evidence: "geometry", pivot: [0, 0, 0] };
}

/** Compact view of the registry for a language model. */
export function describeRegistry(r: InspectedModel["registry"]) {
  return {
    title: r.title,
    category: r.category,
    components: r.components.map((c) => ({
      id: c.id, label: c.label, kind: c.kind, group: c.group,
      can: c.capabilities.filter((x) => x !== "visibility" && x !== "color"),
      ...(c.joint ? { range: [c.joint.min, c.joint.max], unit: c.joint.type === "hinge" ? "deg" : "m" } : {}),
      ...(c.internal ? { internal: true } : {}),
      ...(c.assembly ? { floor: c.order } : {}),
    })),
    materials: r.materials.map((m) => ({ name: m.name, label: m.label, color: m.color })),
    clips: r.clips.map((c) => c.name),
    views: ["front", "back", "left", "right", "top", "hero", ...r.views],
  };
}
