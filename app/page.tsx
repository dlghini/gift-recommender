import type { Metadata } from "next";
import HomeClient from "./home-client";
import { GIFT_GUIDES } from "@/lib/gift-guides";
import { JsonLd } from "@/components/json-ld";
import { finderSchema } from "@/lib/schema";

// Thin server wrapper so the (client) landing page can still declare route
// metadata — notably a self-referencing canonical. Without it Google had no
// user-declared canonical and picked the apex (non-www) URL as canonical,
// leaving the homepage unindexed as a "duplicate".
export const metadata: Metadata = {
  alternates: { canonical: "/" },
};

// The nostalgia guides bring in most Google clicks and sit just off page one,
// so they lead the homepage list. The rest keep the /gifts-for index order.
const HOME_FIRST = [
  "70s-nostalgia-gifts",
  "80s-nostalgia-gifts",
  "90s-nostalgia-gifts",
  "2000s-nostalgia-gifts",
  "retro-gifts",
];

// Short labels for the one-line version under the hero (phones and laptops).
const NOSTALGIA_SHORT: Record<string, string> = {
  "70s-nostalgia-gifts": "70s gifts",
  "80s-nostalgia-gifts": "80s gifts",
  "90s-nostalgia-gifts": "90s gifts",
  "2000s-nostalgia-gifts": "2000s gifts",
  "retro-gifts": "Retro gifts",
};

function homeRank(slug: string) {
  const i = HOME_FIRST.indexOf(slug);
  return i === -1 ? HOME_FIRST.length : i;
}

export default function Page() {
  // Array.prototype.sort is stable, so guides outside HOME_FIRST keep their order.
  const ordered = [...GIFT_GUIDES].sort((a, b) => homeRank(a.slug) - homeRank(b.slug));
  const guides = ordered.map((g) => {
    const label = g.keyword.replace(/^gifts for (the )?/i, "");
    return { slug: g.slug, label: label.charAt(0).toUpperCase() + label.slice(1) };
  });
  // Full names feed the wide-screen list; short ones the one-line version.
  const nostalgia = HOME_FIRST.flatMap((slug) => {
    const g = guides.find((x) => x.slug === slug);
    return g ? [{ slug, label: g.label, short: NOSTALGIA_SHORT[slug] ?? g.label }] : [];
  });
  return (
    <>
      <JsonLd data={finderSchema} />
      <HomeClient guides={guides} nostalgia={nostalgia} />
    </>
  );
}
