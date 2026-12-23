import { blueprintToGlb, Blueprint } from "@/core/blueprint";
import { LanguageReply } from "@/core/language";
import { PROVIDERS, type GenerationService, type LanguageService, type ProviderId } from "./types";

let caps: Promise<{ language: boolean; providers: ProviderId[] }> | null = null;
const capabilities = () => (caps ??= fetch("/api/capabilities").then((r): Promise<{ language: boolean; providers: ProviderId[] }> => (r.ok ? r.json() : Promise.reject())).catch(() => { caps = null; return { language: false, providers: [] }; }));

async function post(url: string, body: unknown, signal: AbortSignal) {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? `The server answered ${res.status}.`);
  return data;
}

export const apiLanguage: LanguageService = {
  available: async () => (await capabilities()).language,
  ask: async (text, registry, state, signal) => LanguageReply.parse(await post("/api/command", { text, registry, state }, signal)),
};

const wait = (ms: number, signal: AbortSignal) => new Promise<void>((ok, no) => {
  const t = setTimeout(ok, ms);
  signal.addEventListener("abort", () => { clearTimeout(t); no(signal.reason); }, { once: true });
});

export const apiGeneration: GenerationService = {
  providers: async () => (await capabilities()).providers.map((id) => PROVIDERS[id]),
  async generate(req, onProgress, signal) {
    if (req.provider === "blueprint") {
      onProgress("Designing the parts", null);
      const b = Blueprint.parse(await post("/api/generate/blueprint", { prompt: req.prompt, image: req.image }, signal));
      onProgress("Building the model", 0.95);
      return { title: b.title, glb: await blueprintToGlb(b) };
    }
    let { job } = await post("/api/generate", req, signal);
    for (let i = 0; i < 240; i++) {
      await wait(Math.min(8000, 2500 + i * 250), signal);
      const res = await fetch(`/api/generate/${encodeURIComponent(job)}`, { signal });
      const s = await res.json();
      if (!res.ok || s.status === "failed") throw new Error(s.error ?? "The model could not be generated.");
      job = s.job ?? job;
      onProgress(s.stage, s.progress);
      if (s.status === "done") {
        onProgress("Compressing for the web", 0.97);
        const glb = await fetch(`/api/generate/${encodeURIComponent(job)}/model`, { signal });
        if (!glb.ok) throw new Error((await glb.json().catch(() => ({}))).error ?? "The finished model could not be downloaded.");
        return { title: req.prompt.slice(0, 48) || "Generated model", glb: await glb.arrayBuffer() };
      }
    }
    throw new Error("The generator is taking unusually long. Please try again.");
  },
};
