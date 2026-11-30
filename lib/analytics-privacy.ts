// What analytics must not record: people's names, notes, or anything typed
// about them.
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
