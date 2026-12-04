import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { getDb } from "@/lib/db";
import { logRunEvent, RUN_EVENT_NAMES, isValidRunId } from "@/lib/run-events";
import { COMMENT_MAX_LENGTH } from "@/lib/wizard-telemetry";

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN ? Redis.fromEnv() : null;

const commentLimit = redis
  ? new Ratelimit({ redis, limiter: Ratelimit.slidingWindow(5, "1 h"), prefix: "giftwhisperer:comment-ratelimit" })
  : null;

// Typed comments are the one event someone waits on, so unlike the rest it
// answers with a failure status when nothing was saved.
async function saveComment(request: Request, runId: string, meta: Record<string, unknown>) {
  const comment = typeof meta.comment === "string" ? meta.comment.trim().slice(0, COMMENT_MAX_LENGTH) : "";
  const rating = Number(meta.rating);
  if (!comment || !Number.isInteger(rating) || rating < 1 || rating > 5) {
    return new Response(null, { status: 400 });
  }
  if (commentLimit) {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
    // A rate limiter outage shouldn't lose the comment.
    const { success } = await commentLimit.limit(ip).catch(() => ({ success: true }));
    if (!success) return new Response(null, { status: 429 });
  }
  const attempt = Number(meta.attempt) || 1;
  const saved = await logRunEvent(getDb(), runId, "results_comment", { comment, rating, attempt });
  return saved ? Response.json({ ok: true }) : new Response(null, { status: 503 });
}

// Public analytics beacon: the wizard posts post-result events here (buy click,
// save, regenerate, ...) alongside its PostHog calls, so the durable run_events
// log in Postgres has them for labelling. No auth by design; writes are
// validated against the event allow-list and a run_id must be a UUID. Worst
// case is junk rows, which downstream filters ignore.
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      runId?: string;
      event?: string;
      meta?: Record<string, unknown>;
    };
    if (!isValidRunId(body.runId) || !body.event || !RUN_EVENT_NAMES.has(body.event)) {
      return new Response(null, { status: 204 });
    }
    if (body.event === "results_comment") {
      return await saveComment(request, body.runId, body.meta ?? {});
    }
    await logRunEvent(getDb(), body.runId, body.event, body.meta ?? {});
    return Response.json({ ok: true });
  } catch {
    // Never surface a telemetry failure.
    return new Response(null, { status: 204 });
  }
}
