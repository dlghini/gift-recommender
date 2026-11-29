// Affiliate link builders. Everything links to a store *search*, never a single
// listing, so a link keeps working after an individual product sells out or
// changes. Same IDs and shape as the builders in the wizard and landing page.
const RAKUTEN_ID = "wa9JRgUhXO8";
const ETSY_MID = "54027";
// Viator needs all three: pid and mcid tie a booking to the account, medium
// labels the traffic in its reports. Matches the partner dashboard's link tool.
const VIATOR_TRACKING = "pid=P00304135&mcid=42383&medium=link";
const AMAZON_TAG = "giftwhisper0e-20";
const MEMOLIO_URL = "https://memolio.io/?ref=GIFTWHISPERER-5";

export type Store = "amazon" | "etsy" | "viator" | "memolio";

export function buildViatorSearchLink(text: string): string {
  return `https://www.viator.com/searchResults/all?text=${encodeURIComponent(text)}&${VIATOR_TRACKING}`;
}

export function buildAffiliateUrl(store: Store, searchQuery: string): string {
  if (store === "memolio") return MEMOLIO_URL;
  const q = encodeURIComponent(searchQuery);
  if (store === "viator") {
    return buildViatorSearchLink(searchQuery);
  }
  if (store === "etsy") {
    const etsyUrl = `https://www.etsy.com/search?q=${q}`;
    return `https://click.linksynergy.com/deeplink?id=${RAKUTEN_ID}&mid=${ETSY_MID}&murl=${encodeURIComponent(etsyUrl)}`;
  }
  return `https://www.amazon.com/s?k=${q}&tag=${AMAZON_TAG}`;
}
