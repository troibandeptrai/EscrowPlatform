import path from "node:path";
import type { NextConfig } from "next";

if (process.env.NODE_ENV === "production" &&
    [process.env.NEXT_PUBLIC_ROOM_PREVIEW, process.env.NEXT_PUBLIC_DEMO_TOOLS].includes("1")) {
  throw new Error("Disable room preview and demo tools for production.");
}

const preview = process.env.NODE_ENV === "development" && process.env.NEXT_PUBLIC_ROOM_PREVIEW === "1";
const previewModule = preview ? "./src/lib/preview-enabled.ts" : "./src/lib/preview-disabled.ts";

const nextConfig: NextConfig = {
  turbopack: { resolveAlias: { "nguoitrunggian-preview": previewModule } },
  webpack(config) {
    config.resolve.alias["nguoitrunggian-preview"] = path.resolve(__dirname, previewModule);
    return config;
  },
  reactStrictMode: true,
  devIndicators: false,
  poweredByHeader: false,
  async redirects() {
    return [
      { source: "/admin-demo", destination: "/admin", permanent: false },
      { source: "/admin-demo/index.html", destination: "/admin", permanent: false },
    ];
  },
  experimental: {
    optimizePackageImports: [],
  },
};

export default nextConfig;
