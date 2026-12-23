import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // The heating dashboard is served by the camera server; keep it on this domain for tenants.
  async redirects() {
    return [{ source: "/heating/legend.html", destination: "/heating/legend", permanent: true }];
  },
  async headers() {
    // Some links carry a sign-in, reset or invite token in the address. This keeps browsers from
    // repeating it as the Referer of later requests, which the web server logs (Dec 23 2026).
    return [{ source: "/:path*", headers: [{ key: "Referrer-Policy", value: "strict-origin" }] }];
  },
  async rewrites() {
    return [
      { source: "/heating/:path*", destination: "https://cameras.andrewmcgrath.info/heating/:path*" },
    ];
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },
};

export default nextConfig;
