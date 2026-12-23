import { errorResponse } from "@/server/claude";
import { resolveJob } from "@/server/providers";

export async function GET(_: Request, { params }: { params: Promise<{ job: string }> }) {
  try {
    const { provider, task } = resolveJob(decodeURIComponent((await params).job));
    return Response.json(await provider.poll(task));
  } catch (e) { return errorResponse(e); }
}
