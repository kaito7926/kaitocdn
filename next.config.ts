import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  logging: { incomingRequests: false },
  images: { unoptimized: true },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: Object.entries({
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "no-referrer",
          "X-Robots-Tag": "noindex, nofollow",
          "Cache-Control": "private, no-store",
          "Content-Security-Policy":
            "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; img-src 'self' blob: data: https://cdn.kaitovu.id.vn; connect-src 'self' https://*.workers.dev https://cdn.kaitovu.id.vn http://localhost:8787",
        }).map(([key, value]) => ({ key, value })),
      },
    ];
  },
};
export default config;
