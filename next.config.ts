import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {},
  experimental: {
    webpackBuildWorker: true,
  },
  webpack(config, { dev }) {
    // Production cache snapshots can exceed the compiler's allocation limit.
    // Compile afresh while preserving the development cache and worker isolation.
    if (!dev) config.cache = false;
    return config;
  },
  outputFileTracingExcludes: {
    "/*": [".runtime", ".runtime/**/*", ".runtime-f-drive-backup-*/**/*", ".ai-pet-world-data", ".ai-pet-world-data/**/*"],
    "*": [".runtime/**/*", ".runtime-f-drive-backup-*/**/*"],
    "/api/ai-painter/training-data-image": [".runtime/**/*"],
  },
};

export default nextConfig;
