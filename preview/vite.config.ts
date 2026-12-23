import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const out = path.resolve(import.meta.dirname, "../dist-preview");
/** Artifacts don't serve .glb files, so the samples travel as base64 inside JSON. */
const wrapModels = () => ({
  name: "wrap-models",
  closeBundle() {
    const dir = path.join(out, "models");
    for (const f of readdirSync(dir)) {
      if (f.endsWith(".glb")) writeFileSync(path.join(dir, f.replace(/glb$/, "json")), JSON.stringify({ glb: readFileSync(path.join(dir, f)).toString("base64") }));
      rmSync(path.join(dir, f));
    }
    rmSync(path.join(out, "decoders/basis/README.md"), { force: true });
  },
});

export default defineConfig({
  root: import.meta.dirname, base: "./", publicDir: path.resolve(import.meta.dirname, "../public"),
  plugins: [react(), tailwind(), wrapModels()],
  css: { postcss: { plugins: [] } },
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "../src") } },
  define: { "process.env.NEXT_PUBLIC_TEST_HOOK": '""' },
  build: { outDir: out, emptyOutDir: true, chunkSizeWarningLimit: 3000 },
});
