import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getDb } from "@/lib/db";
import { isActivityKey } from "@/lib/experiences/activities";
import { resolveCity, stateHint } from "@/lib/experiences/destinations";
import { verifyExperience } from "@/lib/experiences/verify";
import { isValidRunId } from "@/lib/run-events";

// Looks up the same experience in a different city, for a card already on screen.

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN ? Redis.fromEnv() : null;
const ratelimit = redis
  ? new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(20, "1 h"), prefix: "giftwhisperer:experience-ratelimit" })
  : null;

const reply = (message: string, status = 200) => Response.json({ found: false, message }, { status });

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip") ??
      "anonymous";
    if (ratelimit) {
      try {
        if (!(await ratelimit.limit(ip)).success) return reply("Too many lookups. Please try again in an hour.", 429);
      } catch (rateLimitError) {
        // Fail open: an unreachable rate limiter shouldn't take down the whole feature.
        console.error("[rate limit]", rateLimitError);
      }
    }

    const body = (await request.json().catch(() => null)) as
      | { runId?: unknown; activity?: unknown; city?: unknown }
      | null;
    const runId = body?.runId;
    const activity = body?.activity;
    const city = typeof body?.city === "string" ? body.city.trim().slice(0, 60) : "";
    if (!isValidRunId(runId) || !isActivityKey(activity) || !city) {
      return reply("Run the gift finder again to check another city.", 400);
    }

    const match = resolveCity(city);
    if (match.status === "ambiguous") return reply(`There's more than one ${city}. ${stateHint(match.options)}.`);
    if (match.status === "unknown") return reply(`We don't have experiences for ${city} yet. Try the nearest larger city.`);

    // Budget and age come from the saved run, and only an experience the run
    // actually showed can be looked up again.
    const sql = getDb();
    const [run] = await sql`
      SELECT id, gifts, budget, age_range FROM sessions WHERE run_id = ${runId} ORDER BY id DESC LIMIT 1
    `;
    const saved: unknown = typeof run?.gifts === "string" ? JSON.parse(run.gifts) : run?.gifts;
    if (!Array.isArray(saved) || !saved.some((g) => g?.activity === activity)) {
      return reply("Run the gift finder again to check another city.", 404);
    }

    const result = await verifyExperience({
      activity,
      destination: match.destination,
      budget: String(run.budget),
      ageRange: String(run.age_range),
    });
    if (result.status !== "verified") {
      return reply(
        result.status === "none"
          ? `Nothing near ${match.destination.label} that we'd recommend for this one.`
          : "We couldn't check that city just now. Please try again."
      );
    }

    const { title, price, url, imageUrl, rating, reviews } = result.listing;
    if (saved.some((g) => g?.activity !== activity && g?.affiliateUrl === url)) {
      return reply(`The best match near ${match.destination.label} is already one of your picks.`);
    }
    const gift = {
      name: title,
      price,
      affiliateUrl: url,
      ...(imageUrl && { imageUrl }),
      searchCity: match.destination.label,
      rating,
      reviews,
    };
    // Keep the saved run in step with the screen, so the emailed picks match.
    const updated = saved.map((g) => (g?.activity === activity ? { ...g, ...gift } : g));
    await sql`UPDATE sessions SET gifts = ${JSON.stringify(updated)} WHERE id = ${run.id}`;

    return Response.json({ found: true, gift });
  } catch (error) {
    console.error("[/api/experience-check]", error instanceof Error ? error.message : error);
    return reply("We couldn't check that city just now. Please try again.", 500);
  }
}
