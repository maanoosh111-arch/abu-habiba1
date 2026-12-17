import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/", destination: "/index.html" },
        { source: "/887chef999", destination: "/887chef999/index.html" },
        { source: "/887chef999/", destination: "/887chef999/index.html" },
        { source: "/887med-link999", destination: "/887med-link999/index.html" },
        { source: "/887med-link999/", destination: "/887med-link999/index.html" },
        { source: "/887med-link999/api/orders", destination: "/api/relay/orders" },
      ],
      afterFiles: [],
      // Clean product URLs (/{slug}) fall back to the storefront shell.
      fallback: [{ source: "/:slug([a-zA-Z0-9-]+)", destination: "/index.html" }],
    };
  },
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/(887chef999|887med-link999)(.*)",
        headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
      },
    ];
  },
};

export default nextConfig;
