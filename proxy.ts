import { NextResponse } from "next/server";
import { clerkMiddleware } from "@clerk/nextjs/server";
import { CLERK_ENABLED } from "@/lib/clerk-enabled";

// clerkMiddleware() throws as soon as it runs without a publishable key, so
// this has to stay a pure pass through until Clerk keys are actually configured.
export default CLERK_ENABLED ? clerkMiddleware() : () => NextResponse.next();

// The sign-in check costs server time on every request it sees, and most requests come
// from visitors and crawlers who have never signed in. So it runs in two cases only.
export const config = {
  matcher: [
    // 1. Always on the pages and API routes that ask who is signed in: auth() and
    //    Clerk's server-side <Show> throw without it. A new route that calls auth()
    //    must be added here.
    "/loved-ones/:path*",
    "/lists/:path*",
    "/api/loved-ones/:path*",
    "/api/lists/:path*",
    "/api/email-prefs",
    // 2. Anywhere else, only for a browser that has signed in here (the same cookie as
    //    lib/has-clerk-session.ts). It renews an expired session as the page opens, which
    //    the finder needs when a reminder email links to /wizard?lovedOneId=...
    {
      // /relay is excluded: it's the PostHog reverse-proxy path (see next.config.ts),
      // and PostHog's docs warn that a catch-all matcher can break proxied ingestion.
      source:
        "/((?!_next|relay|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
      has: [{ type: "cookie", key: "__client_uat", value: "[1-9][0-9]*" }],
    },
  ],
};
