import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS, EXTMeshoptCompression } from "@gltf-transform/extensions";
import { dedup, prune, reorder, quantize, resample, simplifyPrimitive, textureCompress, weld } from "@gltf-transform/functions";
import draco3d from "draco3dgltf";
import { ktx2 } from "ktx2-encoder/gltf-transform";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

export async function createIO() {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  return new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "draco3d.decoder": await draco3d.createDecoderModule(),
    "draco3d.encoder": await draco3d.createEncoderModule(),
    "meshopt.decoder": MeshoptDecoder,
    "meshopt.encoder": MeshoptEncoder,
  });
}

const imageDecoder = async (buffer) => {
  const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
};

/**
 * Nodes are never joined or flattened: the node hierarchy IS the interaction model.
 * @param {import("@gltf-transform/core").Document} doc
 */
export async function optimize(doc, { ratio = 1, error = 0.0005, keep = null, textureSize = 1024, compressTextures = true } = {}) {
  const steps = [dedup(), resample(), weld()];
  if (ratio < 1) steps.push((d) => {
    for (const mesh of d.getRoot().listMeshes()) for (const p of mesh.listPrimitives()) {
      if (!keep?.test(p.getMaterial()?.getName() ?? "")) simplifyPrimitive(p, { simplifier: MeshoptSimplifier, ratio, error, lockBorder: false });
    }
  });
  steps.push(prune({ keepLeaves: true, keepExtras: true, keepAttributes: false }));
  // KTX2 needs power-of-two-ish sizes; multiples of four are required for block compression.
  steps.push(textureCompress({ encoder: sharp, targetFormat: "png", resize: [textureSize, textureSize] }));
  await doc.transform(...steps);
  if (compressTextures && doc.getRoot().listTextures().length) {
    for (const t of doc.getRoot().listTextures()) {
      const [w, h] = t.getSize() ?? [0, 0];
      const f = (n) => Math.max(4, Math.round(n / 4) * 4);
      if (w % 4 || h % 4) t.setImage(new Uint8Array(await sharp(t.getImage()).resize(f(w), f(h), { fit: "fill" }).png().toBuffer()));
    }
    await doc.transform(
      // Normal maps get high-quality UASTC, colour maps get small ETC1S.
      ktx2({ isUASTC: true, enableDebug: false, isNormalMap: true, isPerceptual: false, isSetKTX2SRGBTransferFunc: false, generateMipmap: true, needSupercompression: true, slots: /^normalTexture$/, imageDecoder }),
      ktx2({ isUASTC: false, enableDebug: false, qualityLevel: 190, generateMipmap: true, slots: /^(?!normalTexture).*$/, imageDecoder }),
    );
  }
  isolatePivots(doc);
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: "size" }), quantize({ quantizePosition: 14, quantizeNormal: 12, quantizeTexcoord: 12 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  return doc;
}

/**
 * quantize() folds its dequantisation offset into the node that owns the mesh, which would drag a door's
 * origin off its hinge. Giving every mesh its own child node keeps the authored pivots exact.
 */
function isolatePivots(doc) {
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh || node.getSkin()) continue;
    const child = doc.createNode(`${node.getName()}__mesh`).setMesh(mesh);
    node.setMesh(null).addChild(child);
  }
}

export function describe(doc) {
  let triangles = 0;
  let draws = 0;
  for (const node of doc.getRoot().listNodes()) {
    for (const p of node.getMesh()?.listPrimitives() ?? []) {
      triangles += (p.getIndices()?.getCount() ?? p.getAttribute("POSITION").getCount()) / 3;
      draws++;
    }
  }
  return { triangles, draws, textures: doc.getRoot().listTextures().length };
}
