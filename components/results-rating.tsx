"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { usePostHog } from "posthog-js/react";
import { Button } from "@/components/ui/button";
import { NO_CAPTURE } from "@/lib/analytics-privacy";
import { cn } from "@/lib/utils";
import { COMMENT_MAX_LENGTH, runEvent, sendResultsComment } from "@/lib/wizard-telemetry";

// One-tap rating under a set of picks, then an optional comment. The star count
// on its own can later back a public rating, but only once there are enough
// real ones. What's typed goes to our own database, never to analytics.
export function ResultsRating({ runId, attempt }: { runId: string; attempt: number }) {
  const posthog = usePostHog();
  const [hover, setHover] = useState(0);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "failed">("idle");

  function choose(value: number) {
    setRating(value);
    posthog?.capture("results_rated", { rating: value, attempt });
    runEvent(runId, "results_rated", { rating: value, attempt });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!comment.trim() || status === "sending") return;
    setStatus("sending");
    const ok = await sendResultsComment(runId, { comment, rating, attempt });
    setStatus(ok ? "sent" : "failed");
    if (ok) posthog?.capture("results_comment_sent", { rating, attempt });
  }

  if (rating > 0) {
    return (
      <div className="mt-6 rounded-2xl border border-amber-200 bg-white px-5 py-4 text-center">
        <div role="status">
          <p className="font-heading text-base text-stone-900">Thanks, that helps.</p>
          <p className="mt-1 text-sm text-stone-500">You rated these {rating} out of 5.</p>
          {status === "sent" && <p className="mt-2 text-sm text-green-700">Your comment was sent.</p>}
        </div>
        {status !== "sent" && (
          <form onSubmit={submit} className={cn("mx-auto mt-4 max-w-md text-left", NO_CAPTURE)}>
            <label htmlFor="results-comment" className="text-sm text-stone-700">
              What did you like/dislike? <span className="text-stone-400">(optional)</span>
            </label>
            <textarea
              id="results-comment"
              rows={3}
              maxLength={COMMENT_MAX_LENGTH}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="For example, the ideas felt too generic"
              className="mt-1.5 w-full resize-none rounded-xl border border-stone-200 bg-white px-3 py-2 text-base text-stone-900 placeholder:text-stone-400 focus:border-amber-400 focus:outline-none sm:text-sm"
            />
            <div className="mt-2 flex items-center justify-between gap-3">
              <p role="alert" className="text-sm text-red-700">
                {status === "failed" ? "That didn't send. Please try again." : ""}
              </p>
              <Button type="submit" variant="outline" size="sm" disabled={!comment.trim() || status === "sending"}>
                {status === "sending" ? "Sending..." : "Send"}
              </Button>
            </div>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="mt-6 rounded-2xl border border-amber-200 bg-white px-5 py-4 text-center">
      <p className="font-heading text-base text-stone-900">How well did these picks fit?</p>
      <div className="mt-3 flex justify-center gap-1.5" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`${n} out of 5`}
            onMouseEnter={() => setHover(n)}
            onFocus={() => setHover(n)}
            onBlur={() => setHover(0)}
            onClick={() => choose(n)}
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-stone-200 bg-white transition-colors hover:border-amber-300"
          >
            <Star className={cn("h-6 w-6 transition-colors", n <= hover ? "fill-amber-400 text-amber-400" : "text-stone-300")} />
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-stone-500">One tap. No account needed.</p>
    </div>
  );
}
