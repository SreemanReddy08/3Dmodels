import { LoadingManager, Material, Mesh, Object3D, Texture, type AnimationClip, type WebGLRenderer } from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { acceleratedRaycast, computeBoundsTree } from "three-mesh-bvh";
import { MeshoptDecoder } from "meshoptimizer/decoder";
import { config } from "@/config";

export interface LoadedModel { scene: Object3D; clips: AnimationClip[]; bytes: number }

/** GLB/glTF with Draco, Meshopt and KTX2. Decoders are fetched only when a file needs them. */
export class ModelLoader {
  private loader: GLTFLoader;
  private draco: DRACOLoader;
  private ktx2: KTX2Loader;

  constructor(renderer: WebGLRenderer) {
    const manager = new LoadingManager();
    this.draco = new DRACOLoader(manager).setDecoderPath(`${config.assetBase}decoders/draco/`);
    this.ktx2 = new KTX2Loader(manager).setTranscoderPath(`${config.assetBase}decoders/basis/`).detectSupport(renderer);
    this.loader = new GLTFLoader(manager).setDRACOLoader(this.draco).setKTX2Loader(this.ktx2).setMeshoptDecoder(MeshoptDecoder);
  }

  async load(src: { url?: string; data?: ArrayBuffer }, onProgress: (f: number) => void, signal: AbortSignal): Promise<LoadedModel> {
    const data = src.data ?? config.unpack(await fetchBytes(src.url!, onProgress, signal));
    signal.throwIfAborted();
    const bytes = data.byteLength;
    const gltf = await this.loader.parseAsync(data.slice(0), "");
    if (signal.aborted) { disposeModel(gltf.scene); signal.throwIfAborted(); }
    if (gltf.scene.userData.model === undefined && gltf.parser?.json?.scenes?.[0]?.extras) Object.assign(gltf.scene.userData, gltf.parser.json.scenes[0].extras);
    let meshes = 0;
    gltf.scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      meshes++;
      // Hovering tests every triangle under the pointer. A bounds tree keeps that far below a millisecond.
      if (o.geometry.attributes.position.count > 400 && !o.geometry.morphAttributes.position && !("isSkinnedMesh" in o)) {
        if (!o.geometry.boundsTree) computeBoundsTree.call(o.geometry);
        o.raycast = acceleratedRaycast;
      }
    });
    if (!meshes) throw new Error("This file has no visible geometry.");
    return { scene: gltf.scene, clips: gltf.animations, bytes };
  }

  dispose() { this.draco.dispose(); this.ktx2.dispose(); }
}

async function fetchBytes(url: string, onProgress: (f: number) => void, signal: AbortSignal): Promise<ArrayBuffer> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(res.status === 404 ? "That model file could not be found." : `The model server answered ${res.status}.`);
  const total = Number(res.headers.get("content-length")) || 0;
  if (!res.body || !total) return res.arrayBuffer();
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    got += value.length;
    onProgress(Math.min(0.98, got / total));
  }
  const out = new Uint8Array(got);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out.buffer;
}

/** Free every GPU resource a model holds. */
export function disposeModel(root: Object3D) {
  const seen = new Set<object>();
  const once = <T extends { dispose(): void }>(x: T) => { if (!seen.has(x)) { seen.add(x); x.dispose(); } };
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    once(o.geometry);
    for (const m of (Array.isArray(o.material) ? o.material : [o.material]) as Material[]) {
      for (const v of Object.values(m)) if (v instanceof Texture) once(v);
      once(m);
    }
  });
  root.removeFromParent();
}
