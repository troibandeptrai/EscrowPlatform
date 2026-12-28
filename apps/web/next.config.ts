import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
