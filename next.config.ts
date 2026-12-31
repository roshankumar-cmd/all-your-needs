import crypto from "node:crypto";
import type { NextConfig } from "next";

// Must stay byte-for-byte identical to `themeInitScript` in src/app/layout.tsx
const THEME_INIT_SCRIPT = `try{var m=document.querySelector('meta[name="color-scheme"]');if(m){var s=localStorage.getItem("color-scheme");m.content=(s==="light"||s==="dark")?s:"light dark";}}catch(e){}`;
const THEME_SCRIPT_SHA256 = crypto
  .createHash("sha256")
  .update(THEME_INIT_SCRIPT)
  .digest("base64");

const cspReportOnly = [
  "default-src 'self'",
  `script-src 'self' 'sha256-${THEME_SCRIPT_SHA256}' https://va.vercel-scripts.com`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://*.supabase.co",
  "font-src 'self' data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://vitals.vercel-insights.com https://va.vercel-scripts.com",
  "frame-src 'self' https://*.supabase.co",
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'self'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=()",
  },
  {
    key: "Strict-Transport-Security",
    value: "max-age=63072000; includeSubDomains; preload",
  },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; base-uri 'self'; object-src 'self'; form-action 'self'",
  },
  {
    key: "Content-Security-Policy-Report-Only",
    value: cspReportOnly,
  },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["web-push"],
  experimental: {
    serverActions: {
      bodySizeLimit: "4mb",
    },
  },
  images: {
    unoptimized: true,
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
        source: "/(.*)",
        headers: securityHeaders,
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "all-your-needs.vercel.app" }],
        destination: "https://allyourneeds.site/:path*",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
