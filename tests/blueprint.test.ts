import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildBlueprint, parseBlueprint } from "@/core/blueprint";
import { interpret } from "@/core/CommandProcessor";
import { inspectModel } from "@/core/ModelInspector";
import { initialParts } from "@/core/reducer";

const text = readFileSync(new URL("./fixtures/desk-fan.json", import.meta.url), "utf8");

describe("blueprints", () => {
  it("become models whose controls match their joints", () => {
    const root = buildBlueprint(parseBlueprint("Here you go:\n" + text));
    const { registry, handles } = inspectModel(root, [], 0);
    const caps = Object.fromEntries(registry.components.map((c) => [c.label, c.capabilities]));
    expect(caps["Tilting head"]).toContain("joint");
    expect(caps["Fan blades"]).toContain("spin");
    expect(caps["Power light"]).toContain("light");
    expect(caps.Base).not.toContain("joint");
    const state = { parts: initialParts(registry, (id) => handles.get(id)?.meta) } as never;
    const spin = interpret("spin the blades", registry, state);
    expect(spin.intent === "act" && spin.actions[0].type).toBe("spin");
  });

  it("explains what is wrong so a model can repair it", () => {
    const b = JSON.parse(text);
    b.parts[3].parent = "Nowhere";
    b.parts[0].mat = "Gold";
    expect(() => parseBlueprint(JSON.stringify(b))).toThrow(/parent Nowhere must be listed before it[\s\S]*|unknown material Gold/);
  });
});
