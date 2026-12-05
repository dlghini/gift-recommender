// Product picks only ever show a photo someone has looked at and approved for
// that kind of item. A type with no approved photo shows its category graphic.
// To add one: put the file in public/gift-photos/ and list its name here. It
// must show the kind of item and no brand we might not be recommending.

export type ArtKind =
  | "audio" | "reading" | "writing" | "wearable" | "bags" | "home" | "art" | "kitchen" | "drink"
  | "games" | "style" | "tech" | "photo" | "garden" | "fitness" | "outdoors" | "kids" | "travel" | "care" | "gift";

export const PHOTO_TYPES = {
  headphones: { label: "Headphones", art: "audio", files: [] },
  speaker: { label: "Speaker", art: "audio", files: [] },
  "record-player": { label: "Record player or vinyl", art: "audio", files: [] },
  "e-reader": { label: "E-reader or tablet", art: "reading", files: [] },
  book: { label: "Book", art: "reading", files: [] },
  journal: { label: "Journal or notebook", art: "writing", files: [] },
  watch: { label: "Watch or fitness tracker", art: "wearable", files: [] },
  bag: { label: "Bag or backpack", art: "bags", files: [] },
  wallet: { label: "Wallet or travel accessory", art: "travel", files: [] },
  candle: { label: "Candle", art: "home", files: [] },
  blanket: { label: "Blanket or pillow", art: "home", files: [] },
  "home-decor": { label: "Home decor", art: "home", files: [] },
  "art-print": { label: "Art print, poster or map", art: "art", files: [] },
  "art-supplies": { label: "Art or craft supplies", art: "art", files: [] },
  cookware: { label: "Cookware", art: "kitchen", files: [] },
  "kitchen-tool": { label: "Kitchen tool or appliance", art: "kitchen", files: [] },
  apron: { label: "Apron", art: "kitchen", files: [] },
  drinkware: { label: "Tumbler, bottle, mug or glassware", art: "drink", files: [] },
  "food-drink": { label: "Food, coffee or tea", art: "drink", files: [] },
  games: { label: "Video game, console or controller", art: "games", files: [] },
  "board-game": { label: "Board game or puzzle", art: "games", files: [] },
  clothing: { label: "Clothing", art: "style", files: [] },
  "hat-scarf": { label: "Hat, scarf or gloves", art: "style", files: [] },
  jewelry: { label: "Jewelry", art: "style", files: [] },
  "tech-accessory": { label: "Charger or tech accessory", art: "tech", files: [] },
  "smart-device": { label: "Smart home device", art: "tech", files: [] },
  camera: { label: "Camera or photo gear", art: "photo", files: [] },
  plant: { label: "Plant or garden", art: "garden", files: [] },
  fitness: { label: "Fitness equipment", art: "fitness", files: [] },
  outdoor: { label: "Outdoor gear", art: "outdoors", files: [] },
  toy: { label: "Toy or building set", art: "kids", files: [] },
  "personal-care": { label: "Personal care or relaxation", art: "care", files: [] },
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
    return new URL(url).hostname.endsWith(".tripadvisor.com") ? url : undefined;
  } catch {
    return undefined;
  }
}
