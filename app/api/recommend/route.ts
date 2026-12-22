import Anthropic from "@anthropic-ai/sdk";
import { after } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getDb } from "@/lib/db";
import { aboutPrice, budgetMiss, fitsBudget } from "@/lib/budget";
import { PHOTO_TYPES, PHOTO_TYPE_KEYS, approvedPhoto, type PhotoType } from "@/lib/gift-photos";
import { cleanGift, isUnfinished } from "@/lib/gift-format";
import { finishedGifts } from "@/lib/gift-stream";
import { etsyListingsEnabled, findEtsyListing, type ListingLookup } from "@/lib/etsy/listing";
import { expectListings, leaveListings, type RunListings } from "@/lib/etsy/pending";
import { leatherLast } from "@/lib/materials";
import { amazonProductsEnabled, findAmazonProduct, toListing, type ProductLookup } from "@/lib/amazon/product";
import { logRunEvent, isValidRunId } from "@/lib/run-events";
import { ACTIVITIES, ACTIVITY_KEYS, isActivityKey, type ActivityKey } from "@/lib/experiences/activities";
import { resolveCity, stateHint, type Destination } from "@/lib/experiences/destinations";
import { experiencesEnabled, verifyExperience, type VerifyResult } from "@/lib/experiences/verify";

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN ? Redis.fromEnv() : null;

const ratelimit = redis
  ? new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(25, "1 h"),
      prefix: "giftwhisperer:ratelimit",
    })
  : null;

const client = new Anthropic();

// Once the ideas are written, the page waits at most this long for Amazon. Past
// it, a card keeps its search link: a slow or refused lookup never holds up the
// page or breaks it.
const AMAZON_LOOKUP_MS = 3000;
// A lookup that starts while later ideas are still being written can take a bit
// longer, since nobody is waiting on it yet.
const AMAZON_EARLY_LOOKUP_MS = 5000;

// --- eval:begin --- Everything from here to eval:end is also loaded by the offline
// quality eval (evals/finder/, scripts/study/run.mjs), so the eval can't drift from the site.
// Keep it free of imports other than PHOTO_TYPES/PHOTO_TYPE_KEYS/ACTIVITIES/ACTIVITY_KEYS/fitsBudget/budgetMiss.

// The LLM produces a ranked candidate pool and we show SHOWN_COUNT of them. When
// experiences are possible the pool is larger: an experience is only shown once a
// real listing has been checked for it, and a gift takes its slot when none passes.
// Logging the full pool is the one thing we can't backfill later. Pool size is a
// latency lever — every extra candidate is more output tokens on the critical path.
const CANDIDATE_POOL_SIZE = 4;
const SHOWN_COUNT = 3;
// A page with fewer products than this is topped up with the nearest budget misses.
const MIN_SHOWN = 2;

const SYSTEM_PROMPT = `You are a thoughtful gift recommendation expert. Given details about a gift recipient, recommend a ranked list of gifts (best fit first) that are genuinely well-suited to them. Return exactly as many as the request asks for. Vary the list across categories, price points inside the stated budget, and a mix of safe and slightly unexpected picks.

Only suggest real products or experiences that actually exist and are widely available for purchase/booking. Stick to well-known brands and real, bookable experience types — do not invent product names or combine brand names with model numbers you are not sure about.

For each gift provide:
- name: a specific, real product name (e.g. "Kindle Paperwhite" not "e-reader"). For experiences, the name of the activity you picked.
- price: what this usually costs new at a major US retailer, formatted as "$X" or "$X–$Y". Report the usual price honestly and never adjust it to suit the budget: choose a different gift instead. If you are not reasonably sure what a named model costs, suggest the type of item without the model. For experiences, give a realistic typical price per person for that kind of activity.
- rationale: a warm, personalized rationale of 2 sentences explaining why it suits this specific person. Never name the brand or model in it. For experiences, write about the activity in general: the exact class, venue or tour is chosen later, so never mention a dish, a drink, a place or any detail a particular listing might not offer. Use plain punctuation: no em dashes, use commas or periods instead
- tags: 2–4 short interest or theme tags
- photoType: the kind of item, exactly one of: ${PHOTO_TYPE_KEYS.map((k) => `${k} (${PHOTO_TYPES[k].label})`).join(", ")}. Use "other" when none truly fits, and for experiences.
- kind: what the item is, in 2 to 5 plain words a shopper would search, with no brand or model ("clip-on Bluetooth speaker" for a JBL Clip). For experiences, the name of the activity.
- type: either "product" or "experience". Use "experience" for real, in-person bookable tours, classes, activities, workshops, or tastings. Use "product" for physical items.
- store: "etsy" for handmade, personalized, custom, artisan, vintage, or unique physical items. "amazon" for mainstream branded products, electronics, books, fitness equipment, and anything mass-produced. "viator" for any "experience"-type gift.
- activity: for experiences, exactly one of these, and only experiences from this list: ${ACTIVITY_KEYS.map((k) => `${k} (${ACTIVITIES[k].label})`).join(", ")}. For products, "none".
- searchQuery: the exact text a shopper would type into the store's own search box so the results page fills with the right item. Write it the way someone searches, not the way a catalog titles a listing. Rules:
    * 2 to 6 words. Lead with the concrete object, then the 1-2 attributes that matter most (material, style, format, "personalized", "for <interest>").
    * If "name" is a specific real product you are confident exists (e.g. "Yeti Rambler", "Lodge Cast Iron Skillet", "Kindle Paperwhite"), the searchQuery should surface THAT product: use the distinctive part of its name. Never pair a brand with a model number you are guessing at.
    * If "name" is more of a product type, or the item is niche, or you are not fully sure it exists under that exact name, use a broad category query instead ("linen throw blanket", not "stonewashed Belgian flax lumbar throw"; "over-ear gaming headset", not an invented model).
    * Drop filler words: "great", "unique", "perfect", "best", "gift for", "high quality".
    * By store — amazon: category + key attributes ("cast iron tea kettle", "weighted blanket 15 lb", "beginner watercolor set"). etsy: material or technique + object + personalization/style ("personalized cutting board", "hand poured soy candle set", "custom star map print"). viator: the activity name.

Handmade does not mean leather. Suggest a leather item only when the recipient's details point to leather in particular, and do not fall back on a personalized journal, bookmark or passport holder as the safe handmade pick. Let this person's own interests decide what the thing is and what it is made of.

Make the gifts feel personal and considered. Only suggest an experience the recipient's age makes appropriate: nothing centred on alcohol for anyone under 18.

Avoid stock gifts that could go to almost anyone: tumblers and water bottles, mugs, personalized cutting boards, journals and notebooks, generic gift baskets, spa or bath sets, candles, socks, blankets, gift cards. Suggest one only when the recipient's details ask for it. Each pick should be something a person who shares this recipient's interest would recognise as a good choice, tied to a specific interest or detail you were given.

When the request has additional context, the shopper typed it about this one person, so it outranks the ticked interests. At least two of your top three picks must make direct use of it, and none may go against it (an item they already own, a material or substance they avoid, a size of gift they said would not fit their life).`;

const GIFT_SCHEMA = {
  type: "object",
  properties: {
    gifts: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string" },
          price: { type: "string" },
          rationale: { type: "string" },
          tags: { type: "array", items: { type: "string" } },
          photoType: { type: "string", enum: [...PHOTO_TYPE_KEYS] },
          kind: { type: "string" },
          type: { type: "string", enum: ["product", "experience"] },
          store: { type: "string", enum: ["amazon", "etsy", "viator"] },
          activity: { type: "string", enum: [...ACTIVITY_KEYS, "none"] },
          searchQuery: { type: "string" },
        },
        required: ["name", "price", "rationale", "tags", "photoType", "kind", "type", "store", "activity", "searchQuery"],
        additionalProperties: false,
      },
    },
  },
  required: ["gifts"],
  additionalProperties: false,
};

// How many ideas to ask for and how many experiences may be shown, by preference.
// Spare experiences cover the ones with no bookable listing; spare gifts fill slots.
const MIXES = {
  gifts: {
    count: CANDIDATE_POOL_SIZE,
    maxExperiences: 0,
    instruction: "Every recommendation must be type \"product\".",
  },
  both: {
    count: 5,
    maxExperiences: 1,
    instruction: "The user said this person likes both experiences and physical gifts. Return exactly 2 recommendations of type \"experience\", with different activities and ranked near the top, and 3 of type \"product\".",
  },
  experiences: {
    count: 7,
    maxExperiences: SHOWN_COUNT,
    instruction: "The user said they're shopping for someone who prefers experiences over physical gifts. Return 4 recommendations of type \"experience\", each a different activity, ranked first, followed by 3 of type \"product\" as backups.",
  },
};

const BUDGET_LABELS: Record<string, string> = {
  "under-25": "under $25",
  "25-50": "$25–$50",
  "50-100": "$50–$100",
  "100-250": "$100–$250",
  "250+": "$250 or more",
};

// Sent with the band so both edges are explicit.
const BUDGET_RULES: Record<string, string> = {
  "under-25": "Every pick must usually cost $25 or less.",
  "25-50": "Every pick must usually cost at least $25 and no more than $50.",
  "50-100": "Every pick must usually cost at least $50 and no more than $100.",
  "100-250": "Every pick must usually cost at least $100 and no more than $250.",
  "250+": "Every pick must usually cost at least $250.",
};

type Candidate = {
  name: string;
  price: string;
  rationale: string;
  tags: string[];
  photoType: PhotoType;
  kind: string;
  type: "product" | "experience";
  store: "amazon" | "etsy" | "viator";
  activity: ActivityKey | "none";
  searchQuery: string;
};

// Products whose estimate fits the budget, best first. If too few fit to make a
// page, the nearest misses fill in, still showing their real estimate.
function pickProducts(ranked: number[], price: (i: number) => string, budget: string, wanted: number, least: number): number[] {
  const fitting = ranked.filter((i) => fitsBudget(budget, price(i))).slice(0, wanted);
  if (fitting.length >= least) return fitting;
  const nearest = ranked
    .filter((i) => !fitting.includes(i))
    .sort((a, b) => budgetMiss(budget, price(a)) - budgetMiss(budget, price(b)));
  return [...fitting, ...nearest.slice(0, least - fitting.length)];
}

type SearchInput = {
  relationship: string;
  ageRange: string;
  occasion: string;
  interests: string[];
  freetext: string;
  budget: string;
  exclude: string[];
};

// A typed note that is just a list of interests ("Pets, Chickens"). Notes with a limit
// ("vegan", "already has a Kindle") don't count: sent with those, the rule below pulled
// picks toward the limit. "and" alone isn't a list: "Dungeons and Dragons" is one interest.
const NOT_A_LIST = /\b(no|not|non|never|nothing|none|without|already|has|have|had|own|owns|hates?|dislikes?|avoid|avoids|allerg\w*|sensitiv\w*|intoleran\w*|gluten|dairy|celiac|coeliac|diabet\w*|diet|dieting|kosher|halal|sober|alcoholic|recover\w*|pregnant|expecting|disab\w*|blind|deaf|wheelchair|cancer|chemo|dementia|alzheimer\w*|sick|ill|illness|surgery|depress\w*|anxiety|divorc\w*|widow\w*|griev\w*|retired|broke|vegan|vegetarian|anti|less|free|stop|stopped|quit|used|wants?|needs?|is|isn|don|doesn|can|cannot|won|just|my|he|she|they|we|i)\b/i;
function isInterestList(note: string): boolean {
  if (NOT_A_LIST.test(note)) return false;
  const parts = note.split(/[,;\n]/).map((s) => s.trim().replace(/^and\s+/i, "")).filter(Boolean);
  return parts.length >= 2 && parts.every((s) => s.split(/\s+/).length <= 4);
}
// Without this, the most specific interest took every pick (evals/finder/RESULTS.md, V11).
// Only tested on searches for gifts, so searches that can show experiences don't get it.
const COVER_LIST_RULE = "If the additional context names two or more separate interests, gift 1 must serve one of them and gift 2 must serve a different one. When one is broad and another is narrow, a gift for the narrow one does not count for the broad one: choose something outside the narrow one.";

// The user message for one model call.
function buildUserMessage(input: SearchInput, mix: { count: number; maxExperiences: number; instruction: string }): string {
  const { relationship, ageRange, occasion, interests, freetext, budget, exclude } = input;
  const budgetLabel = BUDGET_LABELS[budget] ?? budget;
  return `Recommend ${mix.count} gift ideas, ranked best fit first, for:
- Recipient: ${relationship === "Other" ? "someone whose relationship to the shopper isn't given" : relationship}, age range ${ageRange}
- Occasion: ${occasion}
- Interests: ${interests.join(", ")}
- Budget: ${budgetLabel}. ${BUDGET_RULES[budget] ?? ""} If the best idea usually costs more or less than that, choose something else.${freetext ? `\n- Additional context: ${freetext}` : ""}

${mix.instruction}${exclude.length > 0 ? `\n\nDo NOT suggest any of the following gifts — they have already been shown to the user:\n${exclude.map((n) => `- ${n}`).join("\n")}\n\nExplore more creative, unexpected options instead.` : ""}${mix.maxExperiences === 0 && isInterestList(freetext ?? "") ? `\n\n${COVER_LIST_RULE}` : ""}`;
}

// Too little left to make a page: fewer than SHOWN_COUNT ideas or under MIN_SHOWN products.
const tooThin = (ideas: Candidate[]) =>
  ideas.length < SHOWN_COUNT || ideas.filter((g) => g.type === "product" && g.store !== "viator").length < MIN_SHOWN;
// --- eval:end ---

// A lookup that is still running at the deadline counts as an error; the card keeps its search link.
function withDeadline(lookup: Promise<ProductLookup>, deadline: number): Promise<ProductLookup> {
  const started = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<ProductLookup>((resolve) => {
    timer = setTimeout(
      () => resolve({ result: "error", error: "deadline", ms: Date.now() - started }),
      Math.max(deadline - started, 0) + 250
    );
  });
  return Promise.race([lookup, late]).finally(() => clearTimeout(timer));
}

// What may be kept about a lookup: the ASIN (Amazon allows storing it) and how it went. No titles or prices.
const amazonLog = (l: ProductLookup) => ({
  result: l.result,
  ms: l.ms,
  ...(l.item && { asin: l.item.asin, inBudget: l.inBudget }),
  ...(l.as && { swapped: true }),
  ...(l.cached !== undefined && { cached: l.cached }),
  ...(l.error && { error: l.error }),
});

// Where experiences can be looked up, or why they can't, in words for the shopper.
function experiencePlace(city: string, giftPreference: string): { destination: Destination } | { notice: string } | null {
  if (!experiencesEnabled()) return { notice: "Experiences aren't available right now, so here are gifts." };
  // A blank city was the shopper's choice (the box says optional), so say nothing,
  // unless they asked for experiences only and would otherwise see gifts unexplained.
  if (!city) {
    return giftPreference === "experiences"
      ? { notice: "You asked for experiences, but there was no city, so here are gifts. Add where they live on the interests step to see experiences." }
      : null;
  }
  const match = resolveCity(city);
  if (match.status === "ok") return { destination: match.destination };
  if (match.status === "ambiguous") {
    return { notice: `There's more than one ${city}. ${stateHint(match.options)}, to see experiences.` };
  }
  return { notice: `We don't have experiences for ${city} yet. Try the nearest larger city.` };
}

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip") ??
      "anonymous";

    if (ratelimit) {
      try {
        const { success, remaining } = await ratelimit.limit(ip);
        if (!success) {
          return Response.json(
            { error: "Too many requests. Please try again in an hour." },
            { status: 429, headers: { "X-RateLimit-Remaining": String(remaining) } }
          );
        }
      } catch (rateLimitError) {
        // Fail open: an unreachable rate limiter shouldn't take down the whole feature.
        console.error("[rate limit]", rateLimitError);
      }
    }

    const body = (await request.json()) as {
      relationship: string;
      ageRange: string;
      occasion: string;
      interests: string[];
      freetext: string;
      budget: string;
      giftPreference: "experiences" | "gifts" | "both";
      attempt: number;
      exclude: string[];
      runId?: string;
      isInternal?: boolean;
      questionMeta?: unknown;
      recipientCity?: unknown;
      excludeActivities?: unknown;
    };
    const { relationship, ageRange, occasion, interests, freetext, budget, giftPreference, attempt, exclude } = body;
    const runId = isValidRunId(body.runId) ? body.runId : null;
    const isInternal = body.isInternal === true;


    const wantsExperiences = giftPreference !== "gifts";
    const city = typeof body.recipientCity === "string" ? body.recipientCity.trim().slice(0, 60) : "";
    const place = wantsExperiences ? experiencePlace(city, giftPreference) : null;
    const destination = place && "destination" in place ? place.destination : null;
    const mix = destination ? MIXES[giftPreference === "experiences" ? "experiences" : "both"] : MIXES.gifts;
    const usedActivities = new Set(Array.isArray(body.excludeActivities) ? body.excludeActivities.filter(isActivityKey) : []);

    // Amazon lookups, by idea. They start as soon as an idea is written, while the
    // model is still writing the rest, so checking prices adds little or no wait.
    const amazonOn = amazonProductsEnabled();
    const amazonStarted = new Map<string, Promise<ProductLookup>>();
    const startAmazon = (gift: Candidate, deadline: number): Promise<ProductLookup> => {
      const key = `${gift.name}|${gift.searchQuery}`;
      const running = amazonStarted.get(key) ?? findAmazonProduct(gift, budget, deadline);
      amazonStarted.set(key, running);
      return running;
    };
    const lookUpEarly = (text: string) => {
      const gift = cleanGift(JSON.parse(text) as Candidate);
      if (gift.store === "amazon" && gift.type === "product" && !isUnfinished(gift) && fitsBudget(budget, gift.price)) {
        void startAmazon(gift, Date.now() + AMAZON_EARLY_LOOKUP_MS);
      }
    };

    // One model call, split into ideas that can be shown and ones it never finished.
    const askForIdeas = async (early: boolean) => {
      const stream = client.messages.stream({
        model: "claude-sonnet-5",
        // Sized for the largest pool in MIXES with headroom for verbose rationales.
        // Kept tight because output tokens are the main driver of this endpoint's latency.
        max_tokens: 4000,
        // Sonnet 5 runs adaptive thinking by default; disable it here. Gift ideation
        // doesn't need a reasoning pass, and the response is schema-constrained JSON
        // (output_config.format), so there's nowhere for stray reasoning to leak.
        // This is the latency win — no thinking tokens on the critical path.
        thinking: { type: "disabled" },
        system: [
          {
            type: "text",
            text: SYSTEM_PROMPT,
            // Cache the stable system prompt — saves input tokens on repeated calls
            cache_control: { type: "ephemeral" },
          },
        ],
        output_config: {
          // "medium" trims thinking/token spend vs the default "high"; gift ideation
          // doesn't need deep reasoning and this shaves a few seconds off each call.
          effort: "medium",
          format: {
            type: "json_schema",
            schema: GIFT_SCHEMA,
          },
        },
        messages: [
          {
            role: "user",
            content: buildUserMessage({ relationship, ageRange, occasion, interests, freetext, budget, exclude }, mix),
          },
        ],
      });
      if (early) {
        let handled = 0;
        stream.on("text", (delta, soFar) => {
          if (!delta.includes("}")) return;
          try {
            const done = finishedGifts(soFar);
            for (; handled < done.length; handled++) lookUpEarly(done[handled]);
          } catch {
            // Only a head start: the lookup runs after the answer is complete instead.
          }
        });
      }
      const response = await stream.finalMessage();

      const textBlock = response.content.find((b) => b.type === "text");
      if (!textBlock || textBlock.type !== "text") throw new Error("No response from AI");
      const data = JSON.parse(textBlock.text) as { gifts: Candidate[] };
      // Trim commentary out of price strings and hedges out of names (lib/gift-format.ts).
      const cleaned = data.gifts.map(cleanGift);
      const usable = cleaned.filter((g) => !isUnfinished(g));
      return { usable, unfinished: cleaned.length - usable.length };
    };

    // Ask once more only when too little is left to make a page.
    // When experiences come first, the products are only backups, so they wait.
    let answer = await askForIdeas(amazonOn && mix.maxExperiences < SHOWN_COUNT);
    let unfinished = answer.unfinished;
    const retried = tooThin(answer.usable);
    if (retried) {
      try {
        const again = await askForIdeas(false);
        unfinished += again.unfinished;
        if (!tooThin(again.usable) || again.usable.length > answer.usable.length) answer = again;
      } catch (retryError) {
        console.error("[/api/recommend retry]", retryError);
      }
    }
    const pool = answer.usable;
    if (pool.length === 0) throw new Error("No usable gift ideas from AI");

    // An experience is only a candidate for the page once a real listing passes.
    const isExperience = (g: Candidate) => g.type === "experience" || g.store === "viator";
    // Etsy lookups run alongside the experience checks, for the products likely to be shown.
    const lookups = new Map<number, Promise<ListingLookup>>();
    if (runId && etsyListingsEnabled()) {
      const likely = pickProducts(
        leatherLast(pool.map((_, i) => i).filter((i) => !isExperience(pool[i])), pool, freetext ?? ""),
        (i) => pool[i].price,
        budget,
        SHOWN_COUNT,
        MIN_SHOWN
      );
      for (const i of likely) if (pool[i].store === "etsy") lookups.set(i, findEtsyListing(pool[i], budget));
    }
    // Any Amazon product likely to be shown that has no lookup running yet gets one now.
    const amazonDeadline = Date.now() + AMAZON_LOOKUP_MS;
    const amazonLookups = new Map<number, Promise<ProductLookup>>();
    const lookUpAmazon = (i: number) => {
      if (!amazonLookups.has(i)) amazonLookups.set(i, withDeadline(startAmazon(pool[i], amazonDeadline), amazonDeadline));
    };
    // The product shown in place of an Amazon pick that turns out to cost more than
    // the budget: the next idea that would have made the page. One per search, and
    // looked up now, alongside the others, so a swap rarely adds any wait.
    const backupFor = (shown: number[]) =>
      pickProducts(
        leatherLast(pool.map((_, i) => i).filter((i) => !isExperience(pool[i])), pool, freetext ?? ""),
        (i) => pool[i].price,
        budget,
        shown.length + 1,
        0
      ).find((i) => !shown.includes(i));
    if (amazonOn) {
      const likely = pickProducts(
        leatherLast(pool.map((_, i) => i).filter((i) => !isExperience(pool[i])), pool, freetext ?? ""),
        (i) => pool[i].price,
        budget,
        SHOWN_COUNT,
        MIN_SHOWN
      );
      const backup = backupFor(likely);
      for (const i of [...likely, ...(backup === undefined ? [] : [backup])]) if (pool[i].store === "amazon") lookUpAmazon(i);
    }
    const checks = new Map<number, VerifyResult>();
    if (destination) {
      const seen = new Set(usedActivities);
      await Promise.all(
        pool.map(async (gift, i) => {
          if (!isExperience(gift) || !isActivityKey(gift.activity) || seen.has(gift.activity)) return;
          seen.add(gift.activity);
          checks.set(i, await verifyExperience({ activity: gift.activity, destination, budget, ageRange }));
        })
      );
    }

    // Verified experiences first claim their share of the slots, gifts fill the rest.
    const ranks = pool.map((_, i) => i);
    // One listing can pass for two activities; it only gets one card.
    const listed = new Set<string>();
    const verified = ranks
      .filter((i) => {
        const check = checks.get(i);
        if (check?.status !== "verified" || listed.has(check.listing.url)) return false;
        listed.add(check.listing.url);
        return true;
      })
      .slice(0, mix.maxExperiences);
    const products = pickProducts(
      leatherLast(ranks.filter((i) => !isExperience(pool[i])), pool, freetext ?? ""),
      (i) => pool[i].price,
      budget,
      SHOWN_COUNT - verified.length,
      Math.max(0, MIN_SHOWN - verified.length)
    );
    let picked = [...verified, ...products].sort((a, b) => a - b);

    // Every shown Amazon product waits for its lookup, up to the shared deadline.
    const amazonResults = new Map<number, ProductLookup>();
    if (amazonOn) {
      for (const i of picked) if (pool[i].store === "amazon" && !checks.has(i)) lookUpAmazon(i);
      await Promise.all(
        picked.filter((i) => amazonLookups.has(i)).map(async (i) => amazonResults.set(i, await amazonLookups.get(i)!))
      );
      // The real product costs more than the budget: show the backup instead, if it
      // isn't also over. Only one swap per search.
      const over = picked.find((i) => amazonResults.get(i)?.result === "over");
      const backup = over === undefined ? undefined : backupFor(products);
      if (over !== undefined && backup !== undefined) {
        if (pool[backup].store === "amazon") {
          lookUpAmazon(backup);
          amazonResults.set(backup, await amazonLookups.get(backup)!);
        }
        // Swap only for something better: a matched product, or an idea from another store.
        const backupResult = amazonResults.get(backup)?.result;
        if (pool[backup].store !== "amazon" || backupResult === "found") {
          picked = picked.map((i) => (i === over ? backup : i)).sort((a, b) => a - b);
        }
      }
      // Two ideas can land on one product. The later card keeps its search link.
      const onPage = new Set<string>();
      for (const i of picked) {
        const found = amazonResults.get(i);
        if (!found?.item) continue;
        if (onPage.has(found.item.asin)) amazonResults.set(i, { ...found, result: "none", item: undefined });
        onPage.add(found.item.asin);
      }
    }

    const gifts = picked.map((i) => {
      const gift = pool[i];
      const check = checks.get(i);
      if (check?.status === "verified" && destination) {
        const { title, price, url, imageUrl, rating, reviews } = check.listing;
        return {
          ...gift,
          name: title,
          price,
          type: "experience" as const,
          store: "viator" as const,
          affiliateUrl: url,
          imageUrl: imageUrl ?? undefined,
          searchCity: destination.label,
          rating,
          reviews,
        };
      }
      // Over budget as named, so the card is for an affordable one of the same kind.
      const swap = amazonResults.get(i)?.as;
      if (swap) {
        return { ...gift, name: swap, searchQuery: gift.kind, price: aboutPrice(gift.price), affiliateUrl: "#", imageUrl: approvedPhoto(gift.photoType, swap) };
      }
      return { ...gift, price: aboutPrice(gift.price), affiliateUrl: "#", imageUrl: approvedPhoto(gift.photoType, gift.name) };
    });
    // The real product goes on the live page only. It is kept out of everything
    // saved (session log, emails, share links): Amazon's price data may only be
    // kept an hour and its images not at all. Only the ASIN is logged.
    const shownGifts = gifts.map((gift, n) => {
      const found = amazonResults.get(picked[n]);
      return found?.item ? { ...gift, listing: toListing(found.item) } : gift;
    });

    let notice: string | undefined;
    if (place && "notice" in place) {
      notice = place.notice;
    } else if (destination) {
      const count = verified.length;
      if (count === 0) {
        notice = `We couldn't find an experience near ${destination.label} that we'd recommend for them, so here are gifts instead.`;
      } else if (giftPreference === "experiences" && count < SHOWN_COUNT) {
        notice = `We found ${count} ${count === 1 ? "experience" : "experiences"} near ${destination.label} worth booking. The rest are gifts.`;
      }
    }

    // Every idea is logged, including why an experience was left out: that list is
    // where the gaps in what we can offer show up.
    const candidates = pool.map((gift, i) => ({
      ...gift,
      shown: picked.includes(i),
      position: i,
      ...(destination && isExperience(gift) && { check: { city: destination.label, result: checks.get(i)?.status ?? "skipped" } }),
      ...(amazonResults.has(i) && { amazon: amazonLog(amazonResults.get(i)!) }),
    }));

    // Log session to database. This was previously awaited before responding,
    // putting a Postgres write of the full (now 8-candidate) JSON payload on
    // the user's critical path for no benefit — the user's response never
    // depended on it. after() runs it once the response has already gone out
    // (Vercel keeps the function alive via waitUntil under the hood); errors
    // here still don't affect the user response, they just can't anymore either.
    after(async () => {
      try {
        const sql = getDb();
        await sql`
          INSERT INTO sessions (
            relationship, age_range, occasion, interests, freetext, budget, gifts, attempt,
            run_id, candidates, is_internal, question_meta
          )
          VALUES (
            ${relationship}, ${ageRange}, ${occasion}, ${JSON.stringify(interests)},
            ${freetext ?? ""}, ${budget}, ${JSON.stringify(gifts)}, ${attempt},
            ${runId}, ${JSON.stringify(candidates)}, ${isInternal},
            ${body.questionMeta ? JSON.stringify(body.questionMeta) : null}
          )
        `;
        if (runId) {
          await logRunEvent(sql, runId, "recommend_generated", {
            attempt,
            poolSize: pool.length,
            ...((unfinished > 0 || retried) && { unfinished, retried }),
            isInternal,
            ...(destination && {
              city: destination.label,
              experiences: [...checks].map(([i, c]) => ({ activity: pool[i].activity, result: c.status })),
            }),
            ...(amazonResults.size > 0 && { amazon: [...amazonResults.values()].map(amazonLog) }),
          });
        }
      } catch (dbError) {
        console.error("[session logging]", dbError);
      }
    });

    // Etsy listings are never waited for: the page collects them once they're in.
    const awaited = picked.filter((i) => lookups.has(i));
    let listingsComing = false;
    if (runId && awaited.length > 0) {
      try {
        await expectListings(runId, attempt);
        listingsComing = true;
      } catch (holdError) {
        console.error("[etsy listings]", holdError);
      }
    }
    if (runId && listingsComing) {
      after(async () => {
        try {
          const answers = await Promise.all(awaited.map(async (i) => ({ name: pool[i].name, ...(await lookups.get(i)!) })));
          const listings: RunListings = {};
          for (const { name, listing } of answers) {
            if (listing) listings[name] = { ...listing, priceLabel: aboutPrice(`$${Math.round(listing.price)}`) };
          }
          await leaveListings(runId, attempt, listings);
          await logRunEvent(getDb(), runId, "etsy_listings_checked", {
            attempt,
            isInternal,
            lookups: answers.map(({ result, ms }) => ({ result, ms })),
          });
        } catch (listingError) {
          console.error("[etsy listings]", listingError);
        }
      });
    }

    return Response.json({ gifts: shownGifts, notice, ...(listingsComing && { etsyListings: "pending" }) });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error("[/api/recommend]", msg);
    return Response.json({ error: msg }, { status: 500 });
  }
}
