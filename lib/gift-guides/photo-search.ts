import type { GiftPick } from "./types";

/** What to search for a pick's card photo, with its tags as broader fallbacks. */
export function photoSearch(pick: GiftPick): { query: string; tags: string[] } {
  return { query: pick.imageQuery || pick.searchQuery || pick.name, tags: pick.tags };
}
