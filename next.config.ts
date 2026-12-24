import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  distDir: process.env.RFX_ROOT ? ".next/recording" : ".next", // a second copy can run beside the main app
  serverExternalPackages: ["sql.js", "sharp", "highs"],
  devIndicators: false, // keeps the floating dev badge out of the live demo
};

export default nextConfig;
