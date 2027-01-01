import type { NextConfig } from "next";
import path from "node:path";

// Developer attribution. Off unless the variable is exactly "true".
const showDeveloper = process.env.NEXT_PUBLIC_SHOW_DEVELOPER === "true";

const nextConfig: NextConfig = {
  reactStrictMode: true,

  // Always written into the code, so that switched-off personal details are removed by the
  // build instead of travelling to browsers.
  env: { NEXT_PUBLIC_SHOW_DEVELOPER: showDeveloper ? "true" : "false" },

  // Temporary redirects: the developer page and pictures come back with the flag.
  async redirects() {
    // The admin pages for gems and redemptions are tabs of one area now.
    const moved = [
      { source: "/admin/gems", has: [{ type: "query" as const, key: "tab", value: "referrals" }], destination: "/admin/rewards", permanent: false },
      { source: "/admin/gems", destination: "/admin/rewards?tab=history", permanent: false },
      { source: "/admin/redemptions", destination: "/admin/rewards?tab=requests", permanent: false },
    ];
    if (showDeveloper) return moved;
    return [...moved, ...["/aboutdeveloper", "/brand/dev.jpeg", "/brand/dev-alt.jpg"].map((source) => ({ source, destination: "/about", permanent: false }))];
  },

  // How long a CDN may hand out an old copy while it fetches a new one. The default is a year:
  // the first visitor of a quiet page could then get a copy from months ago.
  expireTime: 600,

  // Outer monorepo has its own package-lock.json — pin Turbopack to this app's
  // directory so it doesn't infer the parent as the workspace root.
  turbopack: {
    root: path.join(__dirname),
  },

  // The App Hosting adapter copies public/ into the server bundle only when the bundle has
  // no public/ folder yet. opengraph-image.tsx reads the logo from public/, so tracing would
  // create a folder with that one file and ads.txt, images and the push worker would be 404.
  outputFileTracingExcludes: { "/**": ["./public/**"] },

  images: {
    remotePatterns: [
      // Local dev backend
      { protocol: "http", hostname: "localhost", port: "5000" },
      // GitHub-hosted user uploads (existing pattern in legacy app)
      { protocol: "https", hostname: "raw.githubusercontent.com" },
      { protocol: "https", hostname: "github.com" },
      // Common avatar hosts (Google/GitHub OAuth)
      { protocol: "https", hostname: "lh3.googleusercontent.com" },
      { protocol: "https", hostname: "avatars.githubusercontent.com" },
    ],
  },

  allowedDevOrigins: ['192.168.1.38', "192.168.1.55"],

  // Baseline security headers. Full CSP is tuned in Phase 13 once we know all
  // third-party origins (AdSense, Sentry, OAuth, etc.).
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
      // Pictures that hardly ever change. Without this every visit asks the server again.
      ...["/brand/:path*", "/users/:path*"].map((source) => ({ source, headers: [{ key: "Cache-Control", value: "public, max-age=86400" }] })),
      // The same page for everybody. One minute is short enough that an archived article is gone quickly.
      ...["/", "/gems"].map((source) => ({ source, headers: [{ key: "Cache-Control", value: "public, max-age=0, s-maxage=60" }] })),
      // Sharing pictures (about 100 KB each) and the sitemap, which crawlers fetch again and again.
      // The card of one blog and the sitemap follow the 5-minute window of the blogs themselves.
      { source: "/opengraph-image", headers: [{ key: "Cache-Control", value: "public, max-age=3600, s-maxage=86400" }] },
      { source: "/blogs/:slug/opengraph-image", headers: [{ key: "Cache-Control", value: "public, max-age=0, s-maxage=300" }] },
      { source: "/sitemap.xml", headers: [{ key: "Cache-Control", value: "public, max-age=0, s-maxage=300" }] },
    ];
  },
};

export default nextConfig;
