// What a shopper reads when a gift search fails. The browser's own wording
// ("Load failed", "Failed to fetch") is only sent to analytics.

const DROPPED = "The connection dropped. Please try again, and keep this page open while it loads.";
const FAILED = "Something went wrong on our end. Please try again.";

/** `status` is undefined when no reply arrived at all. */
export function searchErrorMessage(status: number | undefined, serverError: unknown): string {
  // The hourly limit is the one server message written for shoppers.
  if (status === 429 && typeof serverError === "string") return serverError;
  // No reply, or one that was cut off partway.
  if (status === undefined || status < 400) return DROPPED;
  return FAILED;
}
