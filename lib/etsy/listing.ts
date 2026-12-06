import { fitsBudget } from "@/lib/budget";
import { mentionsLeather } from "@/lib/materials";
import { chooseListing } from "./match";
import { rakutenConfigured, searchEtsy, type EtsyListing } from "./rakuten";

export type { EtsyListing };

// Off unless switched on, so the site behaves as before without it.
export const etsyListingsEnabled = () => process.env.ETSY_LISTINGS === "on" && rakutenConfigured();

// How many in-budget results the match check reads.
const CHOICES = 8;

export interface ListingLookup {
  result: "found" | "none" | "error";
  listing?: EtsyListing;
  ms: number;
}

export async function findEtsyListing(idea: { name: string; searchQuery: string }, budget: string): Promise<ListingLookup> {
  const started = Date.now();
  const done = (result: ListingLookup["result"], listing?: EtsyListing) => ({ result, listing, ms: Date.now() - started });
  try {
    // An idea that isn't leather must not turn into leather through its listing.
    const leatherIdea = mentionsLeather(`${idea.name} ${idea.searchQuery}`);
    const fitting = (await searchEtsy(idea.searchQuery))
      .filter((l) => fitsBudget(budget, `$${l.price}`) && (leatherIdea || !mentionsLeather(l.title)))
      .slice(0, CHOICES);
    if (fitting.length === 0) return done("none");
    const choice = await chooseListing(idea, fitting.map((l) => l.title));
    return choice === null ? done("none") : done("found", fitting[choice]);
  } catch (error) {
    console.error("[etsy listing]", error instanceof Error ? error.message : error);
    return done("error");
  }
}
