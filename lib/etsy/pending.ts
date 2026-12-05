import { redis } from "@/lib/experiences/redis";
import type { EtsyListing } from "./listing";

// Results are shown without waiting for Etsy. The listings found for a search are
// left here for the page to collect a moment later.

export type RunListings = Record<string, EtsyListing & { priceLabel: string }>;

const key = (runId: string, attempt: number) => `giftwhisperer:etsy:run:${runId}:${attempt}`;
const KEEP_SECONDS = 600;
const POLL_MS = 250;

// Without Redis (local development) they wait in this server's memory instead.
const local = ((globalThis as { etsyRuns?: Map<string, RunListings> }).etsyRuns ??= new Map());

export async function leaveListings(runId: string, attempt: number, listings: RunListings) {
  if (redis) await redis.set(key(runId, attempt), { listings }, { ex: KEEP_SECONDS });
  else local.set(key(runId, attempt), listings);
}

async function held(id: string): Promise<RunListings | undefined> {
  if (!redis) return local.get(id);
  return (await redis.get<{ listings: RunListings }>(id))?.listings;
}

/** Waits up to `ms` for a search's listings. Empty if they never arrive. */
export async function collectListings(runId: string, attempt: number, ms: number): Promise<RunListings> {
  const until = Date.now() + ms;
  for (;;) {
    const listings = await held(key(runId, attempt));
    if (listings) return listings;
    if (Date.now() + POLL_MS > until) return {};
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
