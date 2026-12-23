/** Static build of the same viewer for a Claude artifact: no server, Claude is reached through the page's own capability. */
import { createRoot } from "react-dom/client";
import { Studio } from "@/components/Studio";
import { config } from "@/config";
import { BLUEPRINT_PROMPT, blueprintToGlb, parseBlueprint, type Blueprint } from "@/core/blueprint";
import { LANGUAGE_PROMPT, LanguageReply, languageInput } from "@/core/language";
import { PROVIDERS, type GenerationService, type LanguageService } from "@/services/types";
import "@/app/globals.css";

config.assetBase = "./";
config.modelExt = ".json"; // artifacts serve JSON but not GLB; see vite.config.ts
config.unpack = (file) => Uint8Array.from(atob(JSON.parse(new TextDecoder().decode(file)).glb), (c) => c.charCodeAt(0)).buffer;

type Turn = { role: "user" | "assistant"; content: string };
interface Sample {
  (input: string | Turn[], o?: { signal?: AbortSignal; images?: Blob[]; modelTier?: string; cache?: boolean; onText?: (t: { text: string }) => void }): Promise<{ text: string; truncated: boolean }>;
  limits(): Promise<{ images?: unknown }>;
}
interface Downloads { save(f: { filename: string; data: Blob }): Promise<unknown> }
const claude = (window as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
const sample = (claude?.use("sample") ?? Promise.resolve(null)).catch(() => null) as Promise<Sample | null>;
const downloads = (claude?.use("downloads") ?? Promise.resolve(null)).catch(() => null) as Promise<Downloads | null>;

function readable(e: unknown): Error {
  const x = e as { name?: string; code?: string; message?: string };
  if (x.name === "AbortError") return e as Error;
  if (x.code === "not_granted") return new Error("Claude needs your permission to do that. The buttons and simple commands still work.");
  if (x.code === "rate_limited") return new Error("Claude is busy right now. Please wait a moment and try again.");
  return new Error(x.message || "Claude could not answer that.");
}

const language: LanguageService = {
  available: async () => !!(await Promise.race([sample, new Promise<null>((r) => setTimeout(() => r(null), 1500))])),
  async ask(text, registry, state, signal) {
    const s = (await sample)!;
    const shape = `Reply with JSON only: {"intent":"act|generate|answer","say":string,"prompt":string|null,"actions":[{"type":string,"targets":string[]|null,"value":number|null,"on":boolean|null,"color":string|null,"name":string|null}]}`;
    try {
      const { text: out } = await s(`${LANGUAGE_PROMPT}\n\n${shape}\n\n${languageInput(text, registry, state)}`, { signal, cache: false });
      return LanguageReply.parse(JSON.parse(out.slice(out.indexOf("{"), out.lastIndexOf("}") + 1)));
    } catch (e) {
      if (e instanceof SyntaxError || (e as Error).name === "ZodError") throw new Error("I couldn't work that one out. Try naming the part.");
      throw readable(e);
    }
  },
};

const generation: GenerationService = {
  async providers() {
    const s = await sample;
    if (!s) return [];
    const image = !!(await s.limits().catch(() => ({ images: false }))).images;
    return [{ ...PROVIDERS.blueprint, image }];
  },
  async generate({ prompt, image }, onProgress, signal) {
    const s = (await sample)!;
    const turns: Turn[] = [{ role: "user", content: `${BLUEPRINT_PROMPT}\n\nDesign this object: ${prompt || "the object in the picture"}` }];
    const images = image ? [new Blob([Uint8Array.from(atob(image.base64), (c) => c.charCodeAt(0))], { type: image.mime })] : undefined;
    let b: Blueprint | null = null;
    for (let i = 0; i < 2 && !b; i++) {
      let out;
      try {
        out = await s(turns, { signal, images, modelTier: "complex", cache: false, onText: ({ text }) => { const n = text.split('"id"').length - 1; onProgress(n ? `Designing the parts, ${n} so far` : "Designing the parts", null); } });
      } catch (e) { throw readable(e); }
      try { b = parseBlueprint(out.text); } catch (e) {
        if (out.truncated) throw new Error("That object turned out too complex. Try a simpler description.");
        turns.push({ role: "assistant", content: out.text }, { role: "user", content: `The program rejected that blueprint:\n${(e as Error).message}\nReturn the whole corrected JSON.` });
        onProgress("Correcting the design", null);
      }
    }
    if (!b) throw new Error("The design came back incomplete. Please try again.");
    onProgress("Building the model", null);
    return { title: b.title, glb: await blueprintToGlb(b) };
  },
};

const services = { language, generation };
const save = (name: string, data: ArrayBuffer) => void downloads.then((d) => d?.save({ filename: name, data: new Blob([data], { type: "model/gltf-binary" }) })).catch(() => {});
const root = createRoot(document.getElementById("root")!);
root.render(<Studio services={services} />);
void downloads.then((d) => d && root.render(<Studio services={services} save={save} />));
