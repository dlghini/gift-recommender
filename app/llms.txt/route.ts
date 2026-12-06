import { SITE_URL, SITE_DESCRIPTION } from "@/lib/site";
import { GIFT_GUIDES } from "@/lib/gift-guides";

// A plain-text map of the site for tools that read text. Guide links point to
// the Markdown copies. Built from the guide data, so a new guide appears here
// on its own.
export const dynamic = "force-static";

export function GET() {
  const guides = GIFT_GUIDES.map(
    (g) => `- [${g.h1}](${SITE_URL}/gifts-for/${g.slug}.md): ${g.description}`
  );
  const body = [
    "# The Gift Whisperer",
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    "The Gift Whisperer is run by Daniel M. The gift finder asks a few questions about the person being shopped for (relationship, age range, interests, occasion, budget) and returns ideas matched to them, linked to store searches at Amazon, Etsy and Viator. Gift guides are written and curated by hand. The site earns a commission on some purchases made through its links, at no cost to the shopper. Prices shown are estimates.",
    "",
    "## Tools",
    "",
    `- [Gift finder](${SITE_URL}/wizard): free, no sign-up. Answer a few questions, get gift ideas.`,
    `- [Gifting style quiz](${SITE_URL}/gifting-style): a six-question quiz that sorts you into one of six gifting styles.`,
    "",
    "## Gift guides (Markdown copies)",
    "",
    ...guides,
    "",
    "## About",
    "",
    `- [How we choose gifts](${SITE_URL}/how-we-choose)`,
    `- [About](${SITE_URL}/about)`,
    `- [Affiliate disclosure](${SITE_URL}/disclosure)`,
    `- [All gift guides](${SITE_URL}/gifts-for)`,
    "",
  ].join("\n");
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=0, s-maxage=86400",
    },
  });
}
