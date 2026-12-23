// raw GLB -> web GLB. dedup, instance-safe merge, simplify (LOD), KTX2 textures, meshopt geometry.
// Usage: node tools/optimize/optimize.mjs [name...]
import { mkdir, readdir, stat, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { createIO, optimize, describe } from "./pipeline.mjs";

const RAW = "build/raw";
const OUT = "public/models";
await mkdir(OUT, { recursive: true });
// Glossy panels show every normal the simplifier disturbs, so these materials keep their full geometry.
const LOD = { supercar: { keep: /^(Paint|Glass)/ } };
const io = await createIO();
const names = process.argv.slice(2).length ? process.argv.slice(2) : (await readdir(RAW)).filter((f) => f.endsWith(".glb")).map((f) => f.slice(0, -4));

const manifestPath = path.join(OUT, "manifest.json");
let manifest = {};
try { manifest = JSON.parse(await readFile(manifestPath, "utf8")); } catch {}

for (const name of names) {
  const raw = path.join(RAW, `${name}.glb`);
  const entry = { raw: (await stat(raw)).size };
  for (const [suffix, opts] of [["", { ratio: 1, textureSize: 1024 }], [".lod1", { ratio: 0.45, error: 0.004, textureSize: 256, ...LOD[name] }]]) {
    const doc = await io.read(raw);
    await optimize(doc, opts);
    const bytes = await io.writeBinary(doc);
    await writeFile(path.join(OUT, `${name}${suffix}.glb`), bytes);
    entry[suffix ? "lod1" : "full"] = { bytes: bytes.byteLength, ...describe(doc) };
  }
  manifest[name] = entry;
  const k = (n) => `${(n / 1024).toFixed(0)} KB`;
  console.log(`${name.padEnd(9)} raw ${k(entry.raw).padStart(8)}  full ${k(entry.full.bytes).padStart(7)} / ${entry.full.triangles} tris  lod1 ${k(entry.lod1.bytes).padStart(7)} / ${entry.lod1.triangles} tris`);
}
await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
