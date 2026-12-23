import gsap from "gsap";
import type { Object3D } from "three";
import { interpret } from "@/core/CommandProcessor";
import { toActions } from "@/core/language";
import { initialParts, reduce, validateAction } from "@/core/reducer";
import type { CameraManager } from "@/core/CameraManager";
import type { InteractionManager } from "@/core/InteractionManager";
import type { Action, InspectedModel } from "@/core/types";
import { LIBRARY, libraryModel } from "@/data/library";
import type { GenerateRequest, GenerationService, LanguageService, ProviderId } from "@/services/types";
import { useViewer, type ModelSource, type ViewerState } from "./store";

/**
 * The only place that connects the store, the scene and the services.
 * UI components call these functions; none of them know about Three.js.
 */
interface Live { model: InspectedModel; manager: InteractionManager; camera: CameraManager; turn: Object3D; invalidate: () => void }

let live: Live | null = null;
let services: { language: LanguageService; generation: GenerationService } | null = null;
let task: AbortController | null = null;
let duration = 0.9;

const get = useViewer.getState;
const set = useViewer.setState;

export const configureServices = (s: NonNullable<typeof services>) => { services = s; };
export const getServices = () => services;

export function attach(next: Live, source: ModelSource, keepState: boolean) {
  live = next;
  const r = next.model.registry;
  if (!keepState) {
    set({
      registry: r, status: "ready", progress: 1, error: null, selected: null, hovered: null, isolated: null, floor: null, explode: 0, xray: false, internals: false, view: "hero",
      parts: initialParts(r, (id) => next.model.handles.get(id)?.meta),
      materials: Object.fromEntries(r.materials.map((m) => [m.name, { color: m.color, roughness: m.roughness, metalness: m.metalness }])),
      clips: Object.fromEntries(r.clips.map((c) => [c.name, { playing: false, speed: 1 }])),
    });
    gsap.killTweensOf(next.turn.rotation);
    next.turn.rotation.y = 0;
  } else set({ registry: r, status: "ready" });
  next.manager.sync(get(), null);
  void source;
}
export const detach = () => { live = null; };
export const getLive = () => live;

export function openModel(source: ModelSource) {
  set({ source, status: "loading", progress: 0, error: null, turntable: false });
}

/** Run an action. `quick` is for sliders, where the scene should track the finger. */
export function dispatch(a: Action, opts: { quick?: boolean } = {}) {
  const s = get();
  if (!s.registry) return;
  duration = opts.quick ? 0.12 : 0.9;
  if (a.type === "reset") return resetAll();
  set(reduce(s, a));
  if (!live) return;
  const { camera, manager, model, turn } = live;
  switch (a.type) {
    case "view": straighten(turn); camera.view(a.name); break;
    case "floor": straighten(turn); camera.view(a.order === null ? "hero" : "floor"); break;
    case "explode": if (s.explode !== a.value) camera.explode(a.value); break;
    case "zoom": camera.zoom(a.factor); break;
    case "focus": camera.focus(manager.boxOf(a.targets)); break;
    case "turntable": if (a.degrees !== undefined) spinOnce(turn, a.degrees); break;
    case "internals": {
      const cover = model.registry.components.find((c) => c.access);
      if (!cover) break;
      straighten(turn);
      const h = model.handles.get(cover.id)!;
      if (a.on && h.meta.joint) { const box = manager.boxOf([cover.id]); camera.focus(box.expandByScalar(0), h.node.localToWorld(h.node.position.clone().set(...h.meta.joint.axis)).sub(h.node.getWorldPosition(h.node.position.clone())).normalize()); }
      else camera.view("hero");
      break;
    }
  }
  live.invalidate();
}
export const syncDuration = () => duration;

function straighten(turn: Object3D) {
  set({ turntable: false });
  const full = Math.PI * 2;
  gsap.to(turn.rotation, { y: Math.round(turn.rotation.y / full) * full, duration: 0.8, ease: "power2.inOut", overwrite: true, onUpdate: () => live?.invalidate() });
}
function spinOnce(turn: Object3D, degrees: number) {
  set({ turntable: false });
  gsap.to(turn.rotation, { y: `+=${(degrees * Math.PI) / 180}`, duration: Math.min(8, 1 + Math.abs(degrees) / 80), ease: "power1.inOut", overwrite: true, onUpdate: () => live?.invalidate() });
}

function resetAll() {
  if (!live) return;
  const r = live.model.registry;
  set({
    explode: 0, xray: false, internals: false, isolated: null, floor: null, selected: null, turntable: false, view: "hero", mood: "studio",
    parts: initialParts(r, (id) => live!.model.handles.get(id)?.meta),
    materials: Object.fromEntries(r.materials.map((m) => [m.name, { color: m.color, roughness: m.roughness, metalness: m.metalness }])),
    clips: Object.fromEntries(r.clips.map((c) => [c.name, { playing: false, speed: 1 }])),
  });
  live.manager.resetMotion();
  straighten(live.turn);
  live.camera.explode(0);
}

/** What a tap on a part does: its most natural action. */
export function togglePart(id: string) {
  const s = get();
  const c = s.registry?.byId[id];
  const p = s.parts[id];
  if (!c || !p) return;
  if (c.capabilities.includes("light")) dispatch({ type: "light", targets: [id], on: !p.on });
  else if (c.capabilities.includes("joint") && c.joint!.min >= 0) dispatch({ type: "joint", targets: [id], value: p.value > 0.02 ? 0 : 1 });
  else if (c.capabilities.includes("spin")) dispatch({ type: "spin", targets: [id], on: !p.spinning });
}

const say = (text: string, tone?: "error" | "ok") => set({ message: { role: "viewer", text, tone } });

export async function submit(text: string, opts: { image?: GenerateRequest["image"]; provider?: ProviderId } = {}) {
  const s = get();
  if (opts.image) return generate(text, opts.provider, opts.image);
  const it = interpret(text, s.registry, s);
  if (it.intent === "generate") return generate(it.prompt, opts.provider);
  if (it.intent === "library") {
    const words = it.query.toLowerCase().split(/\W+/);
    const query = ` ${words.join(" ")} `;
    const hit = LIBRARY.find((m) => m.words.some((w) => query.includes(` ${w} `)));
    // "a red sports car" is a request for something new; "a car" is the one on the shelf.
    if (hit && words.filter((w) => !["a", "an", "the", "model", "of", "3d"].includes(w)).length <= 2) { openModel(libraryModel(hit.id)); return say(`Opening the ${hit.title.toLowerCase()}.`); }
    return generate(it.query, opts.provider);
  }
  if (it.intent === "act" && it.sure) { it.actions.forEach((a) => dispatch(a)); return say(it.say, "ok"); }

  // Not certain: ask the language model if there is one, otherwise do the part that was clear.
  if (services && s.registry && (await services.language.available())) {
    begin("Thinking");
    try {
      const r = s.registry;
      const reply = await services.language.ask(text, r, stateSummary(get()), task!.signal);
      if (reply.intent === "generate") return await generate(reply.prompt || text, opts.provider);
      const { actions, dropped } = toActions(reply, r);
      actions.forEach((a) => dispatch(a));
      say(actions.length || reply.intent === "answer" ? reply.say : dropped[0] ?? reply.say, actions.length ? "ok" : undefined);
      return;
    } catch (e) {
      if (isAbort(e)) return;
      if (it.intent !== "act") return say((e as Error).message, "error");
    } finally { end(); }
  }
  if (it.intent === "act") { it.actions.forEach((a) => dispatch(a)); return say(it.say); }
  say(s.registry ? "I didn't catch that. Try naming a part, such as one from the list on the right." : "Pick a model first.");
}

export async function generate(prompt: string, provider?: ProviderId, image?: GenerateRequest["image"]) {
  const list = (await services?.generation.providers()) ?? [];
  if (!list.length) return say("Making new models isn't switched on for this site yet. You can open a sample or import a GLB.", "error");
  const p = list.find((x) => x.id === provider) ?? list[0];
  begin("Designing the parts");
  try {
    const { title, glb } = await services!.generation.generate({ provider: p.id, prompt, image }, (label, f) => set({ busy: f === null ? label : `${label} · ${Math.round(f * 100)}%` }), task!.signal);
    openModel({ id: `gen-${Date.now()}`, title, data: glb, origin: "generated" });
    say(`${title} is ready.`, "ok");
  } catch (e) { if (!isAbort(e)) say((e as Error).message, "error"); } finally { end(); }
}

function begin(label: string) { task?.abort(); task = new AbortController(); set({ busy: label, message: null }); }
function end() { set({ busy: null }); }
export function cancel() { task?.abort(); set({ busy: null }); say("Stopped."); }
const isAbort = (e: unknown) => (e as Error)?.name === "AbortError";

function stateSummary(s: ViewerState) {
  return {
    selected: s.selected, mood: s.mood, view: s.view, exploded: s.explode,
    open: Object.entries(s.parts).filter(([id, p]) => s.registry?.byId[id]?.joint && p.value > 0.01).map(([id, p]) => [id, +p.value.toFixed(2)]),
    lit: Object.entries(s.parts).filter(([, p]) => p.on).map(([id]) => id),
    spinning: Object.entries(s.parts).filter(([, p]) => p.spinning).map(([id]) => id),
  };
}

export async function importFile(file: File) {
  if (!/\.(glb|gltf)$/i.test(file.name)) return say("Please choose a .glb or .gltf file.", "error");
  if (file.size > 200 * 1024 * 1024) return say("That file is over 200 MB, which is too heavy for a web page.", "error");
  openModel({ id: `file-${Date.now()}`, title: file.name.replace(/\.\w+$/, ""), data: await file.arrayBuffer(), origin: "import" });
  say(`Opening ${file.name}.`);
}

export { validateAction };
