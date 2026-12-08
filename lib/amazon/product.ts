import { BUDGET_BANDS, fitsBudget } from "@/lib/budget";
import { creatorsConfigured, searchAmazon, type AmazonItem } from "./creators";
import { chooseProduct } from "./match";

// Off unless switched on, so the site behaves as before without it.
export const amazonProductsEnabled = () => process.env.AMAZON_PRODUCTS === "on" && creatorsConfigured();

// How many results the match check reads.
const CHOICES = 8;

export interface ProductLookup {
  result: "found" | "none" | "error";
  item?: AmazonItem;
  /** The found product's real price fits the shopper's budget band. */
  inBudget?: boolean;
  cached?: boolean;
  error?: string;
  ms: number;
}

/** What a card shows for a matched product. Never saved: Amazon's price data may only be kept an hour. */
export interface AmazonListing {
  store: "amazon";
  asin: string;
  title: string;
  priceLabel: string;
  url: string;
  imageUrl: string;
  /** ISO time Amazon gave the price, shown beside it. */
  asOf: string;
}

export const toListing = (item: AmazonItem): AmazonListing => ({
  store: "amazon",
  asin: item.asin,
  title: item.title,
  priceLabel: `$${item.price.toFixed(2)}`,
  url: item.url,
  imageUrl: item.imageUrl,
  asOf: new Date(item.fetchedAt).toISOString(),
});

/**
 * The Amazon product for a gift idea, priced at most the top of the budget.
 * Products inside the budget are offered to the match check first; a somewhat
 * cheaper exact match (down to half the budget's floor) is still better than a
 * wrong guessed price.
 */
export async function findAmazonProduct(
  idea: { name: string; searchQuery: string; rationale?: string },
  budget: string,
  deadline: number
): Promise<ProductLookup> {
  const started = Date.now();
  const done = (rest: Omit<ProductLookup, "ms">): ProductLookup => ({ ...rest, ms: Date.now() - started });
  try {
    const band = BUDGET_BANDS[budget];
    const maxPrice = band && Number.isFinite(band[1]) ? band[1] * 1.1 : null;
    const found = await searchAmazon(idea.searchQuery || idea.name, maxPrice, deadline);
    if ("error" in found) return done({ result: "error", error: found.error });
    // Far under the budget is a different gift (or an odd third-party price), not a bargain.
    const lowest = band ? band[0] / 2 : 0;
    const priced = found.items.filter((i) => (maxPrice === null || i.price <= maxPrice) && i.price >= lowest);
    const fits = (i: AmazonItem) => fitsBudget(budget, `$${i.price}`);
    const ordered = [...priced.filter(fits), ...priced.filter((i) => !fits(i))].slice(0, CHOICES);
    if (ordered.length === 0) return done({ result: "none", cached: found.cached });
    const choice = await chooseProduct(idea, ordered.map((i) => i.title), deadline - Date.now());
    if (choice === null) return done({ result: "none", cached: found.cached });
    const item = ordered[choice];
    return done({ result: "found", item, inBudget: fits(item), cached: found.cached });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    const message = /timeout|abort/i.test(name) || /timed out/i.test(String(error)) ? "timeout" : String(error).slice(0, 80);
    console.error("[amazon product]", message);
    return done({ result: "error", error: message });
  }
}
