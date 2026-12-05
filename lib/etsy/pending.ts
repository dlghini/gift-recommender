import { redis } from "@/lib/experiences/redis";
import type { EtsyListing } from "./listing";

// Results are shown without waiting for Etsy. The listings found for a search are
// left here for the page to collect a moment later.

export type RunListings = Record<string, EtsyListing & { priceLabel: string }>;

const key = (runId: string, attempt: number) => `giftwhisperer:etsy:run:${runId}:${attempt}`;
const KEEP_SECONDS = 600;
const POLL_MS = 400;

// What is held for a search: a note that lookups are running, then their results.
type Held = { listings?: RunListings };

// Without Redis (local development) they wait in this server's memory instead.
const local = ((globalThis as { etsyRuns?: Map<string, Held> }).etsyRuns ??= new Map());

async function hold(id: string, value: Held) {
  if (redis) await redis.set(id, value, { ex: KEEP_SECONDS });
  else local.set(id, value);
}

async function held(id: string): Promise<Held | null> {
  if (!redis) return local.get(id) ?? null;
  return redis.get<Held>(id);
}

/** Said before the results go out, so a request for an unknown search ends at once. */
export const expectListings = (runId: string, attempt: number) => hold(key(runId, attempt), {});

export const leaveListings = (runId: string, attempt: number, listings: RunListings) =>
  hold(key(runId, attempt), { listings });

/** Waits up to `ms` for a search's listings. Empty if none were expected or they never arrive. */
export async function collectListings(runId: string, attempt: number, ms: number): Promise<RunListings> {
  const until = Date.now() + ms;
  for (;;) {
    const value = await held(key(runId, attempt));
    if (!value) return {};
    if (value.listings) return value.listings;
    if (Date.now() + POLL_MS > until) return {};
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
