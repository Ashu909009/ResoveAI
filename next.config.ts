import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  eslint: {
    // Linting is run separately in CI; do not block builds on lint warnings.
    ignoreDuringBuilds: false,
  },
};

export default nextConfig;
