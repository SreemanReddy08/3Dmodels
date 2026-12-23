import { Color, Mesh, MeshStandardMaterial, Object3D } from "three";

type Std = MeshStandardMaterial;

/**
 * Owns every material on the model. Parts share materials until one of them needs to differ
 * (its lamp turns on, it goes translucent, it gets its own colour); only then is a copy made.
 */
export class MaterialEditor {
  private byName = new Map<string, Set<Std>>();
  private own = new Map<string, Std[]>();
  private painted = new Set<Std>();

  constructor(private root: Object3D) {
    root.traverse((o) => { if (o instanceof Mesh) for (const m of mats(o)) this.register(m); });
  }

  private register(m: Std) {
    const set = this.byName.get(m.name) ?? new Set();
    set.add(m);
    this.byName.set(m.name, set);
  }

  /** Materials private to one part. Nested parts keep their own. */
  ownFor(id: string, node: Object3D): Std[] {
    const hit = this.own.get(id);
    if (hit) return hit;
    const copies = new Map<Std, Std>();
    const swap = (m: Std) => {
      let c = copies.get(m);
      if (!c) { c = m.clone() as Std; c.userData = { ...m.userData, base: m.userData.base ?? snapshot(m) }; copies.set(m, c); this.register(c); }
      return c;
    };
    const visit = (o: Object3D) => {
      if (o.userData.helper || (o !== node && o.userData.partId)) return;
      if (o instanceof Mesh) o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material as Std);
      o.children.forEach(visit);
    };
    visit(node);
    const list = [...copies.values()];
    this.own.set(id, list);
    return list;
  }

  apply(name: string, v: { color: string; roughness: number; metalness: number }) {
    for (const m of this.byName.get(name) ?? []) {
      if (!this.painted.has(m)) m.color.set(v.color);
      m.roughness = v.roughness;
      m.metalness = v.metalness;
    }
  }

  /** Paint one part. Prefers its editable materials so tyres don't turn red with the rims. */
  tint(id: string, node: Object3D, color: string | null, base: Record<string, { color: string }>) {
    const list = this.ownFor(id, node);
    const editable = list.filter((m) => m.userData.editable);
    for (const m of editable.length ? editable : list) {
      if (color) { m.color.set(color); this.painted.add(m); }
      else if (this.painted.delete(m)) m.color.copy(new Color(base[m.name]?.color ?? m.userData.base.color));
    }
  }

  ghost(id: string, node: Object3D, amount: number) {
    for (const m of this.ownFor(id, node)) {
      const b = m.userData.base as ReturnType<typeof snapshot>;
      const wasTransparent = m.transparent;
      m.opacity = b.opacity * (1 - amount * 0.92);
      m.transparent = b.transparent || amount > 0.01;
      m.depthWrite = b.depthWrite && amount < 0.5;
      if (m.transparent !== wasTransparent) m.needsUpdate = true;
    }
  }

  dispose() { this.byName.clear(); this.own.clear(); this.painted.clear(); }
}

const mats = (o: Mesh) => (Array.isArray(o.material) ? o.material : [o.material]) as Std[];
const snapshot = (m: Std) => ({ opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite, color: `#${m.color?.getHexString() ?? "ffffff"}` });
