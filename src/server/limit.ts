import "server-only";
import { UserError } from "./claude";

/** Per-address limiter for the paid routes. In memory: put a shared store behind it when you run several instances. */
const hits = new Map<string, number[]>();
export function limit(req: Request, bucket: string, max: number, windowMs = 60_000) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) throw new UserError("Too many requests. Please wait a minute.", 429);
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v[v.length - 1] > windowMs) hits.delete(k);
}
