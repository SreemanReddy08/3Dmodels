/** Runtime configuration. The static preview overrides these before the app mounts. */
export const config = {
  assetBase: "/",
  /** Extension of the sample models, and how to turn a download into GLB bytes. Some static hosts refuse .glb. */
  modelExt: ".glb",
  unpack: (file: ArrayBuffer): ArrayBuffer => file,
};
