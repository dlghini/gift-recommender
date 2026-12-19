import type { GiftGuide } from "./types";
import { bookLovers } from "./book-lovers";
import { coffeeLovers } from "./coffee-lovers";
import { dogLovers } from "./dog-lovers";
import { catLovers } from "./cat-lovers";
import { wineLovers } from "./wine-lovers";
import { menWhoHaveEverything } from "./men-who-have-everything";
import { personWhoHasEverything } from "./person-who-has-everything";
import { womenWhoHaveEverything } from "./women-who-have-everything";
import { dadWhoHasEverything } from "./dad-who-has-everything";
import { momWhoHasEverything } from "./mom-who-has-everything";
import { grandparentsWhoHaveEverything } from "./grandparents-who-have-everything";
import { husbandWhoHasEverything } from "./husband-who-has-everything";
import { retroGifts } from "./retro-gifts";
import { nostalgiaGifts80s } from "./80s-nostalgia-gifts";
import { nostalgiaGifts90s } from "./90s-nostalgia-gifts";
import { nostalgiaGifts70s } from "./70s-nostalgia-gifts";
import { nostalgiaGifts2000s } from "./2000s-nostalgia-gifts";
import { golfers } from "./golfers";
import { gardeners } from "./gardeners";
import { plantLovers } from "./plant-lovers";
import { housewarming } from "./housewarming";
import { boyfriend } from "./boyfriend";
import { whiteElephant } from "./white-elephant";
import { secretSanta } from "./secret-santa";
import { valentinesGiftsForHim } from "./valentines-gifts-for-him";

// Order here is the order they appear on the /gifts-for index.
export const GIFT_GUIDES: GiftGuide[] = [
  bookLovers,
  coffeeLovers,
  wineLovers,
  dogLovers,
  catLovers,
  menWhoHaveEverything,
  personWhoHasEverything,
  womenWhoHaveEverything,
  dadWhoHasEverything,
  momWhoHasEverything,
  grandparentsWhoHaveEverything,
  husbandWhoHasEverything,
  retroGifts,
  nostalgiaGifts70s,
  nostalgiaGifts80s,
  nostalgiaGifts90s,
  nostalgiaGifts2000s,
  golfers,
  gardeners,
  plantLovers,
  housewarming,
  boyfriend,
  whiteElephant,
  secretSanta,
  valentinesGiftsForHim,
];

const BY_SLUG = new Map(GIFT_GUIDES.map((g) => [g.slug, g]));

export function getGuide(slug: string): GiftGuide | undefined {
  return BY_SLUG.get(slug);
}

export function allGuideSlugs(): string[] {
  return GIFT_GUIDES.map((g) => g.slug);
}

export type { GiftGuide } from "./types";
