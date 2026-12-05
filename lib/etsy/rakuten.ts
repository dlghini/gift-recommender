import { redis } from "@/lib/experiences/redis";

// Server-only: Etsy listings through Rakuten's Product Search API.

const ETSY_MID = "54027";
const TOKEN_KEY = "giftwhisperer:rakuten:token";
const SEARCH_RESULTS = 40;
const TIMEOUT_MS = 4000;
// Prices move with timed sales, so results are not kept long.
const CACHE_SECONDS = 3600;

export interface EtsyListing {
  title: string;
  price: number;
  /** Rakuten's own tracked link, used exactly as given. */
  url: string;
  imageUrl: string;
}

export const rakutenConfigured = () =>
  Boolean(process.env.RAKUTEN_CLIENT_ID && process.env.RAKUTEN_CLIENT_SECRET && process.env.RAKUTEN_ACCOUNT_ID);

let held: { token: string; until: number } | null = null;
let asking: Promise<string> | null = null;

// Lookups for one search run together, so they share a single token request.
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
  const { RAKUTEN_CLIENT_ID: id, RAKUTEN_CLIENT_SECRET: secret, RAKUTEN_ACCOUNT_ID: account } = process.env;
  const res = await fetch("https://api.linksynergy.com/token", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${Buffer.from(`${id}:${secret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({ scope: account! }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
    cache: "no-store",
  });
  // The body is never logged: it holds the token.
  if (!res.ok) throw new Error(`Rakuten token ${res.status}`);
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) throw new Error("Rakuten token missing");
  const lasts = Math.max((data.expires_in ?? 3600) - 120, 60);
  held = { token: data.access_token, until: Date.now() + lasts * 1000 };
  await redis?.set(TOKEN_KEY, held, { ex: lasts }).catch(() => {});
  return held.token;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[|\]\]>/g, "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, n) => ENTITIES[n])
    .trim();

const field = (block: string, name: string) =>
  decode(block.match(new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`))?.[1] ?? "");

function parse(xml: string): EtsyListing[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap(([, block]) => {
    if (field(block, "mid") !== ETSY_MID || !/<price currency="USD"/.test(block)) return [];
    const sale = Number(field(block, "saleprice"));
    const price = sale > 0 ? sale : Number(field(block, "price"));
    const title = field(block, "productname");
    const url = field(block, "linkurl");
    const imageUrl = field(block, "imageurl");
    if (!title || !(price > 0)) return [];
    if (!url.startsWith("https://click.linksynergy.com/") || !imageUrl.startsWith("https://i.etsystatic.com/")) return [];
    return [{ title, price, url, imageUrl }];
  });
}

// The API rejects these characters in a search.
const clean = (query: string) => query.replace(/[&=?{}\\()[\]\-;~|$!><*%]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();

export async function searchEtsy(query: string): Promise<EtsyListing[]> {
  const keyword = clean(query);
  if (!keyword) return [];
  const key = `giftwhisperer:etsy:search:v1:${keyword}`;
  const hit = await redis?.get<EtsyListing[]>(key).catch(() => null);
  if (hit) return hit;
  const ask = async () =>
    fetch(
      `https://api.linksynergy.com/productsearch/1.0?${new URLSearchParams({ keyword, mid: ETSY_MID, max: String(SEARCH_RESULTS) })}`,
      { headers: { Authorization: `Bearer ${await accessToken()}` }, signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" }
    );
  let res = await ask();
  // A token can be turned down before its time is up. Get a fresh one, once.
  if (res.status === 401) {
    held = null;
    await redis?.del(TOKEN_KEY).catch(() => {});
    res = await ask();
  }
  if (!res.ok) throw new Error(`Rakuten search ${res.status}`);
  const listings = parse(await res.text());
  await redis?.set(key, listings, { ex: CACHE_SECONDS }).catch(() => {});
  return listings;
}
