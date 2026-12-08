import { Ratelimit } from "@upstash/ratelimit";
import { redis } from "@/lib/experiences/redis";

// Server-only: Amazon products through the Associates Creators API.
//
// License rules this file follows (Associates Program Policies, IP License 2(h)-(i)):
// - price data is kept at most an hour, so prices are refreshed at least hourly;
// - images are never stored, only their Amazon address, and they load from Amazon;
// - links are the detailPageURL exactly as Amazon returns it.

const TOKEN_KEY = "giftwhisperer:amazon:token";
const TOKEN_URL = "https://api.amazon.com/auth/o2/token";
const SEARCH_URL = "https://creatorsapi.amazon/catalog/v1/searchItems";
// Finder links carry the finder's tracking ID, so the earnings report shows them apart.
const PARTNER_TAG = "gwfinder-20";
const RESULTS = 10;
const CACHE_SECONDS = 3600;

export interface AmazonItem {
  asin: string;
  title: string;
  /** US dollars. */
  price: number;
  /** Amazon's own link with our tag, used exactly as given. */
  url: string;
  imageUrl: string;
  /** When Amazon gave this price (ms since epoch). */
  fetchedAt: number;
}

export const creatorsConfigured = () =>
  Boolean(process.env.AMAZON_PAAPI_CREDENTIAL_ID && process.env.AMAZON_PAAPI_SECRET);

// Amazon allows one request a second (short bursts pass). Shared across every
// server instance through Redis; small bursts are allowed so one search's
// three lookups can go together.
const limiter = redis
  ? new Ratelimit({ redis, limiter: Ratelimit.tokenBucket(1, "1 s", 4), prefix: "giftwhisperer:amazon-api" })
  : null;

let held: { token: string; until: number } | null = null;
let asking: Promise<string> | null = null;

// Lookups for one search run together, so they share a single token request.
// The request gets its own time limit, not the first caller's deadline, because
// other searches may be waiting on it with more time left.
const TOKEN_TIMEOUT_MS = 2500;

function accessToken(): Promise<string> {
  asking ??= currentToken().finally(() => (asking = null));
  return asking;
}

async function currentToken(): Promise<string> {
  if (held && held.until > Date.now()) return held.token;
  const shared = await redis?.get<{ token: string; until: number }>(TOKEN_KEY).catch(() => null);
  if (shared && shared.until > Date.now()) {
    held = shared;
    return shared.token;
  }
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "client_credentials",
      client_id: process.env.AMAZON_PAAPI_CREDENTIAL_ID,
      client_secret: process.env.AMAZON_PAAPI_SECRET,
      scope: "creatorsapi::default",
    }),
    signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    cache: "no-store",
  });
  // The body is never logged: it holds the token.
  if (!res.ok) throw new Error(`Amazon token ${res.status}`);
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) throw new Error("Amazon token missing");
  const lasts = Math.max((data.expires_in ?? 3600) - 120, 60);
  held = { token: data.access_token, until: Date.now() + lasts * 1000 };
  await redis?.set(TOKEN_KEY, held, { ex: lasts }).catch(() => {});
  return held.token;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Waits for a turn under Amazon's rate, or gives up at the deadline. */
async function turn(deadline: number): Promise<boolean> {
  if (!limiter) return true;
  for (;;) {
    const { success, reset } = await limiter.limit("search").catch(() => ({ success: true, reset: 0 }));
    if (success) return true;
    const wait = Math.max(reset - Date.now(), 50);
    if (Date.now() + wait >= deadline) return false;
    await sleep(wait);
  }
}

interface RawItem {
  asin?: string;
  detailPageURL?: string;
  itemInfo?: { title?: { displayValue?: string } };
  images?: { primary?: { medium?: { url?: string } } };
  offersV2?: { listings?: { price?: { money?: { amount?: number; currency?: string } } }[] };
}

function parse(items: RawItem[], fetchedAt: number): AmazonItem[] {
  return items.flatMap((it) => {
    const money = it.offersV2?.listings?.[0]?.price?.money;
    const title = it.itemInfo?.title?.displayValue?.trim();
    const url = it.detailPageURL ?? "";
    const imageUrl = it.images?.primary?.medium?.url ?? "";
    if (!it.asin || !title || !money?.amount || money.currency !== "USD") return [];
    if (!url.startsWith("https://www.amazon.com/") || !url.includes(`tag=${PARTNER_TAG}`)) return [];
    if (!/^https:\/\/m\.media-amazon\.com\//.test(imageUrl)) return [];
    return [{ asin: it.asin, title, price: money.amount, url, imageUrl, fetchedAt }];
  });
}

export type SearchOutcome = { items: AmazonItem[]; cached: boolean } | { error: string };

/**
 * Up to ten Amazon results for a search, priced at or under maxPrice (dollars),
 * from the cache when it was asked within the hour.
 */
export async function searchAmazon(query: string, maxPrice: number | null, deadline: number): Promise<SearchOutcome> {
  const keywords = query.replace(/\s+/g, " ").trim().toLowerCase().slice(0, 120);
  if (!keywords) return { items: [], cached: false };
  const key = `giftwhisperer:amazon:search:v1:${maxPrice ?? "any"}:${keywords}`;
  const hit = await redis?.get<AmazonItem[]>(key).catch(() => null);
  if (hit) return { items: hit, cached: true };

  try {
    let token = await accessToken();
    let renewed = false;
    for (let tries = 0; tries < 2; tries++) {
      if (!(await turn(deadline))) return { error: "rate" };
      const res = await fetch(SEARCH_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "x-marketplace": "www.amazon.com" },
        body: JSON.stringify({
          partnerTag: PARTNER_TAG,
          keywords,
          marketplace: "www.amazon.com",
          itemCount: RESULTS,
          resources: ["itemInfo.title", "offersV2.listings.price", "images.primary.medium"],
          ...(maxPrice ? { maxPrice: Math.round(maxPrice * 100) } : {}),
        }),
        signal: AbortSignal.timeout(Math.max(deadline - Date.now(), 1)),
        cache: "no-store",
      });
      // Too many requests: wait a second and try once more if there is time.
      if (res.status === 429 && tries === 0 && Date.now() + 1000 < deadline) {
        await sleep(1000);
        continue;
      }
      // Token expired or revoked early: get a new one and try once more.
      if (res.status === 401) {
        held = null;
        await redis?.del(TOKEN_KEY).catch(() => {});
        if (!renewed && tries === 0 && Date.now() + 500 < deadline) {
          renewed = true;
          token = await accessToken();
          continue;
        }
      }
      if (!res.ok) return { error: `http ${res.status}` };
      const data = (await res.json()) as { searchResult?: { items?: RawItem[] } };
      const items = parse(data.searchResult?.items ?? [], Date.now());
      await redis?.set(key, items, { ex: CACHE_SECONDS }).catch(() => {});
      return { items, cached: false };
    }
    return { error: "http 429" };
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    return { error: name === "TimeoutError" || name === "AbortError" ? "timeout" : error instanceof Error ? error.message.slice(0, 80) : "error" };
  }
}
