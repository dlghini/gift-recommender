import { collectListings } from "@/lib/etsy/pending";
import { isValidRunId } from "@/lib/run-events";

// Hands the page the Etsy listings found for its own search. It takes no search
// text, so it can't be used to run lookups.
// A lookup is a search and then a match check, each allowed four seconds.
const WAIT_MS = 9000;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const runId = searchParams.get("runId");
  const attempt = Number(searchParams.get("attempt"));
  if (!isValidRunId(runId) || !Number.isInteger(attempt) || attempt < 0) {
    return Response.json({ listings: {} }, { status: 400 });
  }
  try {
    return Response.json({ listings: await collectListings(runId, attempt, WAIT_MS) });
  } catch (error) {
    console.error("[etsy listings]", error instanceof Error ? error.message : error);
    return Response.json({ listings: {} });
  }
}
