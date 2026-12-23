// Turns the Khronos "Car Concept" sample (CC BY 4.0, Eric Chadwick / Darmstadt Graphics Group, based on a
// CC0 model by Unity Fan) into an articulated viewer model. Only metadata, pivots and materials change, apart
// from splitting left/right lamps and removing the Khronos logos, which the licence does not cover.
// Usage: node tools/import/supercar.mjs <path/to/CarConcept.glb>, then npm run models:optimize -- supercar
import { getBounds } from "@gltf-transform/core";
import { KHRMaterialsVariants } from "@gltf-transform/extensions";
import { prune, simplifyPrimitive, weldPrimitive } from "@gltf-transform/functions";
import { MeshoptSimplifier } from "meshoptimizer";
import { mkdir } from "node:fs/promises";
import sharp from "sharp";
import { Matrix4, Quaternion, Vector3 } from "three";
import { createIO } from "../optimize/pipeline.mjs";

const io = await createIO();
const doc = await io.read(process.argv[2]);
const root = doc.getRoot();
const scene = root.getDefaultScene() ?? root.listScenes()[0];
const N = Object.fromEntries(root.listNodes().filter((n) => n.getName()).map((n) => [n.getName(), n]));
const M = Object.fromEntries(root.listMaterials().map((m) => [m.getName() || "Black trim", m]));
const part = (node, name, component) => node.setName(name).setExtras({ ...node.getExtras(), component });

// ---- one finish; the viewer's own colour controls replace the three presets
for (const e of root.listExtensionsUsed()) if (e instanceof KHRMaterialsVariants) e.dispose();
for (const n of root.listNodes()) for (const p of n.getMesh()?.listPrimitives() ?? []) p.setExtension("KHR_materials_variants", null);

// ---- materials
for (const m of root.listMaterials()) {
  if (!m.getName()) m.setName("Black trim");
  if (!["Dashboard"].includes(m.getName())) m.setEmissiveTexture(null).setEmissiveFactor([0, 0, 0]);
  m.setExtension("KHR_materials_emissive_strength", null);
}
M.License.setBaseColorTexture(null).setBaseColorFactor([0.02, 0.02, 0.022, 1]);
M.Rim2.setRoughnessFactor(0.16);
M.Rim1.setBaseColorFactor([0.2, 0.2, 0.215, 1]).setMetallicFactor(1).setRoughnessFactor(0.32);
for (const k of ["Paint 1 Carmine", "Paint 2 Carmine"]) M[k].setNormalScale(0.1); // calmer flake, no sparkle noise when it moves
// Tyre walls: the colour map holds nothing but logos; in the normal map, flatten the two raised ones.
{
  const side = M.Tireside.setBaseColorTexture(null).setBaseColorFactor([0.012, 0.012, 0.012, 1]);
  const tex = side.getNormalTexture();
  const { data, info } = await sharp(tex.getImage()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const half = info.width / 2;
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
    const dx = (x + 0.5 - half) / half, dy = (y + 0.5 - half) / half, r = Math.hypot(dx, dy);
    if (r > 0.84 && r < 0.995 && Math.abs(dy) < Math.abs(dx) * 0.36) data.set([128, 128, 255], (y * info.width + x) * 3);
  }
  tex.setImage(await sharp(data, { raw: { width: info.width, height: info.height, channels: 3 } }).png().toBuffer()).setMimeType("image/png");
}
// Alpha blending instead of transmission: no second scene pass, and it works with the effects chain.
M.Glass.setExtension("KHR_materials_transmission", null).setBaseColorFactor([0.012, 0.016, 0.02, 0.5]).setAlphaMode("BLEND").setRoughnessFactor(0.03);
for (const [k, c] of [["Headlight", [0.72, 0.76, 0.8]], ["Brakelight", [0.2, 0.004, 0.004]], ["Signallight", [0.35, 0.1, 0.01]]]) M[k].setBaseColorFactor([...c, 1]).setRoughnessFactor(0.15);
for (const [k, label] of Object.entries({ "Paint 1 Carmine": "Body", "Paint 2 Carmine": "Trim and roof", "Interior 3 Carmine": "Seats", Rim2: "Wheel faces", Rim1: "Wheel spokes", Brake: "Brake calipers" })) M[k].setExtras({ editable: true, label });

// ---- the wipers alone hold 24,000 triangles
for (const p of N.BodyWindshieldWipers.getMesh().listPrimitives()) { weldPrimitive(p); simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio: 0.12, error: 0.01 }); }

// The source is modelled Z-up under a rotated root. Give a node world-aligned axes without moving anything, so that
// every joint axis, lamp offset and lamp direction below reads as plain X right-to-left, Y up, Z forward.
function square(node) {
  const keep = node.listChildren().map((c) => [c, new Matrix4().fromArray(c.getWorldMatrix())]);
  if (node.getMesh()) {
    const holder = doc.createNode(`${node.getName()}_shell`).setMesh(node.getMesh());
    keep.push([holder, new Matrix4().fromArray(node.getWorldMatrix())]);
    node.setMesh(null).addChild(holder);
  }
  const parent = node.getParentNode();
  const up = parent ? new Matrix4().fromArray(parent.getWorldMatrix()) : new Matrix4();
  const world = new Matrix4().makeTranslation(...node.getWorldTranslation());
  node.setMatrix(up.invert().multiply(world).toArray());
  const inv = world.clone().invert();
  for (const [c, w] of keep) c.setMatrix(inv.clone().multiply(w).toArray());
  return node;
}
square(N.BodyUnderside);
for (const k of ["BodyDoorLColor1", "BodyDoorRColor1", "BodyHood", "BodyRearPanelsColor1", "BodyTaillights"]) square(N[k]);

// ---- body panels
const V = (a) => new Vector3(...a);
const left = N.BodyDoorLColor1, right = N.BodyDoorRColor1;
const wing = V([0.8, 0.6, 0]).normalize().toArray().map((x) => +x.toFixed(4)); // tilted hinge: doors swing out and up
part(left, "Door_Left", { kind: "door", label: "Left door", tags: ["door", "left", "driver", "butterfly door"], group: "Doors", joint: { type: "hinge", axis: [wing[0], -wing[1], 0], min: 0, max: 62 } });
part(right, "Door_Right", { kind: "door", label: "Right door", tags: ["door", "right", "passenger", "butterfly door"], group: "Doors", joint: { type: "hinge", axis: [wing[0], wing[1], 0], min: 0, max: 62 } });
part(N.BodyHood, "Front_Cover", { kind: "hood", label: "Bonnet", tags: ["bonnet", "hood", "frunk", "front cover", "clamshell"], group: "Lids", joint: { type: "hinge", axis: [1, 0, 0], min: 0, max: 48 } });
part(N.BodyRearPanelsColor1, "Rear_Cover", { kind: "trunk", label: "Rear cover", tags: ["boot", "trunk", "engine cover", "tailgate", "clamshell"], group: "Lids", joint: { type: "hinge", axis: [-1, 0, 0], min: 0, max: 42 } });
part(N.BodyUnderside, "Chassis", { kind: "chassis", label: "Chassis and cabin", tags: ["chassis", "underside", "frame", "interior", "cabin"], group: "Body" });

// ---- lamps: one mesh per pair in the source, so split it down the middle
function split(node) {
  const parent = node.getParentNode();
  const world = node.getWorldMatrix();
  const sides = {};
  for (const side of ["Left", "Right"]) {
    const mesh = doc.createMesh(`${node.getName()}_${side}`);
    for (const src of node.getMesh().listPrimitives()) {
      const pos = src.getAttribute("POSITION"), idx = src.getIndices(), keep = [];
      const x = (i) => V(pos.getElement(i, [])).applyMatrix4(new Matrix4().fromArray(world)).x;
      for (let i = 0; i < idx.getCount(); i += 3) {
        const t = [0, 1, 2].map((k) => idx.getScalar(i + k));
        if ((x(t[0]) + x(t[1]) + x(t[2]) > 0) === (side === "Left")) keep.push(...t);
      }
      mesh.addPrimitive(src.clone().setIndices(doc.createAccessor().setType("SCALAR").setArray(new Uint32Array(keep)).setBuffer(root.listBuffers()[0])));
    }
    sides[side] = doc.createNode().setMesh(mesh).setMatrix(node.getMatrix());
    parent.addChild(sides[side]);
  }
  node.dispose();
  return sides;
}
const middle = (n) => { const b = getBounds(n), t = n.getWorldTranslation(); return b.min.map((x, i) => +((x + b.max[i]) / 2 - t[i]).toFixed(3)); };
for (const [side, n] of Object.entries(split(N.BodyHeadlights))) {
  square(n);
  const [x, y, z] = middle(n), s = side.toLowerCase();
  part(n, `Headlight_${side}`, { kind: "headlight", label: `${side} headlight`, tags: ["headlight", "front", s, "light"], group: "Lights", light: { color: "#dfeaff", emissive: 12, lamp: { type: "spot", intensity: 90, distance: 14, angle: 34, penumbra: 0.9, dir: [0, -0.42, 1], offset: [x, y, z + 0.25] } } });
}
for (const [side, n] of Object.entries(split(N.BodyTurnsignalsRear))) part(n, `Indicator_${side}`, { kind: "indicator", label: `${side} indicator`, tags: ["indicator", "turn signal", "blinker", side.toLowerCase()], group: "Lights", light: { color: "#ff8a12", emissive: 9 }, blink: 1.5 });
part(N.BodyTaillights, "Taillights", { kind: "taillight", label: "Taillights", tags: ["taillight", "tail light", "brake light", "rear", "light"], group: "Lights", light: { color: "#ff1a12", emissive: 9 } });
part(N.InteriorSteeringDash, "Dash_Display", { kind: "screen", label: "Driver display", tags: ["display", "screen", "dashboard", "dash"], group: "Interior", material: "Dashboard", useMap: true, on: true, light: { color: "#ffffff", emissive: 2.2 } });

// ---- steering wheel, straightened
const tilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), (-68 * Math.PI) / 180);
N.InteriorSteeringCylinder.setRotation(tilt.toArray());
const column = new Vector3(0, 0.37, -0.93).applyQuaternion(tilt.clone().invert()).normalize(); // up the column, towards the driver
part(N.InteriorSteeringCylinder, "Steering_Wheel", { kind: "steering", label: "Steering wheel", tags: ["steering", "steering wheel"], group: "Interior", joint: { type: "hinge", axis: column.toArray().map((x) => +x.toFixed(4) + 0), min: -400, max: 400 }, rest: 0 });

// ---- wheels: hub (steers, carries the caliper) > wheel (spins). The source has them turned; line them up first.
for (const [end, side] of [["Front", "L"], ["Front", "R"], ["Rear", "L"], ["Rear", "R"]]) {
  const g = N[`Wheel${end}${side}`];
  const name = side === "L" ? "Left" : "Right";
  const parent = g.getParentNode();
  const R = new Quaternion(...g.getRotation());
  const axle = new Vector3(1, 0, 0).applyQuaternion(R); // the axle runs along the group's own X
  const straight = new Quaternion().setFromUnitVectors(axle, new Vector3(Math.sign(axle.x), 0, 0)).multiply(R);
  const hub = doc.createNode(`Hub_${end}_${name}`).setTranslation(g.getTranslation());
  parent.addChild(hub);
  if (end === "Front") hub.setExtras({ component: { kind: "hub", label: `Hub ${end} ${name}`, hidden: true, drivenBy: { node: "Steering_Wheel", ratio: 0.075, axis: [0, 1, 0] } } });
  const pad = N[`Wheel${end}${side}BrakePad`];
  const padHolder = doc.createNode(`Caliper_${end}_${name}`).setRotation(straight.toArray());
  hub.addChild(padHolder);
  padHolder.addChild(pad);
  g.setTranslation([0, 0, 0]).setRotation(straight.toArray());
  hub.addChild(g);
  const spin = new Vector3(1, 0, 0).applyQuaternion(straight.clone().invert()).toArray().map((x) => +x.toFixed(5) + 0);
  part(g, `Wheel_${end}_${name}`, { kind: "wheel", label: `${end} ${name.toLowerCase()} wheel`, tags: ["wheel", "tyre", "tire", "rim", end.toLowerCase(), name.toLowerCase()], group: "Wheels", joint: { type: "spin", axis: spin }, rpm: 90 });
}

scene.setExtras({ model: { title: "Aero concept supercar", category: "vehicle", front: [0, 0, 1], credit: { text: "Car Concept by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH, CC BY 4.0. Changed: articulated, logos removed.", url: "https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept" }, views: { "Driver seat": { position: [0, 0.96, 0.22], target: [0, 0.8, 1.6], inside: true } } } });
await doc.transform(prune({ keepLeaves: false, keepExtras: true }));
await mkdir("build/raw", { recursive: true });
await io.write("build/raw/supercar.glb", doc);
console.log("build/raw/supercar.glb");
