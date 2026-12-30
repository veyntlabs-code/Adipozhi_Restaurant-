import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    formats: ['image/webp'],
    minimumCacheTTL: 2678400,
    imageSizes: [64, 128, 256, 384],
    deviceSizes: [640, 750, 828, 1080, 1200],
  },
};

export default nextConfig;
