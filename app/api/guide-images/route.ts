import { getGuide } from "@/lib/gift-guides";
import { photoSearch } from "@/lib/gift-guides/photo-search";
import { cachedPixabayImages } from "@/lib/pixabay";

// Every cached photo for one guide, by pick name, so the page makes one request instead
// of one per card. A pick that's missing here isn't cached yet: its card asks
// /api/resolve-image, which looks it up and caches it for everyone after.
export async function GET(request: Request) {
  const guide = getGuide(new URL(request.url).searchParams.get("guide") ?? "");
  if (!guide) return Response.json({ error: "Unknown guide" }, { status: 404 });

  const picks = guide.sections.flatMap((section) => section.picks);
  try {
    const photos = await cachedPixabayImages(picks.map(photoSearch));
    // JSON leaves out the undefined ones.
    return Response.json({ images: Object.fromEntries(picks.map((pick, i) => [pick.name, photos[i]])) });
  } catch (err) {
    console.error("[/api/guide-images]", err);
    return Response.json({ images: {} });
  }
}
