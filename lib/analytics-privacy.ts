// Analytics gets the finder answers, including what's typed in the free-text
// box. It must not record what's on screen about saved people: names, profiles,
// notes, or sign-in email addresses.
//
// Parts of a page that show those carry this class, which tells PostHog to
// ignore clicks inside them. Named events (posthog.capture) still fire.
export const NO_CAPTURE = "ph-no-capture";

// A finder results address carries the whole search in `?r=`.
const PAYLOAD_PARAM = /([?&]r=)[^&#\s"]+/g;

/** Blanks the results payload in every string of an event, however nested. */
export function scrubPayload<T>(value: T): T {
  if (typeof value === "string") return value.replace(PAYLOAD_PARAM, "$1removed") as T;
  if (Array.isArray(value)) return value.map(scrubPayload) as T;
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrubPayload(v)])) as T;
  }
  return value;
}
