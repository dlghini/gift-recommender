// Product picks only ever show a photo someone has looked at and approved for
// that kind of item. A type with no approved photo shows its category graphic.
// To add one: put the file in public/gift-photos/ and list its name here. It
// must show the kind of item and no brand we might not be recommending.

export type ArtKind =
  | "audio" | "reading" | "writing" | "wearable" | "bags" | "home" | "art" | "kitchen" | "drink"
  | "games" | "style" | "tech" | "photo" | "garden" | "fitness" | "outdoors" | "kids" | "travel" | "care" | "gift";

export const PHOTO_TYPES = {
  headphones: { label: "Headphones", art: "audio", files: ["headphones-1971383.jpg"] },
  speaker: { label: "Speaker", art: "audio", files: ["speaker-2562336.jpg", "speaker-2557525.jpg"] },
  "record-player": { label: "Record player or vinyl", art: "audio", files: ["record-player-7792956.jpg", "record-player-4808792.jpg"] },
  "e-reader": { label: "E-reader or tablet", art: "reading", files: ["e-reader-1867751.jpg", "e-reader-3610618.jpg"] },
  book: { label: "Book", art: "reading", files: ["book-6941418.jpg", "book-1760998.jpg"] },
  journal: { label: "Journal or notebook", art: "writing", files: ["journal-420011.jpg", "journal-4806076.jpg"] },
  watch: { label: "Watch or fitness tracker", art: "wearable", files: [] },
  bag: { label: "Bag or backpack, not a suitcase", art: "bags", files: ["bag-2728000.png", "bag-2751381.png"] },
  wallet: { label: "Wallet or card holder", art: "travel", files: ["wallet-3548021.jpg", "wallet-1013789.jpg"] },
  luggage: { label: "Suitcase, luggage or travel accessory", art: "travel", files: [] },
  candle: { label: "Candle", art: "home", files: ["candle-1433175.jpg", "candle-913908.jpg"] },
  blanket: { label: "Blanket or pillow", art: "home", files: ["blanket-4788242.jpg"] },
  "home-decor": { label: "Home decor", art: "home", files: ["home-decor-7173793.jpg", "home-decor-8765477.jpg", "home-decor-3292932.jpg"] },
  "art-print": { label: "Art print, poster or map", art: "art", files: ["art-print-5572719.jpg", "art-print-2558279.jpg", "art-print-4678446.jpg"] },
  "art-supplies": { label: "Art or craft supplies", art: "art", files: ["art-supplies-4226688.jpg", "art-supplies-3445376.jpg", "art-supplies-3665051.jpg"] },
  cookware: { label: "Cookware", art: "kitchen", files: ["cookware-6660815.jpg", "cookware-6660682.jpg", "cookware-1271991.jpg"] },
  "kitchen-tool": { label: "Kitchen tool or appliance", art: "kitchen", files: ["kitchen-tool-7471627.jpg", "kitchen-tool-1839061.jpg", "kitchen-tool-436885.jpg"] },
  apron: { label: "Apron", art: "kitchen", files: ["apron-1868396.jpg", "apron-8364737.jpg"] },
  drinkware: { label: "Tumbler, bottle, mug or glassware", art: "drink", files: ["drinkware-5063295.jpg", "drinkware-459324.jpg", "drinkware-3025022.jpg"] },
  "food-drink": { label: "Food, coffee or tea", art: "drink", files: ["food-drink-4188839.jpg", "food-drink-4188829.jpg", "food-drink-2714970.jpg"] },
  games: { label: "Video game, console or controller", art: "games", files: ["games-1535038.jpg"] },
  "board-game": { label: "Board game or puzzle", art: "games", files: ["board-game-1511866.jpg", "board-game-1925425.jpg"] },
  clothing: { label: "Clothing", art: "style", files: ["clothing-1283863.jpg", "clothing-1981518.jpg", "clothing-1222876.jpg"] },
  "hat-scarf": { label: "Hat, scarf or gloves", art: "style", files: [] },
  jewelry: { label: "Jewelry", art: "style", files: ["jewelry-2867205.jpg"] },
  "tech-accessory": { label: "Charger or tech accessory", art: "tech", files: ["tech-accessory-7093444.jpg"] },
  "smart-device": { label: "Smart home device", art: "tech", files: [] },
  camera: { label: "Camera or photo gear", art: "photo", files: ["camera-820018.jpg"] },
  plant: { label: "Plant or garden", art: "garden", files: ["plant-7367379.jpg", "plant-1842095.jpg", "plant-716579.jpg"] },
  fitness: { label: "Fitness equipment", art: "fitness", files: ["fitness-1916724.jpg", "fitness-1916731.jpg"] },
  outdoor: { label: "Outdoor gear", art: "outdoors", files: ["outdoor-4953350.jpg"] },
  toy: { label: "Toy or building set", art: "kids", files: ["toy-9704503.jpg", "toy-4913375.jpg"] },
  "personal-care": { label: "Personal care or relaxation", art: "care", files: ["personal-care-8429699.jpg", "personal-care-3119132.jpg", "personal-care-2333412.jpg"] },
  other: { label: "Anything else", art: "gift", files: [] },
} satisfies Record<string, { label: string; art: ArtKind; files: string[] }>;

export type PhotoType = keyof typeof PHOTO_TYPES;
export const PHOTO_TYPE_KEYS = Object.keys(PHOTO_TYPES) as PhotoType[];

const FOLDER = "/gift-photos/";

export function isPhotoType(value: unknown): value is PhotoType {
  return typeof value === "string" && Object.hasOwn(PHOTO_TYPES, value);
}

/** An approved photo for this type, the same one each time for the same name. */
export function approvedPhoto(type: unknown, name: string): string | undefined {
  if (!isPhotoType(type)) return undefined;
  const files: string[] = PHOTO_TYPES[type].files;
  if (files.length === 0) return undefined;
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return FOLDER + files[hash % files.length];
}

/** Older saved gifts carry stock-search photos nobody checked. Those are not shown. */
export function usableImage(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  if (url.startsWith(FOLDER)) return url;
  try {
    const host = new URL(url).hostname;
    return host.endsWith(".tripadvisor.com") || host === "i.etsystatic.com" || host === "m.media-amazon.com" ? url : undefined;
  } catch {
    return undefined;
  }
}
