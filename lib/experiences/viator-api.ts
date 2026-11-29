// Server-only: the few read calls we make to Viator's partner API. Product links
// returned here already carry our affiliate id and must be used as they are.

const BASE = "https://api.viator.com/partner";
const TIMEOUT_MS = 6000;

export const viatorKey = () => process.env.VIATOR_API_KEY_LIVE ?? "";

export interface Listing {
  code: string;
  title: string;
  description: string;
  rating: number;
  reviews: number;
  fromPrice: number;
  url: string;
  imageUrl: string | null;
  /** True when this destination is the listing's main one. */
  primaryHere: boolean;
}

interface RawProduct {
  productCode: string;
  title?: string;
  description?: string;
  productUrl?: string;
  reviews?: { combinedAverageRating?: number; totalReviews?: number };
  pricing?: { summary?: { fromPrice?: number } };
  destinations?: { ref: string; primary?: boolean }[];
  images?: { isCover?: boolean; variants?: { url: string; width: number; height: number }[] }[];
}

async function call<T>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(BASE + path, {
    method: body ? "POST" : "GET",
    headers: {
      "exp-api-key": viatorKey(),
      "Accept-Language": "en-US",
      Accept: "application/json;version=2.0",
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(TIMEOUT_MS),
    // Viator allows results to be reused for an hour at most; we cache the checked
    // answer ourselves, so the raw calls are never cached by the framework.
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Viator ${path.split("/")[1]} ${res.status}`);
  return (await res.json()) as T;
}

function coverImage(images: RawProduct["images"]): string | null {
  const image = images?.find((i) => i.isCover) ?? images?.[0];
  const sized = [...(image?.variants ?? [])].sort((a, b) => a.width - b.width);
  const pick = sized.find((v) => v.width >= 200) ?? sized.at(-1);
  return pick?.url.startsWith("https://") ? pick.url : null;
}

function toListing(p: RawProduct, destinationId: number): Listing {
  return {
    code: p.productCode,
    title: (p.title ?? "").trim(),
    description: p.description ?? "",
    rating: p.reviews?.combinedAverageRating ?? 0,
    reviews: p.reviews?.totalReviews ?? 0,
    fromPrice: p.pricing?.summary?.fromPrice ?? 0,
    url: p.productUrl ?? "",
    imageUrl: coverImage(p.images),
    primaryHere: (p.destinations ?? []).some((d) => d.ref === String(destinationId) && d.primary),
  };
}

export async function searchText(destinationId: number, term: string): Promise<Listing[]> {
  const data = await call<{ products?: { results?: RawProduct[] } }>("/search/freetext", {
    searchTerm: term,
    currency: "USD",
    productFiltering: { destination: String(destinationId) },
    searchTypes: [{ searchType: "PRODUCTS", pagination: { start: 1, count: 20 } }],
  });
  return (data.products?.results ?? []).map((p) => toListing(p, destinationId));
}

export async function searchTag(destinationId: number, tag: number): Promise<Listing[]> {
  const data = await call<{ products?: RawProduct[] }>("/products/search", {
    filtering: { destination: String(destinationId), tags: [tag] },
    pagination: { start: 1, count: 20 },
    currency: "USD",
  });
  return (data.products ?? []).map((p) => toListing(p, destinationId));
}

interface RawLocation {
  location?: { ref?: string };
  pointOfInterestLocation?: { location?: { ref?: string } };
}

/** References to where a listing starts and what it visits. */
export async function productLocationRefs(code: string): Promise<string[]> {
  const data = await call<{
    logistics?: { start?: RawLocation[] };
    itinerary?: { itineraryItems?: RawLocation[]; days?: { items?: RawLocation[] }[] };
  }>(`/products/${encodeURIComponent(code)}`);
  const stops = [...(data.itinerary?.itineraryItems ?? []), ...(data.itinerary?.days ?? []).flatMap((d) => d.items ?? [])];
  const refs = [
    ...(data.logistics?.start ?? []).map((s) => s.location?.ref),
    ...stops.map((s) => s.pointOfInterestLocation?.location?.ref),
  ];
  return [...new Set(refs.filter((r): r is string => !!r))];
}

/** Coordinates for location references. Some providers return none. */
export async function locationCenters(refs: string[]): Promise<Map<string, { lat: number; lng: number }>> {
  const centers = new Map<string, { lat: number; lng: number }>();
  if (refs.length === 0) return centers;
  const data = await call<{ locations?: { reference: string; center?: { latitude: number; longitude: number } }[] }>(
    "/locations/bulk",
    { locations: refs.slice(0, 400) }
  );
  for (const l of data.locations ?? []) {
    if (l.center) centers.set(l.reference, { lat: l.center.latitude, lng: l.center.longitude });
  }
  return centers;
}
