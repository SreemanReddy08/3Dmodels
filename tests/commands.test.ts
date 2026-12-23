import { describe, expect, it } from "vitest";
import { interpret, suggestions } from "@/core/CommandProcessor";
import { inspectGlb } from "./helpers";

const models = Object.fromEntries(["supercar", "car", "house", "cabinet", "laptop", "gearbox"].map((n) => [n, inspectGlb(n).registry]));
const run = (m: string, t: string) => interpret(t, models[m], { parts: {}, clips: {} });
const act = (m: string, t: string) => { const r = run(m, t); if (r.intent !== "act") throw new Error(`${t} -> ${JSON.stringify(r)}`); return r; };

describe("commands from the brief", () => {
  it("turns on the car's lights, not its indicators or screen", () => {
    const [a] = act("car", "Turn on the lights.").actions as any;
    expect(a).toMatchObject({ type: "light", on: true });
    expect(a.targets).toEqual(expect.arrayContaining(["Headlight_Left", "Headlight_Right"]));
    expect(a.targets.join()).not.toMatch(/Indicator|Display/);
  });
  it("opens the front door of the house only", () => expect(act("house", "Open the front door.").actions).toEqual([{ type: "joint", targets: ["Front_Door"], value: 1 }]));
  it("opens both front doors of the car", () => expect((act("car", "open the front doors").actions[0] as any).targets.sort()).toEqual(["Door_Front_Left", "Door_Front_Right"]));
  it("opens both supercar doors", () => expect((act("supercar", "open the doors").actions[0] as any).targets.sort()).toEqual(["Door_Left", "Door_Right"]));
  it("paints only the supercar body", () => expect(act("supercar", "make the body midnight blue").actions).toMatchObject([{ type: "color", materials: ["Paint 1 Carmine"] }]));
  it("rotates the wheels", () => expect((act("car", "Rotate the wheels.").actions[0] as any).targets).toHaveLength(4));
  it("shows internal components", () => { for (const m of ["laptop", "gearbox", "car"]) expect(act(m, "Show me the internal components.").actions[0]).toEqual({ type: "internals", on: true }); });
  it("paints the body red", () => expect(act("car", "Change the body color to red.").actions[0]).toMatchObject({ type: "color", materials: ["Body paint"] }));
  it("rotates 360 degrees", () => expect(act("car", "Rotate the model 360 degrees.").actions).toEqual([{ type: "turntable", degrees: 360 }]));
  it("opens the second drawer", () => expect(act("cabinet", "Open the second drawer.").actions).toEqual([{ type: "joint", targets: ["Drawer_2"], value: 1 }]));
  it("turns on the building lights, not the television", () => {
    const [a] = act("house", "Turn on the building lights.").actions as any;
    expect(a.targets).toHaveLength(7);
    expect(a.targets).not.toContain("Television");
  });
});

describe("wider language", () => {
  const one = (m: string, t: string, want: object, n = 0) => it(`${m}: ${t}`, () => expect(act(m, t).actions[n]).toMatchObject(want));
  one("car", "open the bonnet and the boot", { type: "joint", targets: ["Boot"], value: 1 }, 1);
  one("car", "open all the doors, the bonnet and the boot", { type: "joint", targets: ["Bonnet"], value: 1 }, 1);
  one("car", "open the hood halfway", { targets: ["Bonnet"], value: 0.5 });
  one("car", "turn on the left indicators", { type: "light", on: true });
  one("car", "close all the doors", { type: "joint", value: 0 });
  one("car", "stop the wheels", { type: "spin", on: false });
  one("car", "make the wheels black", { type: "color", materials: ["Wheel alloy"] });
  one("car", "paint it dark green", { type: "color", materials: ["Body paint"], color: "#006400" });
  one("car", "turn the steering wheel 90 degrees", { type: "joint", targets: ["Steering_Wheel"] });
  one("car", "make it night", { type: "mood", mood: "night" });
  one("car", "view from the back", { type: "view", name: "back" });
  one("car", "show me the back", { type: "view", name: "back" });
  one("house", "show the front of the house", { type: "view", name: "front" });
  one("car", "turn off the headlights", { type: "light", on: false });
  one("car", "hide the left front door", { type: "visible", targets: ["Door_Front_Left"], visible: false });
  one("car", "sit in the driver seat", { type: "view", name: "Driver seat" });
  one("house", "turn on the kitchen light", { type: "light", targets: ["Light_Kitchen"] });
  one("house", "switch off all the lights", { type: "light", on: false });
  one("house", "open the bedroom window", { type: "joint" });
  one("house", "show the ground floor", { type: "floor", order: 0 });
  one("house", "take me to the kitchen", { type: "view", name: "Kitchen" });
  one("house", "make the living room light blue", { type: "light", targets: ["Light_Living"] });
  one("house", "turn on the tv", { type: "light", targets: ["Television"] });
  one("cabinet", "open the top and bottom drawers", { type: "joint", targets: ["Drawer_3"] }, 1);
  one("cabinet", "pull out the bottom drawer 30%", { targets: ["Drawer_3"], value: 0.3 });
  one("cabinet", "dim the lamp", { type: "light", level: 0.35 });
  one("laptop", "close the lid", { type: "joint", targets: ["Lid"], value: 0 });
  one("laptop", "turn off the display", { type: "light", targets: ["Display"], on: false });
  one("laptop", "spin the fans", { type: "spin", on: true });
  one("gearbox", "start the motor", { type: "spin", on: true });
  one("gearbox", "start the machine", { type: "clip", name: "Run", play: true });
  one("gearbox", "stop the gears", { type: "spin", on: false });
  one("gearbox", "remove the front cover", { type: "joint", targets: ["Front_Cover"], value: 1 });
  one("gearbox", "isolate the output gear", { type: "isolate", targets: ["Output_Gear"] });
  one("gearbox", "take it apart", { type: "explode", value: 1 });
});

describe("refuses what the model can't do", () => {
  it.each([["car", "open the sunroof"], ["cabinet", "open the fifth drawer"], ["gearbox", "open the windows"], ["car", "open the third door on the roof"]])("%s: %s", (m, t) => {
    const r = run(m, t);
    if (r.intent === "act") { expect(r.actions).toEqual([]); expect(r.sure).toBe(false); }
  });
  it("cabinet has no wheels to spin", () => { const r = run("cabinet", "spin the wheels"); expect(r.intent === "act" ? r.actions : []).toEqual([]); });
});

describe("model requests", () => {
  it.each([["generate a vintage motorbike", "generate"], ["create an articulated desk lamp", "generate"], ["show me a house", "library"], ["make a robot dog", "generate"], ["load the gearbox", "library"], ["open the house model", "library"], ["show me the laptop", "library"], ["open the supercar model", "library"], ["show me the sports car", "library"]])("%s", (t, intent) => expect(run("car", t).intent).toBe(intent));
  it("does not swap the model for a missing part", () => expect(["unknown", "act"]).toContain(run("car", "open the sunroof").intent));
  it("keeps the wording", () => expect(run("car", "Generate a Vintage red Motorbike.")).toEqual({ intent: "generate", prompt: "Vintage red Motorbike" }));
});

it("every suggestion is understood by its own model", () => {
  for (const [m, r] of Object.entries(models)) for (const s of suggestions(r)) { const x = run(m, s); expect(x.intent === "act" && x.actions.length > 0 && x.sure, `${m}: ${s} -> ${JSON.stringify(x)}`).toBe(true); }
});
