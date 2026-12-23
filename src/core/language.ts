import { z } from "zod";
import type { Action, Registry } from "./types";
import { describeRegistry } from "./ModelInspector";
import { validateAction } from "./reducer";

/** Flat on purpose: one simple shape is easier for a model to fill than a union of nineteen. */
export const LanguageReply = z.object({
  intent: z.enum(["act", "generate", "answer"]),
  say: z.string().describe("One short plain sentence for the person."),
  prompt: z.string().nullable().describe("For generate: what to model."),
  actions: z.array(z.object({
    type: z.enum(["joint", "spin", "light", "color", "visible", "isolate", "floor", "explode", "xray", "internals", "clip", "view", "focus", "turntable", "zoom", "mood", "reset"]),
    targets: z.array(z.string()).nullable(),
    value: z.number().nullable(),
    on: z.boolean().nullable(),
    color: z.string().nullable(),
    name: z.string().nullable(),
  })),
});
export type LanguageReply = z.infer<typeof LanguageReply>;

export const LANGUAGE_PROMPT = `You control an interactive 3D viewer. Turn the person's request into actions on the loaded model.

Actions (unused fields are null):
- joint: targets = component ids that can "joint"; value = 0 closed to 1 fully open. For a range such as -400..400 deg, 0.5 is centred.
- spin: targets that can "spin"; on; value = speed multiplier or null
- light: targets that can "light"; on; color "#rrggbb" or null; value = brightness 0..2 or null
- color: targets = material names (preferred) or component ids; color "#rrggbb"
- visible: targets; on. isolate: targets, or [] to show everything
- floor: value = floor number, or null for the whole building
- explode: value 0..1. xray: on. internals: on (reveals what is inside)
- clip: name = clip name; on; value = speed or null
- view: name = one of the model's views. focus: targets
- turntable: value = degrees for one move, or on true/false for continuous
- zoom: value = factor above 1 to go closer. mood: name = studio, daylight, dusk or night. reset

Rules:
- Use only ids, materials, clips and views from the model description, and only what each component "can" do.
- If the model has no such part, use intent "answer", no actions, and say so, naming what it can do instead. Never substitute a different part.
- If the person wants a different object, use intent "generate" with a prompt.
- "say" states what now happens, in at most 15 words.`;

export function languageInput(text: string, r: Registry, state: unknown) {
  return `<model>${JSON.stringify(describeRegistry(r))}</model>\n<state>${JSON.stringify(state)}</state>\n<request>${text}</request>`;
}

/** Convert a reply into typed actions. Whatever the registry can't back up is dropped and reported. */
export function toActions(reply: LanguageReply, r: Registry): { actions: Action[]; dropped: string[] } {
  const actions: Action[] = [];
  const dropped: string[] = [];
  for (const a of reply.actions) {
    const t = a.targets ?? [];
    let x: Action | null = null;
    const hex = a.color && /^#[0-9a-f]{6}$/i.test(a.color) ? a.color : undefined;
    switch (a.type) {
      case "joint": x = { type: "joint", targets: t, value: a.value ?? 1 }; break;
      case "spin": x = { type: "spin", targets: t, on: a.on ?? true, speed: a.value ?? undefined }; break;
      case "light": x = { type: "light", targets: t, on: a.on ?? true, color: hex, level: a.value ?? undefined }; break;
      case "color": if (hex) x = t.every((n) => r.materials.some((m) => m.name === n)) ? { type: "color", materials: t, color: hex } : { type: "color", targets: t, color: hex }; break;
      case "visible": x = { type: "visible", targets: t, visible: a.on ?? true }; break;
      case "isolate": x = { type: "isolate", targets: t }; break;
      case "floor": x = { type: "floor", order: a.value }; break;
      case "explode": x = { type: "explode", value: a.value ?? 1 }; break;
      case "xray": x = { type: "xray", on: a.on ?? true }; break;
      case "internals": x = { type: "internals", on: a.on ?? true }; break;
      case "clip": x = { type: "clip", name: a.name ?? "", play: a.on ?? true, speed: a.value ?? undefined }; break;
      case "view": if (a.name && describeRegistry(r).views.includes(a.name)) x = { type: "view", name: a.name }; break;
      case "focus": x = { type: "focus", targets: t }; break;
      case "turntable": x = a.value ? { type: "turntable", degrees: a.value } : { type: "turntable", on: a.on ?? true }; break;
      case "zoom": x = { type: "zoom", factor: Math.min(5, Math.max(0.2, a.value ?? 1.5)) }; break;
      case "mood": if (a.name && ["studio", "daylight", "dusk", "night"].includes(a.name)) x = { type: "mood", mood: a.name as "studio" }; break;
      case "reset": x = { type: "reset" }; break;
    }
    const isolateAll = x?.type === "isolate" && !x.targets.length;
    const err = x ? (isolateAll ? null : validateAction(x, r)) : `Unusable ${a.type} action.`;
    if (err || !x) dropped.push(err ?? "");
    else actions.push(x);
  }
  return { actions, dropped };
}
