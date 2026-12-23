import "server-only";
import { UserError } from "./claude";

/**
 * Text-to-3D and image-to-3D adapters. Jobs are stateless: the job id carries the provider and its
 * task id, so any server instance can answer a poll.
 */
export interface Job { status: "running" | "done" | "failed"; stage: string; progress: number | null; job?: string; error?: string }
interface Provider {
  configured(): boolean;
  start(prompt: string, image?: { mime: string; base64: string }): Promise<string>;
  poll(task: string): Promise<Job>;
  modelUrl(task: string): Promise<string>;
}

async function call(url: string, key: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, headers: { authorization: `Bearer ${key}`, ...(typeof init.body === "string" ? { "content-type": "application/json" } : {}), ...init.headers }, signal: AbortSignal.timeout(60_000) });
  const data = await res.json().catch(() => ({}));
  if (res.ok) return data;
  console.error("3D provider", new URL(url).host, res.status, JSON.stringify(data).slice(0, 500));
  if (res.status === 401) throw new UserError("The 3D service did not accept its API key.", 502);
  if (res.status === 402) throw new UserError("The 3D service account is out of credits.", 402);
  if (res.status === 429) throw new UserError("The 3D service is busy. Please try again shortly.", 429);
  throw new UserError("The 3D service rejected that request.", 502);
}

// ---- Tripo v3: generate, then split into parts so the viewer has something to select.
const TRIPO = "https://openapi.tripo3d.com/v3";
const tripoKey = () => process.env.TRIPO_API_KEY ?? "";
const tripoTask = async (id: string) => (await call(`${TRIPO}/tasks/${encodeURIComponent(id)}`, tripoKey())).data;
const tripo: Provider = {
  configured: () => !!tripoKey(),
  async start(prompt, image) {
    const common = { model: "P2-20260801", face_limit: 30_000, texture: true, pbr: true };
    if (image) {
      const form = new FormData();
      form.append("file", new Blob([Buffer.from(image.base64, "base64")], { type: image.mime }), `input.${image.mime.split("/")[1]}`);
      const { data } = await call(`${TRIPO}/files`, tripoKey(), { method: "POST", body: form });
      return (await call(`${TRIPO}/generation/image-to-model`, tripoKey(), { method: "POST", body: JSON.stringify({ ...common, input: data.file_token }) })).data.task_id;
    }
    return (await call(`${TRIPO}/generation/text-to-model`, tripoKey(), { method: "POST", body: JSON.stringify({ ...common, prompt: prompt.slice(0, 1024) }) })).data.task_id;
  },
  async poll(id) {
    const t = await tripoTask(id);
    const seg = t.type === "mesh_segmentation";
    if (["failed", "cancelled", "banned", "expired"].includes(t.status)) return { status: "failed", stage: "", progress: null, error: "The 3D service could not make that model. Try rewording it." };
    if (t.status !== "success") return { status: "running", stage: seg ? "Splitting into parts" : "Generating the mesh", progress: ((t.progress ?? 0) / 100) * (seg ? 0.25 : 0.7) + (seg ? 0.7 : 0) };
    if (seg) return { status: "done", stage: "Finished", progress: 0.95 };
    const { data } = await call(`${TRIPO}/mesh/segment`, tripoKey(), { method: "POST", body: JSON.stringify({ input: id, segmentation_granularity: "balanced" }) });
    return { status: "running", stage: "Splitting into parts", progress: 0.7, job: `tripo~${data.task_id}` };
  },
  modelUrl: async (id) => (await tripoTask(id)).output?.model_url,
};

// ---- Meshy v2
const MESHY = "https://api.meshy.ai/openapi/v2";
const meshyKey = () => process.env.MESHY_API_KEY ?? "";
const meshyTask = (id: string) => call(`${MESHY}/tasks/${encodeURIComponent(id)}`, meshyKey());
const meshy: Provider = {
  configured: () => !!meshyKey(),
  async start(prompt, image) {
    const common = { texture_model: "meshy-7", enable_pbr: true, should_remesh: true, topology: "triangle", target_polycount: 30_000, target_formats: ["glb"] };
    const r = image
      ? await call(`${MESHY}/image-to-3d`, meshyKey(), { method: "POST", body: JSON.stringify({ ...common, image_url: `data:${image.mime};base64,${image.base64}` }) })
      : await call(`${MESHY}/text-to-3d`, meshyKey(), { method: "POST", body: JSON.stringify({ ...common, prompt: prompt.slice(0, 800) }) });
    return r.id;
  },
  async poll(id) {
    const t = await meshyTask(id);
    if (t.status === "FAILED") return { status: "failed", stage: "", progress: null, error: "The 3D service could not make that model. Try rewording it." };
    if (t.status === "SUCCEEDED") return { status: "done", stage: "Finished", progress: 0.95 };
    return { status: "running", stage: "Generating the mesh", progress: ((t.progress ?? 0) / 100) * 0.95 };
  },
  modelUrl: async (id) => (await meshyTask(id)).output?.model_urls?.glb,
};

export const providers = { tripo, meshy };

export function resolveJob(job: string): { provider: Provider; task: string } {
  const [name, task] = job.split("~");
  if (!(name in providers) || !/^[\w-]{6,80}$/.test(task ?? "")) throw new UserError("Unknown job.", 404);
  const provider = providers[name as keyof typeof providers];
  if (!provider.configured()) throw new UserError("That 3D service is not set up.", 503);
  return { provider, task };
}
