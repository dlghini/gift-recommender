import Anthropic from "@anthropic-ai/sdk";
import { after } from "next/server";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getDb } from "@/lib/db";
import { fetchPixabayImage } from "@/lib/pixabay";
import { cleanGift } from "@/lib/gift-format";
import { buildViatorSearchLink } from "@/lib/affiliate";
import { logRunEvent, isValidRunId } from "@/lib/run-events";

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

// The LLM produces a ranked candidate pool; we show the top SHOWN_COUNT and keep
// the rest (unenriched) so a future re-ranker has something to re-rank. Logging
// the full pool now is the one thing we can't backfill later. Pool size is a
// latency lever — every extra candidate is more output tokens on the critical path.
// 4 (not e.g. 5 or 6) also divides evenly by the "both" gift-preference instruction's
// quarter-experience target below, instead of forcing an inconsistent rounding.
// Was 8; the extra candidates beyond SHOWN_COUNT aren't consumed by anything yet
// (no re-ranker built, and the client never even receives them today — see
// MEMORY.md Phase 41), so this trades pool depth for speed until that changes.
const CANDIDATE_POOL_SIZE = 4;
const SHOWN_COUNT = 3;

const SYSTEM_PROMPT = `You are a thoughtful gift recommendation expert. Given details about a gift recipient, recommend a ranked list of exactly ${CANDIDATE_POOL_SIZE} gifts (best fit first) that are genuinely well-suited to them. Return all ${CANDIDATE_POOL_SIZE}. Vary the list across price points, categories, and a mix of safe and slightly unexpected picks.

Only suggest real products or experiences that actually exist and are widely available for purchase/booking. Stick to well-known brands and real, bookable experience types — do not invent product names or combine brand names with model numbers you are not sure about.

For each gift provide:
- name: a specific, real product name (e.g. "Kindle Paperwhite" not "e-reader"). For experiences, use a common, widely-offered activity type ("Sunset Sailing Cruise", "Pasta Making Class", "Wine Tasting Tour"), NOT an invented or niche package name ("Private Music and Cocktail Pairing Experience"). If a person in an average city could not easily book it, it is too specific.
- price: a realistic price matching the stated budget, formatted as "$X" or "$X–$Y". For experiences, give a realistic typical price for that kind of activity.
- rationale: for the FIRST 3 gifts, a warm, personalized rationale of 2 to 3 sentences explaining why it suits this specific person. For gifts ranked 4th and lower, a single short sentence is enough. Use plain punctuation: no em dashes, use commas or periods instead
- tags: 2–4 short interest or theme tags
- imageQuery: 2 to 4 plain words describing what a stock photo of this gift would show, with NO brand names, model numbers, or the word "Mini" and similar. Describe the object or scene: "handheld massage gun", "leather belt bag", "sailboat at sunset", "cast iron skillet", "vinyl record player". This is only used to pull a photo, never shown to the user.
- affiliateUrl: set to "#"
- type: either "product" or "experience". Use "experience" for real, in-person bookable tours, classes, activities, workshops, or tastings. Use "product" for physical items.
- store: "etsy" for handmade, personalized, custom, artisan, vintage, or unique physical items. "amazon" for mainstream branded products, electronics, books, fitness equipment, and anything mass-produced. "viator" for any "experience"-type gift. Viator's catalog is in-person only — do not suggest purely virtual/online-only experiences (e.g. a "virtual cooking class" or "online workshop"). The gift links to a Viator search for the activity type, which shows the recipient options near them, so the pick must be a broad category that exists in most places (cooking class, wine tasting, food tour, walking tour, sailing cruise, pottery class, cocktail making class, kayak tour), never a one-off themed package.
- searchQuery: the exact text a shopper would type into the store's own search box so the results page fills with the right item. Write it the way someone searches, not the way a catalog titles a listing. Rules:
    * 2 to 6 words. Lead with the concrete object, then the 1-2 attributes that matter most (material, style, format, "personalized", "for <interest>").
    * If "name" is a specific real product you are confident exists (e.g. "Yeti Rambler", "Lodge Cast Iron Skillet", "Kindle Paperwhite"), the searchQuery should surface THAT product: use the distinctive part of its name. Never pair a brand with a model number you are guessing at.
    * If "name" is more of a product type, or the item is niche, or you are not fully sure it exists under that exact name, use a broad category query instead ("linen throw blanket", not "stonewashed Belgian flax lumbar throw"; "over-ear gaming headset", not an invented model).
    * Drop filler words: "great", "unique", "perfect", "best", "gift for", "high quality".
    * By store — amazon: category + key attributes ("cast iron tea kettle", "weighted blanket 15 lb", "beginner watercolor set"). etsy: material or technique + object + personalization/style ("personalized cutting board", "hand poured soy candle set", "custom star map print"). viator: the activity type only, never a city or country ("sunset sailing cruise", "pasta making class", "wine tasting tour").

Make the gifts feel personal and considered. Since the recipient's location is unknown, favor experience types that are common and widely available in most cities (e.g. a sunset sailing cruise, a cooking class, a wine tasting) rather than something hyper-specific to one place — Viator surfaces options near the person once they click through.`;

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
          imageQuery: { type: "string" },
          affiliateUrl: { type: "string" },
          type: { type: "string", enum: ["product", "experience"] },
          store: { type: "string", enum: ["amazon", "etsy", "viator"] },
          searchQuery: { type: "string" },
        },
        required: ["name", "price", "rationale", "tags", "imageQuery", "affiliateUrl", "type", "store", "searchQuery"],
        additionalProperties: false,
      },
    },
  },
  required: ["gifts"],
  additionalProperties: false,
};

const GIFT_PREFERENCE_INSTRUCTIONS: Record<string, string> = {
  experiences: "The user said they're shopping for someone who prefers experiences over physical gifts. Every recommendation must be type \"experience\".",
  gifts: "The user said they're shopping for someone who prefers physical gifts over experiences. Every recommendation must be type \"product\".",
  both: "The user said this person likes both experiences and physical gifts. Roughly a quarter of the recommendations should be type \"experience\", the rest type \"product\".",
};

const BUDGET_LABELS: Record<string, string> = {
  "under-25": "under $25",
  "25-50": "$25–$50",
  "50-100": "$50–$100",
  "100-250": "$100–$250",
  "250+": "$250 or more",
};

// Viator's site search has no "near me" mode, but a text query of "<activity> <city>"
// does return that city's experiences (and the closest local match when the exact
// activity isn't offered there). Vercel gives us the visitor's city via a header; if
// it's missing (local dev, unresolved), fall back to the bare activity search.
export function buildViatorSearchUrl(activity: string, city?: string): string {
  const text = city ? `${activity} ${city}` : activity;
  return buildViatorSearchLink(text);
}

function viewerCity(request: Request): string {
  try {
    return decodeURIComponent(request.headers.get("x-vercel-ip-city") ?? "").trim();
  } catch {
    return "";
  }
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
    };
    const { relationship, ageRange, occasion, interests, freetext, budget, giftPreference, attempt, exclude } = body;
    const runId = isValidRunId(body.runId) ? body.runId : null;
    const isInternal = body.isInternal === true;

    const budgetLabel = BUDGET_LABELS[budget] ?? budget;
    const interestList = interests.join(", ");

    const response = await client.messages.create({
      model: "claude-sonnet-5",
      // Sized for CANDIDATE_POOL_SIZE gifts with headroom for verbose rationales.
      // Kept tight because output tokens are the main driver of this endpoint's latency.
      max_tokens: 2600,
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
          content: `Recommend ${CANDIDATE_POOL_SIZE} gift ideas, ranked best fit first, for:
- Recipient: ${relationship}, age range ${ageRange}
- Occasion: ${occasion}
- Interests: ${interestList}
- Budget: ${budgetLabel}${freetext ? `\n- Additional context: ${freetext}` : ""}

${GIFT_PREFERENCE_INSTRUCTIONS[giftPreference] ?? GIFT_PREFERENCE_INSTRUCTIONS.both}${exclude.length > 0 ? `\n\nDo NOT suggest any of the following gifts — they have already been shown to the user:\n${exclude.map((n) => `- ${n}`).join("\n")}\n\nExplore more creative, unexpected options instead.` : ""}`,
        },
      ],
    });

    const textBlock = response.content.find((b) => b.type === "text");
    if (!textBlock || textBlock.type !== "text") {
      return Response.json({ error: "No response from AI" }, { status: 500 });
    }

    const data = JSON.parse(textBlock.text) as {
      gifts: {
        name: string;
        price: string;
        rationale: string;
        tags: string[];
        imageQuery: string;
        affiliateUrl: string;
        type: "product" | "experience";
        store: "amazon" | "etsy" | "viator";
        searchQuery: string;
      }[];
    };

    // Enrich only the SHOWN_COUNT we'll display, with a stock photo. The rest of
    // the pool is kept raw for a future re-ranker.
    // Viator experiences are NOT looked up against a specific product (a global
    // freetext match was landing people on a random city's listing). Instead the
    // link is a Viator search for "<activity> <viewer's city>", which returns that
    // city's experiences, or the closest local match when the exact activity isn't
    // offered there.
    const city = viewerCity(request);
    // Trim commentary out of price strings and hedges out of names (lib/gift-format.ts).
    const cleaned = data.gifts.map(cleanGift);
    const shownRaw = cleaned.slice(0, SHOWN_COUNT);
    const restRaw = cleaned.slice(SHOWN_COUNT);

    const gifts = await Promise.all(
      shownRaw.map(async (gift) => {
        const imageUrl = await fetchPixabayImage(gift.imageQuery || gift.searchQuery || gift.name, gift.tags);
        if (gift.store === "viator") {
          const affiliateUrl = buildViatorSearchUrl(gift.searchQuery || gift.name, city);
          // searchCity prefills "Where do they live?" so the shopper can correct it.
          return { ...gift, imageUrl, affiliateUrl, searchCity: city };
        }
        return { ...gift, imageUrl };
      })
    );

    const candidates = [
      ...gifts.map((g, i) => ({ ...g, shown: true, position: i })),
      ...restRaw.map((g, i) => ({ ...g, shown: false, position: SHOWN_COUNT + i })),
    ];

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
            poolSize: data.gifts.length,
            isInternal,
          });
        }
      } catch (dbError) {
        console.error("[session logging]", dbError);
      }
    });

    return Response.json(gifts);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error("[/api/recommend]", msg);
    return Response.json({ error: msg }, { status: 500 });
  }
}
