import { claudeConfigured } from "@/server/claude";
import { providers } from "@/server/providers";

export const dynamic = "force-dynamic";
export function GET() {
  const claude = claudeConfigured();
  return Response.json({ language: claude, providers: [...(claude ? ["blueprint"] : []), ...Object.entries(providers).filter(([, p]) => p.configured()).map(([n]) => n)] });
}
