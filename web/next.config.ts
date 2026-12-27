import path from "node:path";
import type { NextConfig } from "next";

const apiOrigin = (process.env.MYLOG_API_ORIGIN ?? "http://localhost:4000").replace(/\/+$/, "");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.join(__dirname),
  // Same-origin rewrite keeps HTTP-only session cookies first-party (SameSite=Lax).
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${apiOrigin}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;
