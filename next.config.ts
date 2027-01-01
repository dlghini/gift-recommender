import type { NextConfig } from "next";
import { withPostHogConfig } from "@posthog/nextjs-config";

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
      // Named by photo ID, so a different photo always has a different address.
      {
        source: "/guide-photos/:file*.webp",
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

// Source maps for PostHog error tracking, so a recorded error shows the real file
// and line instead of minified code. Only Vercel production builds that have
// POSTHOG_PERSONAL_API_KEY (a PostHog personal key with the error_tracking:write
// scope) do this; every other build, including local ones, is unchanged.
// During the build the maps are generated, uploaded to PostHog, then deleted, so
// visitors are never served them. If the upload fails the maps are still deleted
// and the deploy goes ahead (failOnError: false). scripts/remove-source-maps.mjs
// runs after every build as a second check that no .map file is left to publish.
// Docs: https://posthog.com/docs/error-tracking/upload-source-maps/nextjs
const uploadSourceMaps =
  process.env.VERCEL_ENV === "production" && Boolean(process.env.POSTHOG_PERSONAL_API_KEY);

export default withPostHogConfig(nextConfig, {
  personalApiKey: process.env.POSTHOG_PERSONAL_API_KEY,
  projectId: "453663",
  host: "https://us.posthog.com",
  sourcemaps: {
    enabled: uploadSourceMaps,
    releaseName: "gift-recommender",
    releaseVersion: process.env.VERCEL_GIT_COMMIT_SHA,
    deleteAfterUpload: true,
    failOnError: false,
  },
});
