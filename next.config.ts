import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=()" },
      ],
    }];
  },
  // D2 (Recruitment Pipeline): URL pendek ke halaman di app/squad-d2/src/app.
  async rewrites() {
    return [
      { source: "/jobs", destination: "/squad-d2/src/app/jobs" },
      { source: "/registration-form", destination: "/squad-d2/src/app/register" },
      { source: "/kanban", destination: "/squad-d2/src/app/kanban" },
      { source: "/fit-proper", destination: "/squad-d2/src/app/fit-proper" },
      { source: "/job-openings", destination: "/squad-d2/src/app/job-openings" },
      { source: "/recruitment/job-openings", destination: "/squad-d2/src/app/job-openings" },
    ];
  },
  turbopack: {
    // Human ships a Node and a browser bundle. The biometric routes run only
    // in the browser, so force Turbopack to select the browser ESM bundle.
    resolveAlias: {
      "@vladmandic/human": "./node_modules/@vladmandic/human/dist/human.esm.js",
    },
  },
};

export default nextConfig;
