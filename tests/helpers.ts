import { readFileSync } from "node:fs";
import { Group, Mesh, BufferGeometry, BufferAttribute, MeshStandardMaterial, Object3D } from "three";
import { inspectModel } from "@/core/ModelInspector";

/** Rebuild the node tree of a real GLB from its JSON chunk. Geometry is a stub, the hierarchy and metadata are real. */
export function inspectGlb(name: string) {
  const buf = readFileSync(`public/models/${name}.glb`);
  const json = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString("utf8"));
  const mats = (json.materials ?? []).map((m: any) => Object.assign(new MeshStandardMaterial({ name: m.name }), { userData: m.extras ?? {} }));
  const nodes: Object3D[] = json.nodes.map((n: any) => {
    const o = new Group();
    o.name = n.name;
    o.userData = n.extras ?? {};
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    for (const p of n.mesh !== undefined ? json.meshes[n.mesh].primitives : []) {
      const g = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 1]), 3));
      o.add(new Mesh(g, mats[p.material]));
    }
    return o;
  });
  json.nodes.forEach((n: any, i: number) => n.children?.forEach((c: number) => nodes[i].add(nodes[c])));
  const scene = new Group();
  scene.userData = json.scenes[0].extras ?? {};
  json.scenes[0].nodes.forEach((i: number) => scene.add(nodes[i]));
  const clips = (json.animations ?? []).map((a: any) => ({ name: a.name, duration: 12, tracks: [] }));
  return inspectModel(scene, clips as any);
}
