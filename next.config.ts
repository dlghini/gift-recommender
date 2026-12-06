import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // No `images.remotePatterns` on purpose: pictures are plain <img> tags, so the
  // built-in image resizer has no reason to fetch files from other sites. Add a
  // host here only if a page starts using next/image for it.
  // The font files never change under the same name, so browsers can keep them.
  async headers() {
    return [
      {
        source: "/fonts/:file*.woff2",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
    ];
  },
  // PostHog reverse proxy: routes analytics traffic through our own domain
  // under /relay (a name PostHog's own guide says to keep deliberately
  // un-analytics-sounding, so ad/tracker blocklists don't pattern-match it
  // the way they now do /ingest, /analytics, etc.) so ad blockers that filter
  // by third-party domain don't drop it — PostHog was reporting a 10-25%
  // event loss to this on Installation Health. See components/posthog-provider.tsx
  // for the client-side api_host/ui_host that pairs with this, and proxy.ts
  // for the matcher exclusion so Clerk's middleware doesn't intercept it.
  // Docs: https://posthog.com/docs/advanced/proxy/nextjs
  async rewrites() {
    return [
      // Plain-Markdown copy of each guide at /gifts-for/<slug>.md, served by
      // app/md/gifts-for/[slug]/route.ts. Listed in /llms.txt.
      { source: "/gifts-for/:slug.md", destination: "/md/gifts-for/:slug" },
      {
        source: "/relay/static/:path*",
        destination: "https://us-assets.i.posthog.com/static/:path*",
      },
      {
        source: "/relay/array/:path*",
        destination: "https://us-assets.i.posthog.com/array/:path*",
      },
      {
        source: "/relay/:path*",
        destination: "https://us.i.posthog.com/:path*",
      },
    ];
  },
  // Required alongside the rewrites above — PostHog's API uses trailing
  // slashes (e.g. /relay/e/), and without this Next.js would redirect them
  // and break event capture.
  skipTrailingSlashRedirect: true,
};

export default nextConfig;
