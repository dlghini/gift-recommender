import { BUDGET_BANDS, fitsBudget } from "@/lib/budget";
import { creatorsConfigured, searchAmazon, type AmazonItem } from "./creators";
import { chooseProduct } from "./match";

// Off unless switched on, so the site behaves as before without it.
export const amazonProductsEnabled = () => process.env.AMAZON_PRODUCTS === "on" && creatorsConfigured();

// How many results the match check reads.
const CHOICES = 8;

export interface ProductLookup {
  /** "over": the idea matched a real product that costs more than the budget allows. */
  result: "found" | "over" | "none" | "error";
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
 * The Amazon product for a gift idea, at its real price. The search has no price
 * cap, so an idea whose real product costs more than the budget shows up as
 * "over" (and the page can swap it) instead of matching a cheaper look-alike.
 * Products inside the budget are offered to the match check first; a somewhat
 * cheaper exact match (down to 80% of the budget's floor, e.g. $200 on $250+) still counts.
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
    // Up to 10% over the top of the budget still counts as fitting it.
    const maxPrice = band && Number.isFinite(band[1]) ? band[1] * 1.1 : null;
    const found = await searchAmazon(idea.searchQuery || idea.name, null, deadline);
    if ("error" in found) return done({ result: "error", error: found.error });
    // Far under the budget is a different gift (or an odd third-party price), not a bargain.
    const lowest = band ? band[0] * 0.8 : 0;
    const priced = found.items.filter((i) => i.price >= lowest);
    const fits = (i: AmazonItem) => fitsBudget(budget, `$${i.price}`);
    const affordable = (i: AmazonItem) => maxPrice === null || i.price <= maxPrice;
    const ordered = [
      ...priced.filter(fits),
      ...priced.filter((i) => !fits(i) && affordable(i)),
      ...priced.filter((i) => !affordable(i)),
    ].slice(0, CHOICES);
    if (ordered.length === 0) return done({ result: "none", cached: found.cached });
    const choice = await chooseProduct(idea, ordered.map((i) => i.title), deadline - Date.now());
    if (choice === null) return done({ result: "none", cached: found.cached });
    const item = ordered[choice];
    if (!affordable(item)) {
      // No result was affordable, so a kind of item (not a brand) may only have
      // looked expensive. One capped search settles it before calling it over.
      if (maxPrice !== null && !priced.some(affordable)) {
        const capped = await searchAmazon(idea.searchQuery || idea.name, maxPrice, deadline);
        const options = "error" in capped ? [] : capped.items.filter((i) => i.price >= lowest && affordable(i));
        const cheaper = [...options.filter(fits), ...options.filter((i) => !fits(i))].slice(0, CHOICES);
        if (cheaper.length > 0) {
          const pick = await chooseProduct(idea, cheaper.map((i) => i.title), deadline - Date.now()).catch(() => null);
          if (pick !== null) return done({ result: "found", item: cheaper[pick], inBudget: fits(cheaper[pick]), cached: false });
        }
      }
      return done({ result: "over", item, inBudget: false, cached: found.cached });
    }
    return done({ result: "found", item, inBudget: fits(item), cached: found.cached });
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    const message = /timeout|abort/i.test(name) || /timed out/i.test(String(error)) ? "timeout" : String(error).slice(0, 80);
    console.error("[amazon product]", message);
    return done({ result: "error", error: message });
  }
}
