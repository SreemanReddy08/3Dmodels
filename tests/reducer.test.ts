import { describe, expect, it } from "vitest";
import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial } from "three";
import { initialParts, reduce, validateAction } from "@/core/reducer";
import { inspectModel } from "@/core/ModelInspector";
import { useViewer } from "@/state/store";
import { inspectGlb } from "./helpers";

const stateFor = (name: string) => { const m = inspectGlb(name); return { ...useViewer.getState(), registry: m.registry, parts: initialParts(m.registry, (id) => m.handles.get(id)?.meta), clips: Object.fromEntries(m.registry.clips.map((c) => [c.name, { playing: false, speed: 1 }])) }; };

describe("reducer", () => {
  it("gears on one clip always turn together", () => {
    const s = stateFor("gearbox");
    const n = reduce(s, { type: "spin", targets: ["Output_Gear"], on: true });
    expect(n.clips!.Run.playing).toBe(true);
    expect(n.parts!.Input_Gear.spinning).toBe(true);
  });
  it("showing the ground floor removes what is above it", () => {
    const p = reduce(stateFor("house"), { type: "floor", order: 0 }).parts!;
    expect([p.Ground_Floor.visible, p.First_Floor.visible, p.Roof_Assembly.visible]).toEqual([true, false, false]);
  });
  it("isolating keeps nested parts", () => {
    const p = reduce(stateFor("house"), { type: "isolate", targets: ["Ground_Floor"] }).parts!;
    expect(p.Front_Door.ghost).toBe(false);
    expect(p.Window_U_1.ghost).toBe(true);
  });
  it("lid starts open, display starts on", () => { const p = stateFor("laptop").parts; expect(p.Lid.value).toBeCloseTo(108 / 125); expect(p.Display.on).toBe(true); });
  it("rejects invalid targets", () => {
    const r = stateFor("car").registry!;
    expect(validateAction({ type: "joint", targets: ["Headlight_Left"], value: 1 }, r)).toMatch(/can't be opened/);
    expect(validateAction({ type: "spin", targets: ["Nope"], on: true }, r)).toBeTruthy();
    expect(validateAction({ type: "clip", name: "Run", play: true }, r)).toBeTruthy();
  });
});

describe("inspecting files without our metadata", () => {
  const mesh = (g: any, name: string) => { const m = new Mesh(g, new MeshStandardMaterial({ name: "m" })); m.name = name; return m; };
  const scene = (...o: any[]) => { const g = new Group(); g.add(...o); return inspectModel(g, []).registry; };
  it("a round wheel spins, a square one does not", () => {
    const r = scene(mesh(new CylinderGeometry(1, 1, 0.3, 32).rotateX(Math.PI / 2), "wheel_FL"), mesh(new BoxGeometry(1, 2, 0.3), "wheel_box"));
    expect(r.byId.wheel_FL.capabilities).toContain("spin");
    expect(r.byId.wheel_FL.label).toBe("Wheel front left");
    expect(r.byId.wheel_box.capabilities).not.toContain("spin");
  });
  it("a door needs its origin on the hinge", () => {
    const r = scene(mesh(new BoxGeometry(1, 2, 0.05).translate(0.5, 0, 0), "Door_A"), mesh(new BoxGeometry(1, 2, 0.05), "Door_B"));
    expect(r.byId.Door_A.capabilities).toContain("joint");
    expect(r.byId.Door_B.capabilities).not.toContain("joint");
  });
  it("unnamed parts get no motion", () => expect(scene(mesh(new BoxGeometry(), "Object_4"), mesh(new BoxGeometry(), "Object_5")).components.every((c) => !c.capabilities.some((x) => ["joint", "spin", "light"].includes(x)))).toBe(true));
});
