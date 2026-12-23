import { z } from "zod";
import type { Registry } from "@/core/types";
import { askLanguage, claudeConfigured, errorResponse, UserError } from "@/server/claude";
import { limit } from "@/server/limit";

export const maxDuration = 60;
const Body = z.object({ text: z.string().trim().min(1).max(500), registry: z.looseObject({ title: z.string(), components: z.array(z.any()).max(400), materials: z.array(z.any()).max(200), clips: z.array(z.any()).max(100), views: z.array(z.string()).max(40) }), state: z.unknown() });

export async function POST(req: Request) {
  try {
    if (!claudeConfigured()) throw new UserError("Language understanding is not set up on this server.", 503);
    limit(req, "command", 30);
    const body = Body.safeParse(await req.json().catch(() => null));
    if (!body.success) throw new UserError("That request was malformed.");
    return Response.json(await askLanguage(body.data.text, body.data.registry as unknown as Registry, body.data.state, req.signal));
  } catch (e) { return errorResponse(e); }
}
