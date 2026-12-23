import type CameraControlsImpl from "camera-controls";
import gsap from "gsap";
import { Box3, PerspectiveCamera, Vector3 } from "three";
import type { ModelMeta, Vec3 } from "./types";

/** A long lens flatters objects; standing in a room or a driver's seat needs a wide one. */
export const FOV = 24;
const FOV_INSIDE = 64;

/** All camera moves go through here: presets, part focus, room views and zoom. */
export class CameraManager {
  private box = new Box3();
  private front = new Vector3(0, 0, 1);
  private views: NonNullable<ModelMeta["views"]> = {};
  private offset = new Vector3();
  private spread = 0;
  inset = { right: 0, bottom: 0, top: 0 };

  constructor(private controls: CameraControlsImpl, private camera: PerspectiveCamera, private viewport: () => { width: number; height: number }, private invalidate: () => void) {
    controls.smoothTime = 0.32;
    controls.draggingSmoothTime = 0.08;
    controls.dollyToCursor = false;
  }

  frame(box: Box3, meta: ModelMeta, offset: Vector3) {
    this.box.copy(box).translate(offset);
    this.offset.copy(offset);
    this.front.set(...(meta.front ?? ([0, 0, 1] as Vec3)));
    this.views = meta.views ?? {};
    this.spread = 0;
    const r = this.box.getSize(new Vector3()).length();
    this.camera.near = r / 400;
    this.camera.far = r * 40;
    this.camera.updateProjectionMatrix();
    this.orbitLimits();
  }

  private orbitLimits() {
    const r = this.box.getSize(new Vector3()).length();
    this.controls.minDistance = r * 0.12;
    this.controls.maxDistance = r * 4;
  }

  /** Distance that fits a box from a direction, inside the area the panels leave free. */
  private distance(box: Box3, dir: Vector3, pad: number) {
    const { width, height } = this.viewport();
    const w = Math.max(120, width - this.inset.right);
    const h = Math.max(120, height - this.inset.bottom - this.inset.top);
    const t = Math.tan((FOV * Math.PI) / 360);
    const right = new Vector3(0, 1, 0).cross(dir).normalize();
    if (!right.lengthSq()) right.set(1, 0, 0);
    const up = dir.clone().cross(right).normalize();
    const s = box.getSize(new Vector3()).multiplyScalar(0.5);
    const half = (a: Vector3) => Math.abs(a.x) * s.x + Math.abs(a.y) * s.y + Math.abs(a.z) * s.z;
    const depth = half(dir);
    // px per tan-unit is height / 2 / t
    return pad * Math.max((half(up) * height * 1) / (h * t), (half(right) * height) / (w * t)) + depth * 0.75;
  }

  private lens(fov: number, smooth: boolean) {
    gsap.to(this.camera, { fov, duration: smooth ? 0.9 : 0, ease: "power2.inOut", overwrite: "auto", onUpdate: () => { this.camera.updateProjectionMatrix(); this.invalidate(); } });
  }

  private look(target: Vector3, dir: Vector3, dist: number, smooth: boolean) {
    this.orbitLimits();
    this.lens(FOV, smooth);
    const { height } = this.viewport();
    const perPx = (2 * dist * Math.tan((FOV * Math.PI) / 360)) / height;
    const p = target.clone().addScaledVector(dir, dist);
    void this.controls.setFocalOffset((this.inset.right / 2) * perPx, ((this.inset.bottom - this.inset.top) / 2) * perPx, 0, smooth);
    void this.controls.setLookAt(p.x, p.y, p.z, target.x, target.y, target.z, smooth);
  }

  view(name: string, smooth = true): boolean {
    const custom = this.views[name];
    if (custom) {
      const p = new Vector3(...custom.position).add(this.offset);
      const t = new Vector3(...custom.target).add(this.offset);
      if (custom.inside) {
        // Pivot just ahead of the eye, so dragging looks around the room.
        const eye = t.sub(p).normalize().multiplyScalar(0.05).add(p);
        this.controls.minDistance = this.controls.maxDistance = 0.05;
        this.lens(FOV_INSIDE, smooth);
        void this.controls.setFocalOffset(0, 0, 0, smooth);
        void this.controls.setLookAt(p.x, p.y, p.z, eye.x, eye.y, eye.z, smooth);
      } else { const d = p.clone().sub(t); this.look(t, d.clone().normalize(), d.length(), smooth); }
      return true;
    }
    const f = this.front.clone().setY(0).normalize();
    const left = new Vector3(0, 1, 0).cross(f);         // the model's own left
    const up = new Vector3(0, 1, 0);
    const dirs: Record<string, Vector3> = {
      hero: f.clone().multiplyScalar(0.8).addScaledVector(left, 0.62).addScaledVector(up, 0.3),
      front: f.clone().addScaledVector(up, 0.12), back: f.clone().negate().addScaledVector(up, 0.12),
      left: left.clone().addScaledVector(up, 0.1), right: left.clone().negate().addScaledVector(up, 0.1),
      top: up.clone().addScaledVector(f, 0.001), floor: f.clone().multiplyScalar(0.55).addScaledVector(left, 0.2).addScaledVector(up, 0.95),
    };
    const dir = dirs[name];
    if (!dir) return false;
    dir.normalize();
    this.look(this.box.getCenter(new Vector3()), dir, this.distance(this.box, dir, name === "hero" ? 1.08 : 1.14) * (1 + this.spread * 0.5), smooth);
    return true;
  }

  /** Frame a part from its outer side, blended with where the viewer already stands. */
  focus(box: Box3, axis?: Vector3) {
    if (box.isEmpty()) return;
    const c = box.getCenter(new Vector3());
    const dir = axis?.clone() ?? c.clone().sub(this.box.getCenter(new Vector3())).normalize();
    const here = this.camera.position.clone().sub(c).normalize();
    dir.multiplyScalar(axis ? 1 : 0.8).addScaledVector(here, axis ? 0.45 : 0.8).normalize();
    if (!axis) dir.y = Math.max(dir.y, 0.12);
    this.look(c, dir.normalize(), Math.max(this.distance(box, dir, 1.7), this.box.getSize(new Vector3()).length() * 0.2), true);
  }

  /** Step back as the model comes apart. */
  explode(amount: number) { this.spread = amount; this.view("hero"); }

  zoom(factor: number) { void this.controls.dollyTo(this.controls.distance / factor, true); }
}
