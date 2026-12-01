"use client";

import { Analytics } from "@vercel/analytics/next";
import { scrubPayload } from "@/lib/analytics-privacy";

/** Vercel's visit counts, with the finder search blanked out of page addresses. */
export function PageAnalytics() {
  return <Analytics beforeSend={(event) => ({ ...event, url: scrubPayload(event.url) })} />;
}
