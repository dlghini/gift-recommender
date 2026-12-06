import { SITE_URL } from "@/lib/site";
import { getGuide, allGuideSlugs } from "@/lib/gift-guides";
import { guideMarkdown } from "@/lib/gift-guides/markdown";

// Served at /gifts-for/<slug>.md (see the rewrite in next.config.ts). Static, one
// file per guide. The HTML page stays the canonical version, so this copy points
// to it and asks search engines not to index it as a duplicate.
export const dynamicParams = false;

export function generateStaticParams() {
  return allGuideSlugs().map((slug) => ({ slug }));
}

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = getGuide(slug);
  if (!guide) return new Response("Not found", { status: 404 });
  return new Response(guideMarkdown(guide), {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=86400",
      Link: `<${SITE_URL}/gifts-for/${guide.slug}>; rel="canonical"`,
      "X-Robots-Tag": "noindex",
    },
  });
}
