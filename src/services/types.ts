import type { Registry } from "@/core/types";
import type { LanguageReply } from "@/core/language";

/** Understands requests the offline parser can't place. Separate from generation by design. */
export interface LanguageService {
  available(): Promise<boolean>;
  ask(text: string, registry: Registry, state: unknown, signal: AbortSignal): Promise<LanguageReply>;
}

export type ProviderId = "blueprint" | "tripo" | "meshy";
export interface ProviderInfo { id: ProviderId; label: string; note: string; image: boolean }
export interface GenerateRequest { provider: ProviderId; prompt: string; image?: { mime: string; base64: string } }

/** Turns words or a picture into GLB bytes. */
export interface GenerationService {
  providers(): Promise<ProviderInfo[]>;
  generate(req: GenerateRequest, onProgress: (label: string, fraction: number | null) => void, signal: AbortSignal): Promise<{ title: string; glb: ArrayBuffer }>;
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  blueprint: { id: "blueprint", label: "Articulated", note: "Clean parts that open, spin and light up. Stylised surfaces.", image: true },
  tripo: { id: "tripo", label: "Realistic (Tripo)", note: "Textured mesh, split into selectable parts. Takes a few minutes.", image: true },
  meshy: { id: "meshy", label: "Realistic (Meshy)", note: "Textured mesh in one piece. Takes a few minutes.", image: true },
};
