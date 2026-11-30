import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
  // Hide the floating "N" dev-tools badge that overlaps the footer links on mobile.
  devIndicators: false,
};

export default nextConfig;
