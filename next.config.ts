import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["sharp", "draco3dgltf", "ktx2-encoder", "meshoptimizer", "@gltf-transform/core", "@gltf-transform/extensions", "@gltf-transform/functions"],
  headers: async () => [{ source: "/:dir(models|decoders|thumbs)/:path*", headers: [{ key: "cache-control", value: "public, max-age=86400, stale-while-revalidate=604800" }] }],
};
export default config;
