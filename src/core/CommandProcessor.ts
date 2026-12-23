import { LIBRARY } from "@/data/library";
import { Color } from "three";
import type { Action, Capability, Component, Mood, Registry } from "./types";
import { clamp01, validateAction } from "./reducer";
import type { ViewerState } from "@/state/store";

/** "the house" or "the house model" names a sample; "the sunroof" is a part, even if this model lacks one. */
const onShelf = (what: string) => LIBRARY.some((m) => m.words.includes(what.trim().replace(/ (3d )?model$/, "")));

export type Interpretation =
  | { intent: "act"; actions: Action[]; say: string; sure: boolean }
  | { intent: "generate"; prompt: string }
  | { intent: "library"; query: string }
  | { intent: "unknown"; say: string };

const SYN: Record<string, string> = {
  tyre: "wheel", tire: "wheel", rim: "wheel", hood: "bonnet", frunk: "bonnet", trunk: "boot", tailgate: "boot", rear: "back", "1st": "first", "2nd": "second", "3rd": "third", one: "first", two: "second", three: "third",
  "1": "first", "2": "second", "3": "third", lamp: "light", bulb: "light", tv: "television", blinker: "indicator", monitor: "screen", display: "screen", mainboard: "motherboard", upstair: "upper", downstair: "ground", cog: "gear", cupboard: "cupboard", lounge: "living", sash: "window", entrance: "front",
  headlamp: "headlight", taillamp: "taillight", colour: "color", colours: "color", grey: "gray",
};
const QUAL = new Set(["left", "right", "front", "back", "top", "middle", "bottom", "upper", "ground", "lower", "first", "second", "third", "side", "inside", "outside"]);
const STOP = new Set("the a an my its it's of to on in at for with please can could you would i want me now all every both each up down out off this that these those from by into car's model's let make turn switch open close shut show hide start stop set put go bit little slightly fully completely half way halfway percent degrees degree again back's just then also so is are be lights' rotate spin move part parts component components piece it them".split(" "));

const singular = (w: string) => (w.length > 3 && /[^s]s$/.test(w) ? (/(ches|shes|xes)$/.test(w) ? w.slice(0, -2) : w.slice(0, -1)) : w);
const norm = (w: string) => { const s = singular(w.toLowerCase()); return SYN[s] ?? s; };
const wordsOf = (s: string) => s.toLowerCase().replace(/([a-z])light\b/g, (m, a, i, str) => (/(head|tail|back)light/.test(str.slice(Math.max(0, i - 3), i + 6)) ? m : `${a} light`)).replace(/[^a-z0-9#%.\-\s]/g, " ").split(/\s+/).filter(Boolean);

const vocabCache = new WeakMap<Component, Set<string>>();
function vocab(c: Component): Set<string> {
  let v = vocabCache.get(c);
  if (!v) {
    v = new Set([c.kind, ...c.tags, c.label].flatMap(wordsOf).map(norm));
    vocabCache.set(c, v);
  }
  return v;
}

const COLORS: Record<string, string> = {
  gold: "#c79a3b", "warm white": "#ffd9a8", "cool white": "#dbe8ff", "racing green": "#14432f", "british racing green": "#14432f", charcoal: "#2b2e31", cream: "#efe6d2", burgundy: "#5e1224", copper: "#b8693d", bronze: "#8f6a3a", graphite: "#3a3d40",
  red: "#c0201a", blue: "#1f4fc4", green: "#2c7a45", yellow: "#efbd1f", orange: "#e8661c", black: "#0c0d0e", white: "#f2f2ef", silver: "#c3c7ca", gray: "#7c8083", purple: "#6a3aa8", pink: "#e58aa6", brown: "#6e4527", navy: "#16264f", teal: "#157a7c", warm: "#ffc98a", cool: "#cfe0ff",
};
export function findColor(text: string): { name: string; hex: string } | null {
  const hex = text.match(/#[0-9a-f]{6}\b|#[0-9a-f]{3}\b/i);
  if (hex) return { name: hex[0], hex: hex[0] };
  const t = text.toLowerCase().replace(/grey/g, "gray");
  const names = Object.keys(COLORS).sort((a, b) => b.length - a.length);
  const mod = t.match(/\b(light|dark|pale|deep|sky|midnight|royal|forest|olive|hot|steel|slate)\s+(\w+)/);
  if (mod && mod[1] + mod[2] in Color.NAMES) return { name: mod[0], hex: `#${new Color(mod[1] + mod[2]).getHexString()}` };
  for (const n of names) if (new RegExp(`\\b${n}\\b`).test(t)) return { name: n, hex: COLORS[n] };
  for (const w of t.split(/\W+/)) if (w.length > 2 && w in Color.NAMES) return { name: w, hex: `#${new Color(w).getHexString()}` };
  return null;
}

interface Match { parts: Component[]; missing: string[]; nouns: string[] }

/** Resolve words to parts. Every noun must be accounted for, otherwise the match is refused. */
export function matchParts(text: string, r: Registry, cap: Capability | null, extraStop: string[] = []): Match {
  const own = new Set([...wordsOf(r.category), ...wordsOf(r.title)].map(norm));
  const generic = new Set(["model", "object", "thing", "whole", "entire", "room", ...own]);
  const stop = new Set(extraStop.map(norm));
  const toks = wordsOf(text).filter((w) => !STOP.has(w) && !/^[\d.]+%?$/.test(w) || SYN[w]).map(norm).filter((w) => !STOP.has(w) && !stop.has(w));
  const pool = r.components.filter((c) => !cap || c.capabilities.includes(cap));
  let quals = toks.filter((t) => QUAL.has(t));
  let nouns = toks.filter((t) => !QUAL.has(t));
  const known = (w: string) => pool.some((c) => vocab(c).has(w));
  nouns = nouns.filter((n) => known(n) || !generic.has(n));
  const missing = nouns.filter((n) => !known(n));
  if (missing.length) return { parts: [], missing, nouns };
  let parts = pool.filter((c) => nouns.every((n) => vocab(c).has(n)));
  // "body" style nouns that are also qualifiers' owners: prefer parts whose label leads with the noun
  if (nouns.length && nouns.join() !== "light") {
    const exact = parts.filter((c) => nouns.every((n) => wordsOf(c.label).map(norm).includes(n) || norm(c.kind) === n));
    if (exact.length) parts = exact;
  }
  if (!nouns.length && !quals.length) return { parts: [], missing: [], nouns };
  const ordinals = ["first", "second", "third"];
  for (const q of quals) {
    const hit = parts.filter((c) => vocab(c).has(q));
    if (hit.length) parts = hit;
    else if (ordinals.includes(q) && nouns.length && parts[ordinals.indexOf(q)]) parts = [parts[ordinals.indexOf(q)]];
    else if (nouns.length) return { parts: [], missing: [q], nouns };
  }
  if (!nouns.length && !quals.some((q) => parts.some((c) => vocab(c).has(q)))) parts = [];
  // "the front door" of a house is the one called exactly that
  if (parts.length > 1 && quals.length) {
    const want = [...quals, ...nouns].sort().join(" ");
    const one = parts.filter((c) => wordsOf(c.label).map(norm).sort().join(" ") === want);
    if (one.length === 1) parts = one;
  }
  return { parts, missing: [], nouns };
}

const amount = (t: string): number | null => {
  const p = t.match(/(\d+(?:\.\d+)?)\s*(%|percent)/);
  if (p) return clamp01(Number(p[1]) / 100);
  if (/\bhalf(way)?\b/.test(t)) return 0.5;
  if (/\bquarter\b/.test(t)) return 0.25;
  if (/\b(slightly|a (little|bit)|ajar|crack)\b/.test(t)) return 0.2;
  return null;
};
const degrees = (t: string): number | null => { const m = t.match(/(-?\d+(?:\.\d+)?)\s*(°|deg)/); return m ? Number(m[1]) : null; };

const listNames = (cs: { label: string }[], n = 3) => {
  const l = cs.map((c) => c.label.toLowerCase());
  return l.length <= n ? l.join(l.length === 2 ? " and " : ", ") : `${l.slice(0, n - 1).join(", ")} and ${l.length - n + 1} more`;
};
/** "4 doors" beats listing four names. */
const phrase = (cs: Component[]) => {
  if (cs.length === 1) return `the ${cs[0].label.toLowerCase()}`;
  const g = new Set(cs.map((c) => c.group));
  if (cs.length > 2 && g.size === 1) return `${cs.length} ${[...g][0].toLowerCase()}`;
  return `the ${listNames(cs)}`;
};

const VERB = /\b(open|close|shut|lift|raise|lower|pull|push|slide|turn|switch|light|activate|deactivate|enable|disable|flash|blink|rotate|spin|start|stop|run|pause|play|show|hide|reveal|isolate|focus|zoom|look|go|view|explode|disassemble|assemble|paint|colou?r|change|make|set|reset|dim|brighten|remove|take|put|tilt|steer|select|highlight|x-?ray|see|enter|drive|roll)\b/;

function clause(t: string, r: Registry, s: Pick<ViewerState, "parts" | "clips">): { actions: Action[]; say: string } | { fail: string } | null {
  const has = (re: RegExp) => re.test(t);
  const ids = (cs: Component[]) => cs.map((c) => c.id);
  const color = findColor(t);

  // ---- whole-scene commands
  if (has(/^(reset|start over|undo everything|put (it|everything) back( together)?|back to (the )?(start|normal|default))/)) return { actions: [{ type: "reset" }], say: "Everything is back where it started." };
  if (has(/\b(explode|exploded|disassemble|take (it |the \w+ )?apart|pull (it )?apart)\b/)) return { actions: [{ type: "explode", value: amount(t) ?? 1 }], say: "Taken apart." };
  if (has(/\b(assemble|reassemble|implode)\b/)) return { actions: [{ type: "explode", value: 0 }], say: "Put back together." };
  if (has(/\bx-?ray\b|see[- ]through|transparent/)) { const on = !has(/\b(off|stop|no|disable)\b/); return { actions: [{ type: "xray", on }], say: on ? "Outer parts are see-through." : "Outer parts are solid again." }; }
  if (has(/\b(internal|internals|inside|insides|inner (parts|workings)|under the (cover|case|housing)|what'?s in(side)?)\b/) && !has(/\b(light|door|lamp)s?\b/)) {
    const on = !has(/\b(hide|close|off)\b/);
    return { actions: [{ type: "internals", on }], say: on ? "Here is the inside." : "Closed up again." };
  }
  const mood = has(/\b(night ?time|night|dark(ness)? (mode|scene)|at night)\b/) ? "night" : has(/\b(dusk|sunset|evening)\b/) ? "dusk" : has(/\b(day ?light|day ?time|sunny|outdoors?|noon)\b/) ? "daylight" : has(/\bstudio\b/) ? "studio" : null;
  if (mood && !has(/\b(open|close|door|window)\b/)) return { actions: [{ type: "mood", mood: mood as Mood }], say: `Scene lighting set to ${mood}.` };
  if (has(/\bzoom (in|closer)|closer\b/) && !matchParts(t, r, null, ["zoom", "closer", "in"]).parts.length) return { actions: [{ type: "zoom", factor: 1.5 }], say: "Closer." };
  if (has(/\bzoom out|further|farther\b/)) return { actions: [{ type: "zoom", factor: 0.66 }], say: "Further back." };

  // ---- rooms and saved views
  const room = r.views.find((v) => new RegExp(`\\b${v.toLowerCase().split(" ")[0]}\\b`).test(t));
  if (room && has(/\b(go|enter|walk|step|take me|look|show|see|view|sit|inside|navigate|visit)\b/) && !has(/\b(light|door|window|furniture)s?\b/)) return { actions: [{ type: "view", name: room }], say: `Now in: ${room.toLowerCase()}.` };
  const side = t.match(/\b(front|back|rear|left|right|side|top|above|overhead|three[- ]quarter|default)\b(?=.*\b(?:view|angle|side|camera)\b)|\bfrom (?:the )?(front|back|rear|left|right|side|top|above)\b|\b(?:view|camera|look at it)\b.*\b(front|back|rear|left|right|side|top)\b|\b(?:show|see)\b(?: me)?(?: the| its)? (front|back|rear|side|left side|right side|top)(?: of (?:it|the \w+))?$/);
  if (side) {
    const n = (side[1] ?? side[2] ?? side[3] ?? side[4]).replace(" side", "");
    const v = ({ rear: "back", side: "left", above: "top", overhead: "top", "three-quarter": "hero", "three quarter": "hero", default: "hero" } as Record<string, string>)[n] ?? n;
    return { actions: [{ type: "view", name: v }], say: `${v[0].toUpperCase() + v.slice(1)} view.` };
  }

  // ---- floors of a building
  const floors = r.components.filter((c) => c.assembly && c.kind === "floor");
  if (floors.length && has(/\b(floors?|storey|story|upstairs|downstairs|level|building|house)\b/) && has(/\b(show|see|explore|view|only|go|look|isolate|visit)\b/)) {
    if (has(/\b(whole|entire|all|full)\b/)) return { actions: [{ type: "floor", order: null }], say: "The whole building." };
    const { parts } = matchParts(t, r, null, ["show", "see", "explore", "view", "only", "look", "visit", "level", "isolate"]);
    const f = parts.find((p) => p.assembly) ?? (has(/upstairs|upper|second/) ? floors.at(-1) : has(/downstairs|ground|lower/) ? floors[0] : undefined);
    if (f) return { actions: [{ type: "floor", order: f.order ?? 0 }], say: `Showing the ${f.label.toLowerCase()} with everything above it removed.` };
  }

  // ---- colour and light colour
  if (color && !has(/\b(open|close|hide)\b/)) {
    const rest = t.replace(color.name, " ").replace(/\bgrey\b/g, " ");
    const skip = ["change", "paint", "color", "colour", "give", "warm", "cool"];
    const lamps = matchParts(rest, r, "light", skip);
    if (lamps.parts.length && has(/\blights?|lamps?|leds?|backlight|screen|glow\b/)) return { actions: [{ type: "light", targets: ids(lamps.parts), on: true, color: color.hex }], say: `${cap1(phrase(lamps.parts))} now ${lamps.parts.length > 1 ? "glow" : "glows"} ${color.name}.` };
    const toks = wordsOf(rest).filter((w) => !STOP.has(w)).map(norm).filter((w) => !skip.includes(w));
    const mat = r.materials.filter((m) => toks.length && toks.every((k) => wordsOf(`${m.label} ${m.name}`).map(norm).includes(k)));
    const anyMat = mat.length ? mat : r.materials.filter((m) => toks.some((k) => wordsOf(m.label).map(norm).includes(k)));
    const parts = matchParts(rest, r, "color", skip).parts;
    if (mat.length || (anyMat.length && !parts.length)) { const ms = mat.length ? mat : anyMat; return { actions: [{ type: "color", materials: ms.map((m) => m.name), color: color.hex }], say: `${ms.map((m) => m.label).join(", ")} set to ${color.name}.` }; }
    if (parts.length) return { actions: [{ type: "color", targets: ids(parts), color: color.hex }], say: `Painted ${phrase(parts)} ${color.name}.` };
    const generic = new Set([...wordsOf(r.title), ...wordsOf(r.category), "model", "body", "it", "thing", "object"].map(norm));
    if (r.materials.length && toks.every((k) => generic.has(k))) return { actions: [{ type: "color", materials: [r.materials[0].name], color: color.hex }], say: `${r.materials[0].label} set to ${color.name}.` };
    return { fail: `I can recolour ${listNames(r.materials.map((m) => ({ label: m.label })), 5)} on this model.` };
  }

  const off = has(/\b(off|stop|deactivate|disable|pause|halt|kill|end)\b/);

  // ---- motion that never ends: wheels, fans, gears, clips
  if (has(/\b(rotate|spin|turn|start|stop|run|pause|play|activate|drive|roll|halt|power)\b/) && !has(/\b(lights?|lamps?|headlights?|screen|display|backlight|indicators?)\b/)) {
    const skip = ["start", "run", "pause", "play", "activate", "drive", "roll", "halt", "power", "animation", "motion", "running", "spinning", "faster", "slower", "slowly", "fast", "quickly", "slow", "degree", "around", "clockwise"];
    const fast = has(/\b(fast|faster|quickly|full speed)\b/) ? 2.5 : has(/\b(slow|slowly|slower)\b/) ? 0.4 : undefined;
    const spin = matchParts(t, r, "spin", skip);
    if (spin.parts.length) return { actions: [{ type: "spin", targets: ids(spin.parts), on: !off, speed: fast }], say: off ? `Stopped ${phrase(spin.parts)}.` : `${cap1(phrase(spin.parts))} ${spin.parts.length > 1 ? "are" : "is"} turning.` };
    const deg = degrees(t);
    const joint = matchParts(t, r, "joint", [...skip, "tilt"]);
    if (joint.parts.length && has(/\b(rotate|turn|spin)\b/)) {
      const list = joint.parts.filter((p) => p.joint!.type === "hinge");
      if (list.length) {
        const c = list[0];
        const dirLeft = has(/\bleft\b/) && !vocab(c).has("left");
        const target = deg ?? (c.joint!.max > 120 && c.joint!.min < 0 ? 180 : c.joint!.max);
        const value = (Math.min(c.joint!.max, Math.max(c.joint!.min, dirLeft ? -target : target)) - c.joint!.min) / (c.joint!.max - c.joint!.min);
        return { actions: [{ type: "joint", targets: ids(list), value }], say: `Turned ${phrase(list)}.` };
      }
    }
    const own = [...wordsOf(r.title), ...wordsOf(r.category), "it", "model", "everything", "machine", "motor", "engine", "whole", "object", "animation", "animations"].map(norm);
    const left = wordsOf(t).filter((w) => !STOP.has(w) && !/^[\d.°]+$/.test(w)).map(norm).filter((w) => !skip.includes(w) && !own.includes(w) && !["degree", "deg", "around", "full", "circle"].includes(w));
    if (!left.length || r.clips.some((c) => t.includes(c.name.toLowerCase()))) {
      if (has(/\b(rotate|spin|turn)\b/) && !has(/\b(motor|machine|engine|gears?|on)\b/)) {
        if (off) return { actions: [{ type: "turntable", on: false }], say: "Stopped." };
        return deg !== null || has(/\bfull circle|once\b/) ? { actions: [{ type: "turntable", degrees: deg ?? 360 }], say: `Rotating ${deg ?? 360} degrees.` } : { actions: [{ type: "turntable", on: true }], say: "Turning slowly. Say “stop” to hold it." };
      }
      if (r.clips.length) return { actions: r.clips.map((c) => ({ type: "clip" as const, name: c.name, play: !off, speed: fast })), say: off ? "Winding down." : "Running." };
      const spinners = r.components.filter((c) => c.capabilities.includes("spin"));
      if (spinners.length) return { actions: [{ type: "spin", targets: ids(spinners), on: !off, speed: fast }, ...(off ? [{ type: "turntable" as const, on: false }] : [])], say: off ? "Stopped." : `${cap1(phrase(spinners))} are turning.` };
      if (off) return { actions: [{ type: "turntable", on: false }], say: "Stopped." };
    }
  }

  // ---- lights and screens
  if (has(/\b(turn|switch|light|lights|activate|deactivate|enable|disable|flash|blink|dim|brighten|power|lamps?|on|off)\b/)) {
    const skip = ["activate", "deactivate", "enable", "disable", "flash", "blink", "dim", "brighten", "power", "brighter", "dimmer", "signal", ...(has(/\b(lights?|lamps?|bulbs?)\b/) ? [] : ["light"])];
    const m = matchParts(t, r, "light", skip);
    let parts = m.parts;
    if (!parts.length && !m.missing.length && has(/\blights?\b/)) parts = r.components.filter((c) => c.capabilities.includes("light") && vocab(c).has("light"));
    if (parts.length) {
      if (has(/\b(dim|dimmer|brighten|brighter)\b/)) { const level = amount(t) ?? (has(/\bdim/) ? 0.35 : 1.6); return { actions: [{ type: "light", targets: ids(parts), on: true, level }], say: `${has(/\bdim/) ? "Dimmed" : "Brightened"} ${phrase(parts)}.` }; }
      return { actions: [{ type: "light", targets: ids(parts), on: !off }], say: `Switched ${off ? "off" : "on"} ${phrase(parts)}.` };
    }
    if (has(/\blights?\b/) && !r.components.some((c) => c.capabilities.includes("light"))) return { fail: "This model has no lights." };
  }

  // ---- doors, drawers, lids, covers
  if (has(/\b(open|close|shut|lift|raise|lower|pull|push|slide|remove|take|put|tilt|steer|extend|retract)\b/)) {
    const shut = has(/\b(close|shut|lower|push|put|retract)\b/);
    const m = matchParts(t, r, "joint", ["lift", "raise", "lower", "pull", "push", "slide", "remove", "take", "tilt", "steer", "extend", "retract", "wide"]);
    let parts = m.parts;
    if (!parts.length && !m.missing.length && has(/\b(everything|all|it)\b/)) parts = r.components.filter((c) => c.capabilities.includes("joint") && !c.assembly && !(c.joint!.min < 0));
    if (parts.length) {
      const deg = degrees(t);
      const j = parts[0].joint!;
      const value = deg !== null && j.type === "hinge" ? clamp01((deg - j.min) / (j.max - j.min)) : shut ? 1 - (amount(t) ?? 1) : (amount(t) ?? 1);
      return { actions: [{ type: "joint", targets: ids(parts), value }], say: `${shut ? "Closed" : value < 1 ? "Partly opened" : "Opened"} ${phrase(parts)}.` };
    }
    const can = r.components.filter((c) => c.capabilities.includes("joint"));
    const thing = m.missing[0];
    return { fail: can.length ? `This model has no ${thing ? `“${thing}”` : "such part"} to open. It can open ${listNames(can, 5)}.` : "Nothing on this model is built to open." };
  }

  // ---- visibility and focus
  if (has(/\b(hide|show|reveal|isolate|only|focus|zoom|look|select|highlight|find|where)\b/)) {
    const skip = ["reveal", "isolate", "only", "focus", "zoom", "look", "select", "highlight", "find", "where", "closer", "see"];
    if (has(/\bshow (everything|all)\b/)) return { actions: [{ type: "isolate", targets: [] }], say: "Everything is visible." };
    const { parts } = matchParts(t, r, null, skip);
    if (parts.length) {
      if (has(/\bhide\b/)) return { actions: [{ type: "visible", targets: ids(parts), visible: false }], say: `Hid ${phrase(parts)}.` };
      if (has(/\b(isolate|only)\b/)) return { actions: [{ type: "isolate", targets: ids(parts) }, { type: "focus", targets: ids(parts) }], say: `Showing only ${phrase(parts)}.` };
      return { actions: [{ type: "visible", targets: ids(parts), visible: true }, ...(parts.length === 1 ? [{ type: "select" as const, target: parts[0].id }] : []), { type: "focus", targets: ids(parts) }], say: `Looking at ${phrase(parts)}.` };
    }
  }
  return null;
}

const cap1 = (s: string) => s[0].toUpperCase() + s.slice(1);

/**
 * Instant, offline understanding of everyday commands. It refuses rather than guesses;
 * anything it can't place goes to the language model, whose answer is checked against the same registry.
 */
export function interpret(input: string, r: Registry | null, s: Pick<ViewerState, "parts" | "clips">): Interpretation {
  const text = input.trim().toLowerCase().replace(/[“”"!?.]+$/g, "").replace(/\s+/g, " ");
  if (!text) return { intent: "unknown", say: "Type a command or describe a model." };
  const gen = text.match(/^(?:please )?(generate|create|design|build|make|model|i want|i need|give me|show me|load|open|get|draw|3d model of)\s+(?:me\s+)?(?:(a|an|some|the)\b\s*)?(?:new\s+|3d\s+(?:model\s+(?:of\s+)?)?)*(.+)$/);
  if (gen) {
    const [, verb, article, what] = gen;
    if (/^(generate|create|design|draw|build|3d model of)$/.test(verb)) return { intent: "generate", prompt: clean(input, what) };
    if (/^(show me|load|open|get|i want|i need|give me)$/.test(verb) && (verb === "load" || (article && article !== "the") || onShelf(what))) {
      if (!r || !matchParts(what, r, null).parts.length) return { intent: "library", query: clean(input, what) };
    }
    if (verb === "make" && /^(a|an)$/.test(article ?? "")) return { intent: "generate", prompt: clean(input, what) };
  }
  if (!r) return { intent: "library", query: input };

  const bits = text.split(/\s*(?:,|;|\band then\b|\bthen\b|\band\b)\s*/).filter(Boolean);
  const actions: Action[] = [];
  const says: string[] = [];
  let lead = "";
  let fail: string | null = null;
  // "left and right door": try the sentence whole before splitting it
  const whole = bits.length > 1 ? null : clause(text, r, s);
  const results = whole ? [whole] : bits.map((b) => {
    const m = b.match(VERB);
    const phraseB = m || findColor(b) && !lead ? b : `${lead} ${b}`.trim();
    if (m) lead = b.match(/^(turn|switch) (on|off)|^(turn|switch)\b.*\b(on|off)$/) ? (/(off)/.test(b) ? "turn off" : "turn on") : m[0];
    return clause(phraseB, r, s);
  });
  for (const res of results) {
    if (!res) return { intent: "unknown", say: "" };
    if ("fail" in res) { fail = res.fail; continue; }
    for (const a of res.actions) { const err = validateAction(a, r); if (err) fail = err; else actions.push(a); }
    says.push(res.say);
  }
  if (!actions.length) return fail ? { intent: "act", actions: [], say: fail, sure: false } : { intent: "unknown", say: "" };
  return { intent: "act", actions, say: [...new Set(says), ...(fail ? [fail] : [])].join(" "), sure: !fail };
}

function clean(original: string, lower: string) {
  const i = original.toLowerCase().indexOf(lower);
  return (i >= 0 ? original.slice(i) : lower).trim().replace(/[.!?]+$/, "");
}

/** Prompt suggestions built from what this model can really do. */
export function suggestions(r: Registry): string[] {
  const out: string[] = [];
  const by = (cap: Capability) => r.components.filter((c) => c.capabilities.includes(cap));
  const lights = by("light").filter((c) => c.tags.includes("light"));
  const joints = by("joint").filter((c) => !c.assembly);
  if (joints[0]) { const c = joints.find((x) => x.kind === "door") ?? joints.find((x) => x.index === 2) ?? joints[0]; out.push(`Open the ${(c.index === 2 ? "second drawer" : c.label).toLowerCase()}`); }
  if (lights.length) out.push("Turn on the lights");
  if (r.clips.length) out.push("Start the machine");
  else { const w = by("spin")[0]; if (w && w.kind !== "decor") out.push(`Spin the ${w.kind}s`); }
  if (r.components.some((c) => c.internal)) out.push("Show me the internal components");
  if (r.components.some((c) => c.assembly && c.order === 0)) out.push("Show the ground floor");
  if (r.materials[0]) out.push(`Change the ${r.materials[0].label.toLowerCase()} color to ${r.category === "vehicle" ? "navy" : "racing green"}`);
  if (r.components.length > 1) out.push("Take it apart");
  out.push("Rotate the model 360 degrees");
  return out.slice(0, 5);
}
