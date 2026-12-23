import { claudeConfigured, errorResponse, UserError, writeBlueprint } from "@/server/claude";
import { GenerateBody } from "@/server/input";
import { limit } from "@/server/limit";

export const maxDuration = 300;
export async function POST(req: Request) {
  try {
    if (!claudeConfigured()) throw new UserError("Model design is not set up on this server.", 503);
    limit(req, "generate", 5);
    const body = GenerateBody.safeParse(await req.json().catch(() => null));
    if (!body.success) throw new UserError("Describe the object or add a picture.");
    return Response.json(await writeBlueprint(body.data.prompt, body.data.image, req.signal));
  } catch (e) { return errorResponse(e); }
}
