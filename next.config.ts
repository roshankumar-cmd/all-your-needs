import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      bodySizeLimit: "22mb",
    },
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;

