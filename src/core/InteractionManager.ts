import gsap from "gsap";
import { Box3, Color, Light, Mesh, MeshStandardMaterial, Object3D, PointLight, Quaternion, SpotLight, Vector3 } from "three";
import type { ViewerState } from "@/state/store";
import { AnimationManager } from "./AnimationManager";
import { MaterialEditor } from "./MaterialEditor";
import type { Component, InspectedModel, PartHandle, PartState } from "./types";

interface Rig {
  c: Component | null;
  h: PartHandle;
  basePos: Vector3;
  baseQuat: Quaternion;
  axis: Vector3;
  pivot: Vector3;
  explodeDir: Vector3;
  // live, tweened values
  value: number;
  glow: number;
  ghost: number;
  angle: number;
  omega: number;
  phase: number;
  emitters?: MeshStandardMaterial[];
  lamp?: SpotLight | PointLight;
  punctual?: { light: Light; intensity: number };
}

const q = new Quaternion();
const v = new Vector3();

/**
 * Turns declarative part state into motion. React never touches the scene graph:
 * the store says "door open", this class owns the hinge.
 */
export class InteractionManager {
  readonly materials: MaterialEditor;
  readonly animations: AnimationManager;
  private rigs = new Map<string, Rig>();
  private explode = 0;
  private maxLamps = 8;
  private lit = 0;
  readonly size: number;
  /** Bounds in the resting pose, for example with a laptop lid open. */
  readonly bounds: Box3;

  constructor(private model: InspectedModel, private scene: Object3D, private lift: Object3D, private invalidate: () => void) {
    this.materials = new MaterialEditor(scene);
    this.animations = new AnimationManager(scene, model.clips);
    this.bounds = contentBounds(model, scene);
    this.size = this.bounds.getSize(v.clone()).length();
    const center = this.bounds.getCenter(new Vector3());
    // When everything hangs off one base part, taking the model apart separates that part's children instead.
    const tops = model.registry.components.filter((c) => !c.parent);
    const base = tops.length === 1 ? tops[0].id : null;
    for (const h of model.handles.values()) {
      const c = model.registry.byId[h.id] ?? null;
      const j = h.meta.joint;
      const rig: Rig = {
        c, h, basePos: h.node.position.clone(), baseQuat: h.node.quaternion.clone(),
        axis: new Vector3(...(h.meta.drivenBy?.axis ?? j?.axis ?? [0, 1, 0])).normalize(), pivot: new Vector3(...h.pivot),
        explodeDir: new Vector3(), value: c?.joint?.rest ?? 0, glow: 0, ghost: 0, angle: 0, omega: 0, phase: 0,
      };
      if (h.node instanceof Light) rig.punctual = { light: h.node, intensity: h.node.intensity || 1 };
      const parent = c?.parent && c.parent !== base ? model.registry.byId[c.parent] : null;
      if (c && !parent && !(c.assembly && c.joint) && c.kind !== "ground") {
        const pc = new Box3().setFromObject(h.node).getCenter(new Vector3());
        rig.explodeDir.copy(pc.sub(center));
        if (rig.explodeDir.length() < this.size * 0.04) rig.explodeDir.set(0, this.size * 0.02, 0);
        rig.explodeDir.applyQuaternion(h.node.parent!.getWorldQuaternion(new Quaternion()).invert());
      }
      this.rigs.set(h.id, rig);
    }
    if ([...this.rigs.values()].some((r) => r.value)) {
      this.poseAll();
      scene.updateMatrixWorld(true);
      this.bounds = contentBounds(model, scene);
      this.size = this.bounds.getSize(v.clone()).length();
    }
  }

  setLampBudget(n: number) {
    this.maxLamps = n;
    for (const r of this.rigs.values()) this.applyLight(r);
    this.invalidate();
  }

  /** Bring the scene in line with the store. Unchanged parts cost one reference check. */
  sync(s: ViewerState, prev: ViewerState | null, duration = 0.9) {
    for (const [id, p] of Object.entries(s.parts)) {
      const old = prev?.parts[id];
      if (old === p) continue;
      const r = this.rigs.get(id);
      if (r) this.syncPart(r, p, old, prev ? duration : 0, s);
    }
    if (!prev || prev.materials !== s.materials) {
      for (const [name, m] of Object.entries(s.materials)) if (prev?.materials[name] !== m) this.materials.apply(name, m);
      this.invalidate();
    }
    if (!prev || prev.clips !== s.clips) { this.animations.sync(s.clips); this.invalidate(); }
    if (!prev || prev.explode !== s.explode) {
      gsap.to(this, { explode: s.explode, duration: prev ? 0.8 : 0, ease: "power2.out", overwrite: "auto", onUpdate: () => { this.poseAll(); } });
    }
  }

  private syncPart(r: Rig, p: PartState, old: PartState | undefined, duration: number, s: ViewerState) {
    const { node } = r.h;
    if (p.value !== old?.value && r.c?.joint) {
      const travel = Math.abs(p.value - r.value);
      gsap.killTweensOf(r, "value");
      gsap.to(r, { value: p.value, duration: duration * (0.45 + 0.75 * travel), ease: duration < 0.3 ? "none" : "power2.inOut", onUpdate: () => this.poseWith(r) });
      if (duration === 0) { r.value = p.value; this.poseWith(r); }
    }
    if (p.visible !== (old?.visible ?? true)) node.visible = p.visible;
    if (p.ghost !== (old?.ghost ?? false)) {
      gsap.killTweensOf(r, "ghost");
      gsap.to(r, { ghost: p.ghost ? 1 : 0, duration: duration * 0.6, ease: "power1.inOut", onUpdate: () => { this.materials.ghost(r.h.id, node, r.ghost); this.invalidate(); } });
    }
    if (p.tint !== (old?.tint ?? null)) this.materials.tint(r.h.id, node, p.tint, s.materials);
    if (r.h.meta.light && (p.on !== old?.on || p.level !== old?.level || p.color !== old?.color)) {
      const color = p.color ?? r.h.meta.light.color;
      this.emitters(r).forEach((m) => m.emissive.set(r.h.meta.useMap && !p.color ? "#ffffff" : color));
      if (r.lamp) r.lamp.color.set(p.color ?? r.h.meta.light.lamp?.color ?? color);
      if (r.punctual && p.color) r.punctual.light.color.set(p.color);
      gsap.killTweensOf(r, "glow");
      gsap.to(r, { glow: p.on ? p.level : 0, duration: Math.min(duration, 0.35), ease: "power1.out", onUpdate: () => { this.applyLight(r); this.invalidate(); } });
      if (duration === 0) { r.glow = p.on ? p.level : 0; this.applyLight(r); }
    }
    this.invalidate();
  }

  private emitters(r: Rig): MeshStandardMaterial[] {
    if (r.emitters) return r.emitters;
    if (r.punctual) return (r.emitters = []);
    const { light, material } = r.h.meta;
    const own = this.materials.ownFor(r.h.id, r.h.node);
    const named = material ? own.filter((m) => m.name === material) : own.filter((m) => m.emissive && (m.emissive.getHex() !== 0 || m.emissiveMap));
    r.emitters = named.length ? named : own;
    for (const m of r.emitters) { m.emissive = new Color(r.h.meta.useMap ? "#ffffff" : light!.color); m.emissiveIntensity = 0; }
    return r.emitters;
  }

  private applyLight(r: Rig) {
    const meta = r.h.meta.light;
    if (!meta) return;
    const blink = r.h.meta.blink ? (Math.sin(r.phase * Math.PI * 2) > -0.1 ? 1 : 0.04) : 1;
    for (const m of this.emitters(r)) m.emissiveIntensity = meta.emissive * r.glow * blink;
    if (r.punctual) { r.punctual.light.intensity = r.punctual.intensity * r.glow; r.punctual.light.visible = r.glow > 0.001; }
    const L = meta.lamp;
    if (!L) return;
    const want = r.glow > 0.001;
    if (want && !r.lamp) {
      if (this.lit >= this.maxLamps) return;
      const color = L.color ?? meta.color;
      const lamp = L.type === "spot" ? new SpotLight(color, 0, L.distance, ((L.angle ?? 40) * Math.PI) / 180, L.penumbra ?? 0.5, 2) : new PointLight(color, 0, L.distance, 2);
      lamp.position.set(...(L.offset ?? [0, 0, 0]));
      if (lamp instanceof SpotLight) {
        lamp.target.position.copy(lamp.position).add(v.set(...(L.dir ?? [0, -1, 0])));
        r.h.node.add(lamp.target);
      }
      r.h.node.add(lamp);
      r.lamp = lamp;
      lamp.visible = false;
    }
    if (!r.lamp) return;
    if (want !== r.lamp.visible) { r.lamp.visible = want; this.lit += want ? 1 : -1; }
    r.lamp.intensity = L.intensity * r.glow * blink;
  }

  /** Physical joint reading in degrees or metres. */
  private reading(r: Rig) { const j = r.c?.joint; return j ? j.min + (j.max - j.min) * r.value : 0; }

  private poseWith(r: Rig) {
    this.pose(r);
    for (const o of this.rigs.values()) if (o.h.meta.drivenBy?.node === r.h.id || o.h.meta.follows?.node === r.h.id) this.pose(o);
    if (r.h.meta.lift) this.lift.position.y = this.reading(r) * 1.05;
    this.invalidate();
  }

  private poseAll() { for (const r of this.rigs.values()) this.pose(r); this.invalidate(); }

  private pose(r: Rig) {
    const { node, meta } = r.h;
    if (r.c?.clip) { if (this.explode || !node.position.equals(r.basePos)) node.position.copy(r.basePos).addScaledVector(r.explodeDir, this.explode); return; }
    const j = r.c?.joint;
    let angle = r.angle;
    let slide = 0;
    if (j?.type === "hinge") angle += (this.reading(r) * Math.PI) / 180;
    if (j?.type === "slide") {
      slide = this.reading(r);
      if (r.c?.assembly) slide = Math.max(slide, this.explode * j.max);
      const f = meta.follows && this.rigs.get(meta.follows.node);
      if (f) { const d = Math.max(this.reading(f), this.explode * (f.c?.joint?.max ?? 0)); if (d > 0) slide = Math.max(slide, d + meta.follows!.gap); }
    }
    if (meta.drivenBy) {
      const d = this.rigs.get(meta.drivenBy.node);
      if (d) angle += (((this.reading(d) * Math.PI) / 180) + d.angle) * meta.drivenBy.ratio;
    }
    node.quaternion.copy(r.baseQuat).multiply(q.setFromAxisAngle(r.axis, angle));
    node.position.copy(r.basePos).addScaledVector(r.explodeDir, this.explode * 0.9);
    if (slide) node.position.add(v.copy(r.axis).multiplyScalar(slide).multiply(node.scale).applyQuaternion(r.baseQuat));
    if (r.pivot.lengthSq()) {
      // rotate about a pivot that is not the node origin
      node.position.add(v.copy(r.pivot).multiply(node.scale).applyQuaternion(r.baseQuat));
      node.position.sub(v.copy(r.pivot).multiply(node.scale).applyQuaternion(node.quaternion));
    }
  }

  /** Advance continuous motion. Returns true while another frame is needed. */
  update(dt: number, parts: Record<string, PartState>): boolean {
    let busy = this.animations.update(dt);
    for (const r of this.rigs.values()) {
      const p = r.c && parts[r.h.id];
      if (!p) continue;
      if (r.c!.capabilities.includes("spin") && !r.c!.clip) {
        const target = p.spinning ? ((r.c!.rpm ?? 30) * p.speed * Math.PI * 2) / 60 : 0;
        r.omega += (target - r.omega) * Math.min(1, dt * 2.4);
        if (Math.abs(r.omega - target) < 0.01) r.omega = target;
        if (r.omega) { r.angle = (r.angle + r.omega * dt) % (Math.PI * 2); this.pose(r); busy = true; }
      }
      if (r.h.meta.blink && r.glow > 0) { r.phase = (r.phase + dt * r.h.meta.blink) % 1; this.applyLight(r); busy = true; }
    }
    return busy;
  }

  resetMotion() {
    this.animations.reset();
    for (const r of this.rigs.values()) { r.angle = r.omega = r.phase = 0; }
    this.poseAll();
  }

  /** Nearest visible, solid part above a mesh. */
  partOf(o: Object3D | null, parts: Record<string, PartState>): string | null {
    let id: string | null = null;
    for (let n = o; n; n = n.parent) {
      if (!n.visible) return null;
      if (!id && n.userData.partId && this.model.registry.byId[n.userData.partId]) id = n.userData.partId;
    }
    return id && !parts[id]?.ghost ? id : null;
  }

  node(id: string) { return this.rigs.get(id)?.h.node ?? null; }
  boxOf(ids: string[]) { const b = new Box3(); for (const id of ids) { const n = this.node(id); if (n) b.union(new Box3().setFromObject(n, true)); } return b; }

  dispose() {
    for (const r of this.rigs.values()) { gsap.killTweensOf(r); r.lamp?.dispose(); }
    gsap.killTweensOf(this);
    this.animations.dispose();
    this.materials.dispose();
  }
}

/** Bounds of the subject, ignoring any ground or garden it stands on. */
function contentBounds(model: InspectedModel, scene: Object3D): Box3 {
  const grounds = model.registry.components.filter((c) => c.kind === "ground").map((c) => model.handles.get(c.id)!.node);
  if (!grounds.length) return new Box3().setFromObject(scene, true); // exact: a turned wheel must not sink the floor
  const b = new Box3();
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    for (let n: Object3D | null = o; n; n = n.parent) if (grounds.includes(n)) return;
    b.expandByObject(o, true);
  });
  return b;
}
