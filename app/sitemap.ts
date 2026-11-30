import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { GIFT_GUIDES } from "@/lib/gift-guides";
import { ARCHETYPE_ORDER } from "@/lib/gifting-style";

// Hand-maintained for the core pages; the gift-guide entries are generated from
// the guide data so a new guide shows up here automatically.
//
// Google only trusts lastmod when it is accurate, so a page gets one only if we
// know when it changed: each guide's `updated` date, and for the guide index the
// day the newest guide went live. Never stamp the current time here.
export default function sitemap(): MetadataRoute.Sitemap {
  const newestGuide = GIFT_GUIDES.map((g) => g.published).sort().at(-1);

  const routes: {
    path: string;
    lastModified?: string;
    changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
    priority: number;
  }[] = [
    { path: "/", changeFrequency: "weekly", priority: 1 },
    { path: "/wizard", changeFrequency: "monthly", priority: 0.9 },
    { path: "/gifts-for", lastModified: newestGuide, changeFrequency: "weekly", priority: 0.8 },
    ...GIFT_GUIDES.map((g) => ({
      path: `/gifts-for/${g.slug}`,
      lastModified: g.updated,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    { path: "/loved-ones", changeFrequency: "monthly", priority: 0.5 },
    { path: "/gifting-style", changeFrequency: "monthly", priority: 0.5 },
    ...ARCHETYPE_ORDER.map((a) => ({
      path: `/gifting-style/${a}`,
      changeFrequency: "monthly" as const,
      priority: 0.4,
    })),
    { path: "/about", changeFrequency: "monthly", priority: 0.5 },
    { path: "/how-we-choose", changeFrequency: "monthly", priority: 0.4 },
    { path: "/research/ai-gift-recommendations", changeFrequency: "monthly", priority: 0.6 },
    { path: "/disclosure", changeFrequency: "yearly", priority: 0.3 },
    { path: "/privacy", changeFrequency: "yearly", priority: 0.3 },
    { path: "/terms", changeFrequency: "yearly", priority: 0.3 },
    { path: "/contact", changeFrequency: "yearly", priority: 0.3 },
  ];

  return routes.map(({ path, lastModified, changeFrequency, priority }) => ({
    url: `${SITE_URL}${path}`,
    lastModified,
    changeFrequency,
    priority,
  }));
}
