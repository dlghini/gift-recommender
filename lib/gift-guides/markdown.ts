import { SITE_URL } from "@/lib/site";
import { GIFT_GUIDES, type GiftGuide } from "@/lib/gift-guides";

// Plain-Markdown copy of a guide, for tools that read text better than pages.
// Same words as the page. Store links are left out on purpose: they are affiliate
// links, and this copy has no room for the disclosure that goes with them.

const STORE_NAMES = { amazon: "Amazon", etsy: "Etsy", viator: "Viator", memolio: "Memolio" } as const;

// Internal links in guide copy are root-relative; make them absolute.
const toMarkdownLinks = (text: string) =>
  text.replace(/\[([^\]]+)\]\((\/[^)\s]*)\)/g, (_m, label: string, path: string) => `[${label}](${SITE_URL}${path})`);

const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" });

export function guideMarkdown(guide: GiftGuide): string {
  const out: string[] = [];
  out.push(`# ${guide.h1}`, "");
  out.push(`Curated by Daniel M. Updated ${longDate(guide.updated)}.`);
  out.push(`Page: ${SITE_URL}/gifts-for/${guide.slug}`, "");
  out.push(...guide.intro.flatMap((p) => [toMarkdownLinks(p), ""]));

  for (const section of guide.sections) {
    out.push(`## ${section.heading}`, "");
    for (const pick of section.picks) {
      out.push(`### ${pick.name}`, "");
      out.push(`Price: ${pick.price} (estimate). Sold at: ${STORE_NAMES[pick.store]}.`, "");
      out.push(pick.why, "");
      if (pick.bestFor) out.push(`Best for: ${pick.bestFor}`, "");
      if (pick.note) out.push(`Daniel's note: ${pick.note}`, "");
    }
  }

  if (guide.freeIdeas) {
    out.push(`## ${guide.freeIdeas.heading}`, "");
    for (const idea of guide.freeIdeas.items) out.push(`### ${idea.name}`, "", idea.text, "");
  }

  out.push("## Common questions", "");
  for (const f of guide.faq) out.push(`### ${f.q}`, "", toMarkdownLinks(f.a), "");

  const related = guide.related
    .map((s) => GIFT_GUIDES.find((g) => g.slug === s))
    .filter((g): g is GiftGuide => Boolean(g));
  if (related.length) {
    out.push("## More gift guides", "");
    for (const g of related) out.push(`- [${g.h1}](${SITE_URL}/gifts-for/${g.slug}.md)`);
    out.push("");
  }

  out.push(
    "---",
    "",
    "Prices are estimates. The web version of this guide links each pick to a store search; The Gift Whisperer may earn a commission on purchases made through those links, at no cost to the shopper. See " +
      `${SITE_URL}/disclosure and ${SITE_URL}/how-we-choose.`,
    ""
  );
  return out.join("\n");
}
