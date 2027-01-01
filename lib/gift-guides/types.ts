import type { Store } from "@/lib/affiliate";

export interface GiftPick {
  /** Specific, real, widely available product or bookable experience type. */
  name: string;
  /** Realistic range, e.g. "$25–$45". */
  price: string;
  /** One or two sentences on why it fits this recipient. */
  why: string;
  /**
   * Daniel's own first-hand experience, shown as "Daniel's note: ...". Their
   * words with typo fixes only. Never write or extend one for them.
   */
  note?: string;
  /** Optional one-line "who it suits", shown as "Best for: ..." under the blurb. */
  bestFor?: string;
  /** 1–3 interest/theme tags (drive the emoji fallback). */
  tags: string[];
  store: Store;
  /** 2–5 word query that reliably surfaces this on the store. */
  searchQuery: string;
  /**
   * Pixabay ID of the card photo. Look at the photo before choosing it, then run
   * scripts/guide-photos.mjs to save our copy. The build fails without one.
   */
  imageId: number;
}

export interface GiftGuideSection {
  heading: string;
  picks: GiftPick[];
}

export interface GiftGuide {
  /** URL slug under /gifts-for/, e.g. "book-lovers". */
  slug: string;
  /** The exact target keyword, e.g. "gifts for book lovers". */
  keyword: string;
  h1: string;
  title: string;
  description: string;
  /** Intro paragraphs. */
  intro: string[];
  sections: GiftGuideSection[];
  /** Optional ideas that cost nothing, shown after the picks with no store links. */
  freeIdeas?: { heading: string; items: { name: string; text: string }[] };
  faq: { q: string; a: string }[];
  /** Sibling guide slugs to cross-link. */
  related: string[];
  /** ISO date the guide first went live (from git history); feeds Article schema. */
  published: string;
  /** ISO date, shown in the byline. */
  updated: string;
}
