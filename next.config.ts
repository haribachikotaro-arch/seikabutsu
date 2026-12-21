import type { NextConfig } from "next";
// The Content-Security-Policy is nonce-based and set per request in
// src/proxy.ts. Importing the builder here validates CLERK_FRONTEND_ORIGIN /
// the publishable key and NEXT_PUBLIC_CHAT_API_URL at build time (it throws
// on a non-HTTPS Clerk origin).
import "./src/lib/csp";
const config: NextConfig = {
  turbopack: { root: process.cwd() },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(), clipboard-read=(), clipboard-write=()",
          },
        ],
      },
    ];
  },
};
export default config;
