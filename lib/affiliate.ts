// Affiliate link builders. Everything links to a store *search*, never a single
// listing, so a link keeps working after an individual product sells out or
// changes. Same IDs and shape as the builders in the wizard and landing page.
import { amazonPriceRange } from "@/lib/budget";

const RAKUTEN_ID = "wa9JRgUhXO8";
const ETSY_MID = "54027";
// Viator needs all three: pid and mcid tie a booking to the account, medium
// labels the traffic in its reports. Matches the partner dashboard's link tool.
const VIATOR_TRACKING = "pid=P00304135&mcid=42383&medium=link";
// One Associates tracking ID per place a link appears, so Amazon's earnings report
// shows which part of the site an order came from. The home page keeps the store's
// main ID on purpose: Amazon's site check looks for it on the landing page.
// A new ID must exist in Associates before it is used here, or its sales are lost.
const AMAZON_TAGS = {
  home: "giftwhisper0e-20",
  finder: "gwfinder-20",
  guide: "gwguides-20",
} as const;
export type AmazonSurface = keyof typeof AMAZON_TAGS;
const MEMOLIO_URL = "https://memolio.io/?ref=GIFTWHISPERER-5";

export type Store = "amazon" | "etsy" | "viator" | "memolio";

export function buildViatorSearchLink(text: string): string {
  return `https://www.viator.com/searchResults/all?text=${encodeURIComponent(text)}&${VIATOR_TRACKING}`;
}

// With a budget, Amazon only lists items in that price range, so a link can't
// land on a result far outside what the shopper chose.
export function buildAmazonUrl(surface: AmazonSurface, searchQuery: string, budget = ""): string {
  const range = amazonPriceRange(budget);
  const priceFilter = range ? `&rh=p_36%3A${range}` : "";
  return `https://www.amazon.com/s?k=${encodeURIComponent(searchQuery)}&tag=${AMAZON_TAGS[surface]}${priceFilter}`;
}

// Used by the gift guides.
export function buildAffiliateUrl(store: Store, searchQuery: string): string {
  if (store === "memolio") return MEMOLIO_URL;
  if (store === "amazon") return buildAmazonUrl("guide", searchQuery);
  const q = encodeURIComponent(searchQuery);
  if (store === "viator") {
    return buildViatorSearchLink(searchQuery);
  }
  if (store === "etsy") {
    const etsyUrl = `https://www.etsy.com/search?q=${q}`;
    return `https://click.linksynergy.com/deeplink?id=${RAKUTEN_ID}&mid=${ETSY_MID}&murl=${encodeURIComponent(etsyUrl)}`;
  }
  return buildAmazonUrl("guide", searchQuery);
}
