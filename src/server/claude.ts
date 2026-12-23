import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { BLUEPRINT_PROMPT, parseBlueprint, type Blueprint } from "@/core/blueprint";
import { LANGUAGE_PROMPT, LanguageReply, languageInput } from "@/core/language";
import type { Registry } from "@/core/types";

const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-6";
/** If a safety check declines a harmless request, the API retries it on another model by itself. */
const FALLBACK = { betas: ["server-side-fallback-2026-07-01" as const], fallbacks: "default" as const };

let client: Anthropic | null = null;
const api = () => (client ??= new Anthropic());
export const claudeConfigured = () => !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE);

export async function askLanguage(text: string, registry: Registry, state: unknown, signal: AbortSignal): Promise<LanguageReply> {
  const res = await api().beta.messages.create({
    model: MODEL, max_tokens: 4000, ...FALLBACK,
    system: LANGUAGE_PROMPT,
    messages: [{ role: "user", content: languageInput(text, registry, state) }],
    output_config: { effort: "low", format: zodOutputFormat(LanguageReply) },
  }, { signal, timeout: 45_000 });
  if (res.stop_reason !== "end_turn") throw new UserError("I couldn't work that one out. Try naming the part.", 422);
  return LanguageReply.parse(JSON.parse(textOf(res.content)));
}

export async function writeBlueprint(prompt: string, image: { mime: string; base64: string } | undefined, signal: AbortSignal): Promise<Blueprint> {
  const content: Anthropic.Beta.BetaContentBlockParam[] = [];
  if (image) content.push({ type: "image", source: { type: "base64", media_type: image.mime as "image/png", data: image.base64 } });
  content.push({ type: "text", text: `Design this object: ${prompt || "the object in the picture"}` });
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: "user", content }];
  let problem = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await api().beta.messages.stream({ model: MODEL, max_tokens: 64_000, ...FALLBACK, system: BLUEPRINT_PROMPT, messages, output_config: { effort: "medium" } }, { signal }).finalMessage();
    if (res.stop_reason === "refusal") throw new UserError("That request was declined. Please describe a different object.", 422);
    if (res.stop_reason === "max_tokens") throw new UserError("That object turned out too complex. Try a simpler description.", 422);
    try { return parseBlueprint(textOf(res.content)); } catch (e) {
      problem = (e as Error).message;
      messages.push({ role: "assistant", content: res.content as Anthropic.Beta.BetaContentBlockParam[] }, { role: "user", content: `The program rejected that blueprint:\n${problem}\nReturn the whole corrected JSON.` });
    }
  }
  console.error("blueprint rejected twice", problem);
  throw new UserError("The design came back incomplete. Please try again.", 502);
}

const textOf = (blocks: Anthropic.Beta.BetaContentBlock[]) => blocks.map((b) => (b.type === "text" ? b.text : "")).join("");

export class UserError extends Error { constructor(message: string, readonly status = 400) { super(message); } }

/** One place that turns failures into something a visitor can read. Details stay in the server log. */
export function errorResponse(e: unknown): Response {
  if (e instanceof UserError) return Response.json({ error: e.message }, { status: e.status });
  console.error(e);
  if (e instanceof Anthropic.AuthenticationError) return Response.json({ error: "The Claude API key was not accepted." }, { status: 502 });
  if (e instanceof Anthropic.RateLimitError) return Response.json({ error: "Too many requests right now. Please wait a moment." }, { status: 429 });
  if (e instanceof Anthropic.APIConnectionError) return Response.json({ error: "Claude could not be reached." }, { status: 502 });
  if (e instanceof Anthropic.APIError) return Response.json({ error: "Claude could not answer that request." }, { status: 502 });
  return Response.json({ error: "Something went wrong on the server." }, { status: 500 });
}
