import { experienceFloor } from "@/lib/budget";
import { ACTIVITIES, describeActivity, type ActivityKey } from "./activities";
import { MAX_MILES, milesBetween, type Destination } from "./destinations";
import { judgeListings } from "./judge";
import { redis } from "./redis";
import { locationCenters, productLocationRefs, searchTag, searchText, viatorKey, type Listing } from "./viator-api";

// The rule: show an experience only when a specific listing passes every check.
// Anything that fails or cannot be checked means no experience card.

export interface VerifiedListing {
  title: string;
  price: string;
  url: string;
  imageUrl: string | null;
  rating: number;
  reviews: number;
}

export type VerifyResult =
  | { status: "verified"; listing: VerifiedListing }
  | { status: "none" | "error" | "timeout" };

const MIN_RATING = 4;
const MIN_REVIEWS = 5;
const DISTANCE_CANDIDATES = 8;
const JUDGE_CANDIDATES = 5;
const DEADLINE_MS = 12000;
// Viator allows results to be reused for up to an hour.
const CACHE_SECONDS = 3600;

const BUDGET_TOP: Record<string, number> = { "under-25": 25, "25-50": 50, "50-100": 100, "100-250": 250 };
const BLOCKED = /cannabis|marijuana|\bweed\b|\b420\b|puff,? ?pass|\bcbd\b|adults?[- ]only|erotic|burlesque|strip(per| club)|\bnude\b|boudoir|gift ?card/i;
// Phone-app and audio walks make a weak present.
const SELF_GUIDED = /self[- ]?guided|audio (tour|guide)|smartphone/i;
// A present for one person can't depend on bringing someone else. Checked in the
// title and the description, where operators often mention it.
const GROUP_MINIMUM =
  /\b(\d+|two|three|four|five|six) (people|persons|guests|passengers|adults|participants) or more\b|\b(\d+|two|three|four|five|six) or more (people|persons|guests|passengers|adults|participants)\b|\b(only book for|book for at least) (\d+|two|three|four)\b|\bminimum (of |booking (of |is )?)?(\d+|two|three|four) (people|persons|guests|passengers|adults|participants)\b|\b(do not|don't|cannot|can't) (accommodate|accept)\b[^.!]{0,40}\b(part(y|ies)|booking)s? (of |for )?(1|one)\b/i;
const GROUP_TITLE = /\b(\d+|two|three|four|five|six) or more\b/i;

export const experiencesEnabled = () => viatorKey() !== "";

export interface VerifyRequest {
  activity: ActivityKey;
  destination: Destination;
  budget: string;
  ageRange: string;
}

async function findListing({ activity, destination, budget, ageRange }: VerifyRequest): Promise<VerifiedListing | null> {
  const spec = ACTIVITIES[activity];
  const [byText, ...byTag] = await Promise.all([
    searchText(destination.id, spec.search),
    // Category searches only add to and re-order the results, so one failing is fine.
    ...spec.tags.map((tag) => searchTag(destination.id, tag).catch(() => [])),
  ]);

  const tagged = new Set(byTag.flat().map((l) => l.code));
  const top = BUDGET_TOP[budget] ?? Infinity;
  const floor = experienceFloor(budget);
  const seen = new Map<string, { listing: Listing; rank: number }>();
  for (const listing of [...byTag.flat(), ...byText]) {
    if (seen.has(listing.code)) continue;
    // A listing must name the activity. Matching on Viator's category alone was
    // wrong far too often in testing.
    if (!spec.title.test(listing.title)) continue;
    if (listing.rating < MIN_RATING || listing.reviews < MIN_REVIEWS) continue;
    if (!listing.primaryHere || !listing.url.startsWith("https://www.viator.com/")) continue;
    if (listing.fromPrice <= 0 || listing.fromPrice < floor || listing.fromPrice > top) continue;
    if (BLOCKED.test(`${listing.title} ${listing.description}`)) continue;
    if (SELF_GUIDED.test(listing.title) || GROUP_TITLE.test(listing.title)) continue;
    if (GROUP_MINIMUM.test(`${listing.title}. ${listing.description}`)) continue;
    // Title and category agreeing was by far the most reliable signal in testing.
    seen.set(listing.code, { listing, rank: tagged.has(listing.code) ? 0 : 1 });
  }
  const candidates = [...seen.values()]
    .sort((a, b) => a.rank - b.rank || b.listing.reviews - a.listing.reviews)
    .slice(0, DISTANCE_CANDIDATES)
    .map((c) => c.listing);
  if (candidates.length === 0) return null;

  // "Main destination" includes long day trips, so measure where each one actually goes.
  // A listing whose details can't be read can't be checked, so it is left out.
  const refs = await Promise.all(candidates.map((c) => productLocationRefs(c.code).catch(() => null)));
  const centers = await locationCenters([...new Set(refs.flatMap((r) => r ?? []))]);
  const nearby = candidates
    .filter((_, i) =>
      refs[i]?.every((ref) => {
        const at = centers.get(ref);
        return !at || milesBetween(destination.lat, destination.lng, at.lat, at.lng) <= MAX_MILES;
      })
    )
    .slice(0, JUDGE_CANDIDATES);
  if (nearby.length === 0) return null;

  const passed = await judgeListings({
    activity: describeActivity(activity),
    city: destination.label,
    minor: ageRange === "Under 10" || ageRange === "10–17",
    listings: nearby,
  });
  const winner = nearby[passed.indexOf(true)];
  if (!winner) return null;

  return {
    title: winner.title.slice(0, 120),
    price: `From $${Math.ceil(winner.fromPrice)}`,
    url: winner.url,
    imageUrl: winner.imageUrl,
    rating: Math.round(winner.rating * 10) / 10,
    reviews: winner.reviews,
  };
}

export async function verifyExperience(request: VerifyRequest): Promise<VerifyResult> {
  if (!experiencesEnabled()) return { status: "none" };
  const minor = request.ageRange === "Under 10" || request.ageRange === "10–17";
  const cacheKey = `giftwhisperer:exp:v8:${request.destination.id}:${request.activity}:${request.budget}:${minor ? "u18" : "adult"}`;

  if (redis) {
    try {
      const hit = await redis.get<{ listing: VerifiedListing | null }>(cacheKey);
      if (hit) return hit.listing ? { status: "verified", listing: hit.listing } : { status: "none" };
    } catch (cacheError) {
      console.error("[experience cache]", cacheError);
    }
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), DEADLINE_MS);
    });
    const listing = await Promise.race([findListing(request), timeout]);
    if (listing === "timeout") return { status: "timeout" };
    if (redis) {
      try {
        await redis.set(cacheKey, { listing }, { ex: CACHE_SECONDS });
      } catch (cacheError) {
        console.error("[experience cache]", cacheError);
      }
    }
    return listing ? { status: "verified", listing } : { status: "none" };
  } catch (error) {
    console.error("[experience check]", request.activity, request.destination.label, error instanceof Error ? error.message : error);
    return { status: "error" };
  } finally {
    clearTimeout(timer);
  }
}
