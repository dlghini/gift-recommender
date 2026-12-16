import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Gift } from "lucide-react";
import { routeMeta, SITE_URL } from "@/lib/site";
import { JsonLd } from "@/components/json-ld";
import { articleSchema } from "@/lib/schema";
import { PickCard } from "@/components/gift-guide/pick-card";
import { PinterestSaveButton } from "@/components/gift-guide/pinterest-save-button";
import { RichText } from "@/components/gift-guide/rich-text";
import { plainText } from "@/lib/gift-guides/rich-text";
import { getGuide, allGuideSlugs, GIFT_GUIDES } from "@/lib/gift-guides";
import { AffiliateDisclosure } from "@/components/affiliate-disclosure";

// All guides are known at build time; anything else 404s.
export const dynamicParams = false;
// Static shell, refreshed weekly so the byline date and any copy edits roll out
// without a redeploy. The gift photos resolve client-side, so they aren't cached here.
export const revalidate = 604800;

export function generateStaticParams() {
  return allGuideSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const guide = getGuide(slug);
  if (!guide) return {};
  const meta = routeMeta(`/gifts-for/${guide.slug}`, guide.title, guide.description);
  return {
    ...meta,
    alternates: { ...meta.alternates, types: { "text/markdown": `/gifts-for/${guide.slug}.md` } },
  };
}

function anchorId(heading: string): string {
  return heading
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function formatUpdated(iso: string): string {
  return new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export default async function GiftGuidePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const guide = getGuide(slug);
  if (!guide) notFound();

  const url = `${SITE_URL}/gifts-for/${guide.slug}`;
  const allPicks = guide.sections.flatMap((s) => s.picks);
  const related = guide.related
    .map((s) => GIFT_GUIDES.find((g) => g.slug === s))
    .filter((g): g is (typeof GIFT_GUIDES)[number] => Boolean(g));

  const breadcrumbSchema = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
      { "@type": "ListItem", position: 2, name: "Gift guides", item: `${SITE_URL}/gifts-for` },
      { "@type": "ListItem", position: 3, name: guide.h1, item: url },
    ],
  };

  const itemListSchema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: guide.h1,
    description: guide.description,
    numberOfItems: allPicks.length,
    itemListElement: allPicks.map((pick, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: pick.name,
      description: pick.why,
    })),
  };

  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: guide.faq.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: plainText(f.a) },
    })),
  };

  return (
    <div className="min-h-screen bg-amber-50">
      <JsonLd data={articleSchema(guide)} />
      <JsonLd data={breadcrumbSchema} />
      <JsonLd data={itemListSchema} />
      <JsonLd data={faqSchema} />

      <main className="mx-auto max-w-2xl px-4 py-12">
        <nav className="mb-6 text-sm text-stone-500">
          <Link href="/gifts-for" className="hover:text-stone-800">
            Gift guides
          </Link>
          <span className="mx-2 text-stone-300">/</span>
          <span className="text-stone-700">{guide.h1}</span>
        </nav>

        <h1 className="font-heading text-4xl text-stone-900">{guide.h1}</h1>
        <p className="mt-2 text-sm text-stone-400">
          Curated by Daniel M. &middot; Updated {formatUpdated(guide.updated)}
        </p>
        <div className="mt-4">
          <PinterestSaveButton
            slug={guide.slug}
            title={guide.h1}
            description={guide.description}
            location="top"
          />
        </div>

        <div className="mt-6 rounded-xl border border-amber-200 bg-white p-5">
          <p className="text-sm text-stone-600">
            Want a shortlist built for one specific person instead of a category?
          </p>
          <Link
            href="/wizard"
            className="mt-3 inline-flex items-center gap-2 rounded-full bg-amber-500 px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-amber-600"
          >
            <Gift className="h-4 w-4" />
            Try the free gift finder
          </Link>
        </div>

        <div className="mt-8 space-y-4 text-base leading-relaxed text-stone-600">
          {guide.intro.map((para, i) => (
            <p key={i}>
              <RichText text={para} />
            </p>
          ))}
        </div>

        {guide.sections.length >= 4 && (
          <nav aria-label="In this guide" className="mt-8 rounded-xl border border-stone-200 bg-white p-5">
            <p className="text-sm font-medium text-stone-900">In this guide</p>
            <ul className="mt-2 space-y-1.5 text-sm">
              {guide.sections.map((section) => (
                <li key={section.heading}>
                  <a
                    href={`#${anchorId(section.heading)}`}
                    className="text-amber-700 underline underline-offset-2 hover:text-amber-800"
                  >
                    {section.heading}
                  </a>
                </li>
              ))}
              {guide.freeIdeas && (
                <li>
                  <a
                    href={`#${anchorId(guide.freeIdeas.heading)}`}
                    className="text-amber-700 underline underline-offset-2 hover:text-amber-800"
                  >
                    {guide.freeIdeas.heading}
                  </a>
                </li>
              )}
              <li>
                <a
                  href="#common-questions"
                  className="text-amber-700 underline underline-offset-2 hover:text-amber-800"
                >
                  Common questions
                </a>
              </li>
            </ul>
          </nav>
        )}

        {guide.sections.map((section) => (
          <section key={section.heading} id={anchorId(section.heading)} className="mt-12 scroll-mt-20">
            <h2 className="font-heading text-2xl text-stone-900">{section.heading}</h2>
            <div className="mt-4 space-y-4">
              {section.picks.map((pick) => (
                <PickCard key={pick.name} pick={pick} slug={guide.slug} />
              ))}
            </div>
          </section>
        ))}

        <AffiliateDisclosure className="mt-6">
          {" "}Prices are estimates. Photos are illustrative. See{" "}
          <Link href="/how-we-choose" className="underline underline-offset-2 hover:text-stone-600">
            how we choose
          </Link>
          .
        </AffiliateDisclosure>

        {guide.freeIdeas && (
          <section id={anchorId(guide.freeIdeas.heading)} className="mt-12 scroll-mt-20">
            <h2 className="font-heading text-2xl text-stone-900">{guide.freeIdeas.heading}</h2>
            <div className="mt-4 divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
              {guide.freeIdeas.items.map((idea) => (
                <div key={idea.name} className="p-5">
                  <h3 className="font-heading text-base font-medium text-stone-900">{idea.name}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-stone-600">{idea.text}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        <section id="common-questions" className="mt-12 scroll-mt-20">
          <h2 className="font-heading text-2xl text-stone-900">Common questions</h2>
          <div className="mt-4 divide-y divide-stone-200 rounded-xl border border-stone-200 bg-white">
            {guide.faq.map((f) => (
              <div key={f.q} className="p-5">
                <h3 className="font-heading text-base font-medium text-stone-900">{f.q}</h3>
                <p className="mt-2 text-sm leading-relaxed text-stone-600">
                  <RichText text={f.a} />
                </p>
              </div>
            ))}
          </div>
        </section>

        <section className="mt-12 flex flex-col items-start gap-3 rounded-xl border border-stone-200 bg-white p-5">
          <p className="text-sm text-stone-600">
            Planning ahead? Keep this guide handy for when you need it.
          </p>
          <PinterestSaveButton
            slug={guide.slug}
            title={guide.h1}
            description={guide.description}
            location="bottom"
            label="Save this guide to Pinterest"
          />
        </section>

        {related.length > 0 && (
          <section className="mt-12">
            <h2 className="font-heading text-2xl text-stone-900">More gift guides</h2>
            <ul className="mt-4 space-y-2">
              {related.map((g) => (
                <li key={g.slug}>
                  <Link
                    href={`/gifts-for/${g.slug}`}
                    className="text-amber-700 underline underline-offset-2 hover:text-amber-800"
                  >
                    {g.h1}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
