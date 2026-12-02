"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { usePostHog } from "posthog-js/react";
import { cn } from "@/lib/utils";
import { runEvent } from "@/lib/wizard-telemetry";

// One-tap rating under a set of picks. It stores the number of stars and the
// run id, nothing typed and nothing about the person. The star count on its own
// can later back a public rating, but only once there are enough real ones.
export function ResultsRating({ runId, attempt }: { runId: string; attempt: number }) {
  const posthog = usePostHog();
  const [hover, setHover] = useState(0);
  const [rating, setRating] = useState(0);

  function choose(value: number) {
    setRating(value);
    posthog?.capture("results_rated", { rating: value, attempt });
    runEvent(runId, "results_rated", { rating: value, attempt });
  }

  if (rating > 0) {
    return (
      <div role="status" className="mt-6 rounded-2xl border border-amber-200 bg-white px-5 py-4 text-center">
        <p className="font-heading text-base text-stone-900">Thanks, that helps.</p>
        <p className="mt-1 text-sm text-stone-500">
          You rated these {rating} out of 5.
          {rating <= 3 && (
            <>
              {" "}
              If they missed, you can tell us how on the{" "}
              <a href="/contact" className="text-amber-700 underline underline-offset-2">
                contact page
              </a>
              .
            </>
          )}
        </p>
      </div>
    );
  }

  const shown = hover;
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
            <Star className={cn("h-6 w-6 transition-colors", n <= shown ? "fill-amber-400 text-amber-400" : "text-stone-300")} />
          </button>
        ))}
      </div>
      <p className="mt-2 text-xs text-stone-500">One tap. No account needed.</p>
    </div>
  );
}
