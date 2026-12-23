import { errorResponse, UserError } from "@/server/claude";
import { GenerateBody } from "@/server/input";
import { limit } from "@/server/limit";
import { providers } from "@/server/providers";

export async function POST(req: Request) {
  try {
    const raw = await req.json().catch(() => null);
    const name = raw?.provider as keyof typeof providers;
    if (!Object.hasOwn(providers, name ?? "") || !providers[name].configured()) throw new UserError("That 3D service is not set up.", 503);
    limit(req, "generate", 5);
    const body = GenerateBody.safeParse(raw);
    if (!body.success) throw new UserError("Describe the object or add a picture.");
    return Response.json({ job: `${name}~${await providers[name].start(body.data.prompt, body.data.image)}` });
  } catch (e) { return errorResponse(e); }
}
