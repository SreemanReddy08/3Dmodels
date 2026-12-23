import { z } from "zod";
import {
  BoxGeometry, BufferGeometry, CapsuleGeometry, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Group, LatheGeometry, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Path, Quaternion, Shape,
  SphereGeometry, TorusGeometry, TubeGeometry, Vector2, Vector3, Euler,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import type { ComponentMeta } from "./types";

/**
 * A blueprint is a parametric description of an articulated object. A language model writes it,
 * this file turns it into a GLB with named parts, real pivots and the same metadata the
 * hand-built models carry. Fused text-to-3D meshes can't open a door; these can.
 */
const v3 = z.tuple([z.number(), z.number(), z.number()]);
const v2 = z.tuple([z.number(), z.number()]);
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

const place = {
  at: v3.default([0, 0, 0]),
  rot: v3.default([0, 0, 0]),
  mat: z.string().optional(),
  mirror: z.enum(["x", "y", "z"]).optional(),
  repeat: z.object({ count: z.number().int().min(1).max(64), step: v3.optional(), around: z.enum(["x", "y", "z"]).optional() }).optional(),
};
const shape = z.discriminatedUnion("type", [
  z.object({ type: z.literal("box"), size: v3, round: z.number().min(0).default(0), ...place }),
  z.object({ type: z.literal("cylinder"), r: z.number().positive(), r2: z.number().min(0).optional(), h: z.number().positive(), axis: z.enum(["x", "y", "z"]).default("y"), sides: z.number().int().min(3).max(64).optional(), ...place }),
  z.object({ type: z.literal("sphere"), r: z.number().positive(), scale: v3.default([1, 1, 1]), ...place }),
  z.object({ type: z.literal("capsule"), r: z.number().positive(), h: z.number().positive(), axis: z.enum(["x", "y", "z"]).default("y"), ...place }),
  z.object({ type: z.literal("torus"), r: z.number().positive(), tube: z.number().positive(), axis: z.enum(["x", "y", "z"]).default("y"), arc: z.number().min(5).max(360).default(360), ...place }),
  z.object({ type: z.literal("lathe"), points: z.array(v2).min(2).max(40), axis: z.enum(["x", "y", "z"]).default("y"), ...place }),
  z.object({ type: z.literal("extrude"), points: z.array(v2).min(3).max(80), holes: z.array(z.array(v2).min(3)).max(12).default([]), depth: z.number().positive(), bevel: z.number().min(0).default(0), smooth: z.boolean().default(false), plane: z.enum(["xy", "xz", "zy"]).default("xy"), ...place }),
  z.object({ type: z.literal("tube"), points: z.array(v3).min(2).max(40), r: z.number().positive(), closed: z.boolean().default(false), ...place }),
  z.object({ type: z.literal("loft"), sections: z.array(z.object({ at: v3, w: z.number().positive(), h: z.number().positive(), round: z.number().min(0).max(1).default(1) })).min(2).max(24), axis: z.enum(["x", "y", "z"]).default("z"), ...place }),
]);

export const Blueprint = z.object({
  title: z.string().min(1).max(60),
  category: z.enum(["vehicle", "aircraft", "building", "furniture", "electronics", "machinery", "product", "creature", "object"]).catch("object"),
  front: v3.default([0, 0, 1]),
  materials: z.array(z.object({ name: z.string(), label: z.string().optional(), color: hex, rough: z.number().min(0).max(1).default(0.5), metal: z.number().min(0).max(1).default(0), coat: z.number().min(0).max(1).default(0), opacity: z.number().min(0.05).max(1).default(1), glow: hex.optional(), editable: z.boolean().default(false) })).min(1).max(24),
  parts: z.array(z.object({
    id: z.string().regex(/^[A-Za-z][A-Za-z0-9_]*$/), label: z.string(), kind: z.string(), group: z.string().default("Parts"), parent: z.string().nullish(), tags: z.array(z.string()).default([]),
    pivot: v3.default([0, 0, 0]), rot: v3.default([0, 0, 0]), mat: z.string(), shapes: z.array(shape).max(60).default([]),
    joint: z.object({ type: z.enum(["hinge", "slide", "spin"]), axis: v3, min: z.number().optional(), max: z.number().optional() }).nullish(),
    rpm: z.number().optional(), drivenBy: z.object({ node: z.string(), ratio: z.number() }).nullish(),
    light: z.object({ color: hex, strength: z.number().min(0).max(20).default(6), lamp: z.object({ type: z.enum(["spot", "point"]), intensity: z.number().min(0).max(80), distance: z.number().min(0).max(40), angle: z.number().min(5).max(85).optional(), dir: v3.optional(), offset: v3.optional() }).nullish() }).nullish(),
    internal: z.boolean().optional(), access: z.boolean().optional(),
  })).min(1).max(60),
}).superRefine((b, ctx) => {
  const ids = new Set<string>();
  const mats = new Set(b.materials.map((m) => m.name));
  for (const p of b.parts) {
    if (ids.has(p.id)) ctx.addIssue({ code: "custom", message: `duplicate part id ${p.id}` });
    if (p.parent && !ids.has(p.parent)) ctx.addIssue({ code: "custom", message: `${p.id}: parent ${p.parent} must be listed before it` });
    ids.add(p.id);
    if (p.joint && p.joint.type !== "spin" && !((p.joint.max ?? 0) > (p.joint.min ?? 0))) ctx.addIssue({ code: "custom", message: `${p.id}: joint needs max > min` });
    if (p.joint && !p.joint.axis.some(Boolean)) ctx.addIssue({ code: "custom", message: `${p.id}: joint axis is zero` });
    for (const m of [p.mat, ...p.shapes.map((s) => s.mat)]) if (m && !mats.has(m)) ctx.addIssue({ code: "custom", message: `${p.id}: unknown material ${m}` });
  }
  if (!b.parts.some((p) => p.shapes.length)) ctx.addIssue({ code: "custom", message: "no geometry" });
});
export type Blueprint = z.infer<typeof Blueprint>;
type ShapeSpec = z.infer<typeof shape>;

const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const AX = { x: X, y: Y, z: Z };
const euler = (r: readonly [number, number, number]) => new Euler(...(r.map((d) => (d * Math.PI) / 180) as [number, number, number]));
/** Geometry authored along Y, turned to the requested axis. */
const alongAxis = (g: BufferGeometry, a: "x" | "y" | "z") => (a === "x" ? g.rotateZ(-Math.PI / 2) : a === "z" ? g.rotateX(Math.PI / 2) : g);

function geometry(s: ShapeSpec): BufferGeometry {
  switch (s.type) {
    case "box": { const r = Math.min(s.round, Math.min(...s.size) * 0.49); return r > 0.0005 ? new RoundedBoxGeometry(...s.size, 3, r) : new BoxGeometry(...s.size); }
    case "cylinder": {
      const seg = s.sides ?? 40;
      const top = s.r2 ?? s.r;
      if (seg < 9) return alongAxis(new CylinderGeometry(top, s.r, s.h, seg), s.axis);
      const b = Math.min(s.h * 0.12, Math.min(s.r, top || s.r) * 0.08);
      const pts = [[0, -s.h / 2], [Math.max(0, s.r - b), -s.h / 2], [s.r, -s.h / 2 + b], [top, s.h / 2 - b], [Math.max(0, top - b), s.h / 2], [0, s.h / 2]] as [number, number][];
      return alongAxis(lathe(pts, seg), s.axis);
    }
    case "sphere": return new SphereGeometry(s.r, 36, 24).scale(...s.scale);
    case "capsule": return alongAxis(new CapsuleGeometry(s.r, s.h, 8, 28), s.axis);
    case "torus": { const g = new TorusGeometry(s.r, s.tube, 14, 56, (s.arc * Math.PI) / 180); return s.axis === "z" ? g : s.axis === "y" ? g.rotateX(Math.PI / 2) : g.rotateY(Math.PI / 2); }
    case "lathe": return alongAxis(lathe(s.points, 48), s.axis);
    case "extrude": {
      const outline = (pts: [number, number][]) => (s.smooth ? new CatmullRomCurve3(pts.map(([x, y]) => new Vector3(x, y, 0)), true, "centripetal").getPoints(pts.length * 6).slice(0, -1).map((p) => new Vector2(p.x, p.y)) : pts.map((p) => new Vector2(...p)));
      const sh = new Shape(outline(s.points));
      for (const h of s.holes) sh.holes.push(new Path(outline(h)));
      const b = Math.min(s.bevel, s.depth * 0.45);
      const g = new ExtrudeGeometry(sh, { depth: s.depth - 2 * b, bevelEnabled: b > 0, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 12 });
      g.translate(0, 0, -(s.depth - 2 * b) / 2);
      return s.plane === "xz" ? g.rotateX(Math.PI / 2) : s.plane === "zy" ? g.rotateY(-Math.PI / 2) : g;
    }
    case "tube": { const c = new CatmullRomCurve3(s.points.map((p) => new Vector3(...p)), s.closed, "centripetal"); return new TubeGeometry(c, Math.min(120, s.points.length * 10), s.r, 10, s.closed); }
    case "loft": return loft(s);
  }
}

/** Lathe with creased normals where the profile turns sharply. */
function lathe(pts: [number, number][], seg: number): BufferGeometry {
  const out: Vector2[] = [];
  pts.forEach(([r, h], i) => {
    const p = new Vector2(Math.max(0, r), h);
    out.push(p);
    const a = pts[i - 1], b = pts[i + 1];
    if (a && b) {
      const t = new Vector2(r - a[0], h - a[1]).normalize().dot(new Vector2(b[0] - r, b[1] - h).normalize());
      if (t < 0.55) out.push(p.clone());
    }
  });
  return new LatheGeometry(out, seg);
}

/** Superellipse cross-sections skinned along an axis: car bodies, fuselages, torsos. */
function loft(s: Extract<ShapeSpec, { type: "loft" }>): BufferGeometry {
  const N = 40;
  const secs = s.sections;
  const curve = (f: (k: (typeof secs)[number]) => number, t: number) => {
    const i = Math.min(secs.length - 2, Math.floor(t));
    const u = t - i;
    const p = [f(secs[Math.max(0, i - 1)]), f(secs[i]), f(secs[i + 1]), f(secs[Math.min(secs.length - 1, i + 2)])];
    return 0.5 * (2 * p[1] + (p[2] - p[0]) * u + (2 * p[0] - 5 * p[1] + 4 * p[2] - p[3]) * u * u + (3 * p[1] - p[0] - 3 * p[2] + p[3]) * u ** 3);
  };
  const rows = (secs.length - 1) * 6 + 1;
  const pos: number[] = [];
  const idx: number[] = [];
  const [ax, wAx, hAx] = s.axis === "z" ? [2, 0, 1] : s.axis === "x" ? [0, 2, 1] : [1, 0, 2];
  void ax;
  for (let r = 0; r < rows; r++) {
    const t = r / 6;
    const c = [0, 1, 2].map((k) => curve((q) => q.at[k], t));
    const w = Math.max(0.0005, curve((q) => q.w, t)) / 2, h = Math.max(0.0005, curve((q) => q.h, t)) / 2;
    const e = 2 / (2 + (1 - Math.min(1, Math.max(0, curve((q) => q.round, t)))) * 6);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const p = [...c];
      p[wAx] += w * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** e;
      p[hAx] += h * Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** e;
      pos.push(...p);
    }
  }
  for (let r = 0; r < rows - 1; r++) for (let i = 0; i < N; i++) { const a = r * N + i, b = r * N + ((i + 1) % N); idx.push(a, b, b + N, a, b + N, a + N); }
  for (const r of [0, rows - 1]) {
    const c = pos.length / 3;
    const m = [0, 0, 0];
    for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) m[k] += pos[(r * N + i) * 3 + k] / N;
    const ring = pos.slice(r * N * 3, (r + 1) * N * 3);
    pos.push(...m, ...ring);
    for (let i = 0; i < N; i++) { const a = c + 1 + i, b = c + 1 + ((i + 1) % N); r === 0 ? idx.push(c, b, a) : idx.push(c, a, b); }
  }
  const g = new BufferGeometry().setAttribute("position", new Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Orientation depends on axis handedness and direction of travel: make it face outward.
  const p = g.attributes.position, n = g.attributes.normal;
  let vol = 0;
  for (let i = 0; i < idx.length; i += 3) { const a = new Vector3().fromBufferAttribute(p, idx[i]), b = new Vector3().fromBufferAttribute(p, idx[i + 1]), c = new Vector3().fromBufferAttribute(p, idx[i + 2]); vol += a.dot(b.cross(c)); }
  if (vol < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]]; g.setIndex(idx); for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i)); }
  return g;
}

function flip(g: BufferGeometry) {
  const ix = g.index;
  if (ix) for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); }
  return g;
}

function placed(s: ShapeSpec): BufferGeometry[] {
  let base = geometry(s);
  if (!base.index) { const n = base.attributes.position.count; base.setIndex([...Array(n).keys()]); }
  for (const k of Object.keys(base.attributes)) if (k !== "position" && k !== "normal") base.deleteAttribute(k);
  base = base.applyMatrix4(new Matrix4().compose(new Vector3(...s.at), new Quaternion().setFromEuler(euler(s.rot)), new Vector3(1, 1, 1)));
  let list = [base];
  if (s.mirror) { const k = new Vector3(1, 1, 1); k[s.mirror] = -1; list.push(flip(base.clone().applyMatrix4(new Matrix4().makeScale(k.x, k.y, k.z)))); }
  if (s.repeat && s.repeat.count > 1) {
    const { count, step, around } = s.repeat;
    list = list.flatMap((g) => Array.from({ length: count }, (_, i) => {
      const m = new Matrix4();
      if (around) m.makeRotationAxis(AX[around], (i * Math.PI * 2) / count);
      if (step) m.premultiply(new Matrix4().makeTranslation(step[0] * i, step[1] * i, step[2] * i));
      return g.clone().applyMatrix4(m);
    }));
  }
  return list;
}

export function buildBlueprint(b: Blueprint): Group {
  const root = new Group();
  root.name = b.title;
  root.userData.model = { title: b.title, category: b.category, front: b.front };
  const mats = new Map(b.materials.map((m) => {
    const M = m.coat ? new MeshPhysicalMaterial({ clearcoat: m.coat, clearcoatRoughness: 0.05 }) : new MeshStandardMaterial();
    M.name = m.name;
    M.color.set(m.color);
    M.roughness = m.rough;
    M.metalness = m.metal;
    if (m.opacity < 1) { M.transparent = true; M.opacity = m.opacity; M.side = DoubleSide; }
    if (m.glow) M.emissive = new Color(m.glow).multiplyScalar(0.02);
    if (m.editable) M.userData = { editable: true, label: m.label ?? m.name };
    return [m.name, M] as const;
  }));
  const nodes = new Map<string, Group>();
  for (const p of b.parts) {
    const node = new Group();
    node.name = p.id;
    node.position.set(...p.pivot);
    node.rotation.copy(euler(p.rot));
    const meta: ComponentMeta = { kind: p.kind.toLowerCase(), label: p.label, tags: p.tags, group: p.group };
    if (p.joint) meta.joint = { type: p.joint.type, axis: p.joint.axis, ...(p.joint.type !== "spin" && { min: p.joint.min ?? 0, max: p.joint.max }) };
    if (p.rpm) meta.rpm = p.rpm;
    if (p.drivenBy) meta.drivenBy = p.drivenBy;
    if (p.light) { const { strength, color, lamp } = p.light; meta.light = { color, emissive: strength, ...(lamp && { lamp: { ...lamp, penumbra: 0.7 } }) }; }
    if (p.internal) meta.internal = true;
    if (p.access) meta.access = true;
    node.userData.component = meta;
    const byMat = new Map<string, BufferGeometry[]>();
    for (const s of p.shapes) { const k = s.mat ?? p.mat; byMat.set(k, [...(byMat.get(k) ?? []), ...placed(s)]); }
    for (const [k, gs] of byMat) {
      const g = gs.length > 1 ? mergeGeometries(gs) : gs[0];
      if (!g) continue;
      const mesh = new Mesh(g, mats.get(k)!);
      mesh.name = `${p.id}__${k}`;
      node.add(mesh);
    }
    (p.parent ? nodes.get(p.parent)! : root).add(node);
    nodes.set(p.id, node);
  }
  return root;
}

export async function blueprintToGlb(b: Blueprint): Promise<ArrayBuffer> {
  const out = await new GLTFExporter().parseAsync(buildBlueprint(b), { binary: true });
  return out as ArrayBuffer;
}

export const BLUEPRINT_PROMPT = `You design lightweight, articulated 3D models as JSON blueprints. A program turns the blueprint into a GLB for a web viewer, where people open, spin and switch on the parts you define.

Units are metres. Y is up, the object stands on y=0, centred on x=z=0, its front faces +Z.

Return one JSON object and nothing else:
{
 "title": string, "category": "vehicle|aircraft|building|furniture|electronics|machinery|product|creature|object",
 "materials": [{"name","label","color":"#rrggbb","rough":0-1,"metal":0-1,"coat":0-1 (car paint, lacquer),"opacity":0-1 (glass about 0.3),"glow":"#rrggbb" (for lamp and screen surfaces),"editable":true for the 2-5 materials a person would recolour}],
 "parts": [{
   "id":"Front_Door", "label":"Front door", "kind":"door", "group":"Doors", "tags":["front","entrance"],
   "parent": id of an earlier part, or null,
   "pivot":[x,y,z] position of this part's origin in its PARENT's space (world space if no parent). For a moving part this must be exactly on its hinge line, axle or slide start,
   "rot":[degrees], "mat": default material name,
   "shapes":[...] positions relative to the pivot,
   "joint": {"type":"hinge|slide|spin","axis":[x,y,z],"min":0,"max":90} degrees for hinge, metres for slide; value 0 is how you modelled it (closed). Right-hand rule: check the sign so it opens outward,
   "rpm": for spin parts, "drivenBy":{"node":id,"ratio":n} for parts geared to another,
   "light":{"color","strength":1-12,"lamp":{"type":"spot|point","intensity":candela,"distance":m,"angle":deg,"dir":[x,y,z],"offset":[x,y,z]}} for lamps and screens. Give the lens its own part and its own glow material,
   "internal":true for parts hidden inside a casing, "access":true for the cover that reveals them
 }]
}
Shapes (all take "at":[x,y,z], "rot":[deg], "mat", "mirror":"x|y|z" to add a mirrored copy, "repeat":{"count":n,"step":[dx,dy,dz]} or {"count":n,"around":"x|y|z"}):
 {"type":"box","size":[w,h,d],"round":r}
 {"type":"cylinder","r","r2" top radius,"h","axis","sides"}
 {"type":"sphere","r","scale":[x,y,z]}
 {"type":"capsule","r","h","axis"}
 {"type":"torus","r","tube","axis" the hole faces along,"arc"}
 {"type":"lathe","points":[[radius,height],...],"axis"} for anything turned: tyres, bottles, lamps, domes
 {"type":"extrude","points":[[x,y],...],"holes":[[...]],"depth","bevel","smooth":true for flowing outlines,"plane":"xy|xz|zy"} for profiles, panels, brackets. In "zy" the first coordinate is z
 {"type":"tube","points":[[x,y,z],...],"r","closed"} for pipes, frames, handles, cables
 {"type":"loft","axis":"z","sections":[{"at":[x,y,z],"w","h","round":0 boxy to 1 oval},...]} for car bodies, fuselages, hulls, animal bodies and limbs. Ends are capped

What makes it good:
- Recognisable silhouette and true proportions first. Prefer loft, lathe, extrude and tube over stacks of boxes. Round every box edge a little.
- 12 to 30 parts, 2 to 14 shapes each. Add the small things that sell it: handles, seams, bolts, trims, feet, vents.
- Every part a person would expect to move, moves. Every lamp or screen is a light part. Never add a joint to something that would not move in reality.
- Moving parts must clear their surroundings. Wheels are separate spin parts with the axis along the axle. Anything carried by a moving part has it as parent.
- Parts must touch or overlap what holds them. Nothing floats. Avoid coplanar faces: offset by 2 mm.
- Restrained, realistic colours. Metals: metal 1, rough 0.2-0.4. Rubber: rough 0.9.
Keep numbers to 3 decimals. Output compact JSON.`;

/** Pull the JSON out of a reply and check it. Throws with a message a model can act on. */
export function parseBlueprint(text: string): Blueprint {
  const a = text.indexOf("{"), z1 = text.lastIndexOf("}");
  if (a < 0 || z1 < a) throw new Error("The reply held no JSON.");
  const r = Blueprint.safeParse(JSON.parse(text.slice(a, z1 + 1)));
  if (!r.success) throw new Error(r.error.issues.slice(0, 12).map((i) => `${i.path.join(".")}: ${i.message}`).join("\n"));
  return r.data;
}
