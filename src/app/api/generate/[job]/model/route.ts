import { errorResponse, UserError } from "@/server/claude";
import { resolveJob } from "@/server/providers";

export const maxDuration = 120;
/** Download the finished mesh and run it through the same pipeline as the bundled models. */
export async function GET(_: Request, { params }: { params: Promise<{ job: string }> }) {
  try {
    const { provider, task } = resolveJob(decodeURIComponent((await params).job));
    const url = await provider.modelUrl(task);
    if (!url?.startsWith("https://")) throw new UserError("The model is not ready.", 409);
    const res = await fetch(url, { signal: AbortSignal.timeout(90_000) });
    if (!res.ok) throw new UserError("The finished model could not be downloaded.", 502);
    const raw = new Uint8Array(await res.arrayBuffer());
    let out = raw;
    try {
      const { createIO, optimize } = await import("../../../../../../tools/optimize/pipeline.mjs");
      const io = await createIO();
      const doc = await io.readBinary(raw);
      await optimize(doc, { textureSize: 1024 });
      out = new Uint8Array(await io.writeBinary(doc));
    } catch (e) { console.error("optimise failed, serving the original", e); }
    return new Response(out as unknown as BodyInit, { headers: { "content-type": "model/gltf-binary", "cache-control": "private, max-age=86400" } });
  } catch (e) { return errorResponse(e); }
}
