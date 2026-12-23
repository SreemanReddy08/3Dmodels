import gsap from "gsap";
import { Mesh, MeshBasicMaterial, Object3D } from "three";

/** Selection and hover tint. Overlays share the part's geometry, so they cost no memory and work on every tier. */
export class Highlighter {
  private layers = new Map<string, { mat: MeshBasicMaterial; meshes: Mesh[] }>();
  constructor(private invalidate: () => void, private color = "#2f5bff") {}

  set(slot: "select" | "hover", node: Object3D | null) {
    const old = this.layers.get(slot);
    if (old) { gsap.killTweensOf(old.mat); old.meshes.forEach((m) => m.removeFromParent()); old.mat.dispose(); this.layers.delete(slot); }
    if (node) {
      const mat = new MeshBasicMaterial({ color: this.color, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, toneMapped: false });
      const targets: Mesh[] = [];
      node.traverse((o) => { if (o instanceof Mesh && !o.userData.helper) targets.push(o); });
      const meshes = targets.map((t) => {
        const m = new Mesh(t.geometry, mat);
        m.userData.helper = true;
        m.raycast = () => {};
        m.renderOrder = 5;
        t.add(m);
        return m;
      });
      this.layers.set(slot, { mat, meshes });
      if (slot === "select") gsap.fromTo(mat, { opacity: 0.5 }, { opacity: 0.12, duration: 0.7, ease: "power2.out", onUpdate: this.invalidate });
      else mat.opacity = 0.14;
    }
    this.invalidate();
  }
  dispose() { this.set("select", null); this.set("hover", null); }
}
