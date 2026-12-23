import { z } from "zod";

const Image = z.object({ mime: z.enum(["image/png", "image/jpeg", "image/webp"]), base64: z.string().max(11_000_000).regex(/^[A-Za-z0-9+/]+=*$/) });
export const GenerateBody = z.object({ prompt: z.string().trim().max(1000).default(""), image: Image.optional() }).refine((b) => b.prompt || b.image, "Describe the object or add a picture.");
