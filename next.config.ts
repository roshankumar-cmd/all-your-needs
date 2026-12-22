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
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "all-your-needs.vercel.app" }],
        destination: "https://allyourneeds.site/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;

