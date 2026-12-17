import { pixabayIdQuery } from "@/lib/pixabay-id";
import type { GiftPick } from "./types";

/**
 * What to look up for a pick's card photo: its chosen photo, then a search (in case that
 * photo is taken down), then its tags as broader fallbacks.
 */
export function photoSearch(pick: GiftPick): { query: string; tags: string[] } {
  const search = pick.imageQuery || pick.searchQuery || pick.name;
  if (!pick.imageId) return { query: search, tags: pick.tags };
  return { query: pixabayIdQuery(pick.imageId), tags: [search, ...pick.tags] };
}
