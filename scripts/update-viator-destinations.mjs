// Rebuilds lib/experiences/us-destinations.json from Viator's destination list.
// Viator asks partners to refresh destinations about weekly; run this when a city
// is missing. Reads VIATOR_API_KEY_LIVE from .env.local and never prints it.
//
//   node scripts/update-viator-destinations.mjs

import { readFileSync, writeFileSync } from "node:fs";

const name = "VIATOR_API_KEY_LIVE";
const line = readFileSync(".env.local", "utf8").split("\n").filter((l) => l.startsWith(`${name}=`)).pop();
const key = (line ?? "").slice(name.length + 1).trim().replace(/^["']|["']$/g, "");
if (!key) throw new Error(`${name} is not set in .env.local`);

const res = await fetch("https://api.viator.com/partner/destinations", {
  headers: { "exp-api-key": key, "Accept-Language": "en-US", Accept: "application/json;version=2.0" },
});
if (!res.ok) throw new Error(`destinations request failed: ${res.status}`);
const { destinations } = await res.json();

const STATES = {
  Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO",
  Connecticut: "CT", Delaware: "DE", Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID",
  Illinois: "IL", Indiana: "IN", Iowa: "IA", Kansas: "KS", Kentucky: "KY", Louisiana: "LA",
  Maine: "ME", Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN",
  Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV",
  "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY",
  "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK", Oregon: "OR",
  Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD",
  Tennessee: "TN", Texas: "TX", Utah: "UT", Vermont: "VT", Virginia: "VA", Washington: "WA",
  "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY",
};
// States and national parks are too wide to count as "near them".
const LOCAL_TYPES = new Set(["CITY", "TOWN", "VILLAGE", "ISLAND"]);

const byId = new Map(destinations.map((d) => [d.destinationId, d]));
const ancestors = (d) => {
  const out = [];
  for (let p = byId.get(d.parentDestinationId); p && out.length < 8; p = byId.get(p.parentDestinationId)) out.push(p);
  return out;
};

const rows = destinations
  .filter((d) => LOCAL_TYPES.has(d.type) && d.center)
  .map((d) => ({ d, chain: ancestors(d) }))
  .filter(({ chain }) => chain.some((p) => p.name === "USA" || p.name === "United States"))
  .map(({ d, chain }) => {
    const state = chain.map((p) => STATES[p.name] ?? STATES[p.name.replace(/ State$/, "")]).find(Boolean);
    return [
      d.destinationId,
      d.name,
      state ?? (d.name === "Washington DC" ? "DC" : ""),
      Number(d.center.latitude.toFixed(4)),
      Number(d.center.longitude.toFixed(4)),
    ];
  })
  .sort((a, b) => a[1].localeCompare(b[1]) || a[2].localeCompare(b[2]));

writeFileSync("lib/experiences/us-destinations.json", `[\n${rows.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`);
console.log(`wrote ${rows.length} destinations`);
