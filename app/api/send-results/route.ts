import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getDb } from "@/lib/db";
import { getResend } from "@/lib/resend";
import { approvedPhoto } from "@/lib/gift-photos";
import { SITE_URL } from "@/lib/site";
import { renderEmail, toEmailGifts } from "@/lib/results-email";
import { isValidRunId } from "@/lib/run-events";
import {
  createPendingReminder,
  formatDay,
  parseReminderRequest,
  reminderUrl,
  upcomingDates,
} from "@/lib/date-reminders";

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN ? Redis.fromEnv() : null;

// One limit per sender and one per inbox, so nobody can flood an address.
const ipLimit = redis
  ? new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(10, "1 h"), prefix: "giftwhisperer:email-ratelimit" })
  : null;
const inboxLimit = redis
  ? new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(3, "1 d"), prefix: "giftwhisperer:email-inbox-ratelimit" })
  : null;

async function allowed(limit: Ratelimit | null, key: string): Promise<boolean> {
  if (!limit) return true;
  try {
    return (await limit.limit(key)).success;
  } catch (rateLimitError) {
    // Fail open: an unreachable rate limiter shouldn't take down the whole feature.
    console.error("[rate limit]", rateLimitError);
    return true;
  }
}

function fail(status: number, error: string) {
  return Response.json({ error }, { status });
}

export async function POST(request: Request) {
  try {
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      request.headers.get("x-real-ip") ??
      "anonymous";

    if (!(await allowed(ipLimit, ip))) return fail(429, "Too many requests. Please try again in an hour.");

    // The caller names a finder run; the picks themselves come from our database.
    const body = (await request.json().catch(() => null)) as
      | { email?: unknown; runId?: unknown; reminder?: unknown }
      | null;
    const email = typeof body?.email === "string" ? body.email.trim() : "";

    if (email.length > 254 || !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) {
      return fail(400, "Please enter a valid email address.");
    }
    const runId = body?.runId;
    if (!isValidRunId(runId)) return fail(400, "Run the gift finder again, then send your picks.");
    // Present only when the shopper asked for date reminders along with the picks.
    const wantsReminder = body?.reminder !== undefined;
    const reminder = wantsReminder ? parseReminderRequest(body?.reminder) : null;
    if (wantsReminder && !reminder) return fail(400, "Please check the date you entered.");

    const sql = getDb();
    const [run] = await sql`
      SELECT gifts, relationship, age_range, interests FROM sessions
      WHERE run_id = ${runId} ORDER BY id DESC LIMIT 1
    `;
    const saved = typeof run?.gifts === "string" ? JSON.parse(run.gifts) : run?.gifts;
    const gifts = toEmailGifts(saved);
    if (gifts.length === 0) return fail(404, "Run the gift finder again, then send your picks.");

    if (!(await allowed(inboxLimit, email.toLowerCase()))) {
      return fail(429, "That address has had a few emails today. Please try again tomorrow.");
    }

    // Listing photos for experiences, approved photos for products, otherwise none.
    const giftsWithImages = gifts.map((gift) => {
      const approved = gift.type === "product" ? approvedPhoto(gift.photoType, gift.name) : undefined;
      return { ...gift, imageUrl: gift.listingImageUrl ?? (approved && `${SITE_URL}${approved}`) };
    });

    try {
      await sql`INSERT INTO subscribers (email, gifts) VALUES (${email}, ${JSON.stringify(giftsWithImages)})`;
    } catch (dbError) {
      console.error("[subscriber logging]", dbError);
    }

    // Nothing is switched on yet: the row waits for the link in this email.
    // The reply to the page is the same either way, so it never says who has reminders.
    const pending = reminder ? await createPendingReminder(sql, email, run, reminder) : null;
    const invite = pending
      ? {
          // The link points at the server that holds the request, so it works on previews too.
          confirmUrl: reminderUrl(pending.token, "confirm", new URL(request.url).origin),
          dates: upcomingDates(pending).map((d) => `${d.label}, ${formatDay(d.date)}`),
        }
      : undefined;

    const { error } = await getResend().emails.send({
      from: "The Gift Whisperer <hello@thegiftwhisperer.gifts>",
      to: email,
      subject: invite ? "Your gift picks, plus your reminder to turn on" : "Your gift picks from The Gift Whisperer 🎁",
      html: renderEmail(giftsWithImages, invite),
    });

    if (error) {
      console.error("[send-results]", error);
      return fail(500, "Failed to send email.");
    }

    return Response.json({ ok: true });
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const cause = error instanceof Error && error.cause ? String(error.cause) : undefined;
    console.error("[/api/send-results]", msg, cause ? `cause: ${cause}` : "");
    return fail(500, "Failed to send email.");
  }
}
