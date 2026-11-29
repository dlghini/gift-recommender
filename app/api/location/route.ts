import { nearestDestination, resolveCity } from "@/lib/experiences/destinations";

// A first guess for "Where do they live?", from the visitor's approximate location.
// The shopper sees it in the box and can change it.
export async function GET(request: Request) {
  const header = (name: string) => {
    try {
      return decodeURIComponent(request.headers.get(name) ?? "").trim();
    } catch {
      return "";
    }
  };

  let city = "";
  if (header("x-vercel-ip-country") === "US") {
    const named = resolveCity(`${header("x-vercel-ip-city")}, ${header("x-vercel-ip-country-region")}`);
    if (named.status === "ok") {
      city = named.destination.label;
    } else {
      // A suburb: stand in the closest city we can search.
      const lat = Number.parseFloat(header("x-vercel-ip-latitude"));
      const lng = Number.parseFloat(header("x-vercel-ip-longitude"));
      if (Number.isFinite(lat) && Number.isFinite(lng)) city = nearestDestination(lat, lng)?.label ?? "";
    }
  }

  return Response.json({ city }, { headers: { "Cache-Control": "private, no-store" } });
}
