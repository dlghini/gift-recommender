import rows from "./us-destinations.json";

// Turns what we know about where the recipient lives into a Viator destination.

export interface Destination {
  id: number;
  name: string;
  state: string;
  lat: number;
  lng: number;
  /** "Austin, TX" */
  label: string;
}

const ALL: Destination[] = (rows as [number, string, string, number, number][]).map(
  ([id, name, state, lat, lng]) => ({ id, name, state, lat, lng, label: state ? `${name}, ${state}` : name })
);

/** How far a listing, or a guessed city, may be from the destination. */
export const MAX_MILES = 40;
// A suburb typed by the finder's location lookup maps to its city within this range.
const NEAREST_MILES = 25;

const STATE_NAMES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO",
  connecticut: "CT", delaware: "DE", florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID",
  illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY", louisiana: "LA",
  maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN",
  mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV",
  "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM", "new york": "NY",
  "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR",
  pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC", "south dakota": "SD",
  tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT", virginia: "VA", washington: "WA",
  "west virginia": "WV", wisconsin: "WI", wyoming: "WY", "district of columbia": "DC",
};
const STATE_CODES = new Set(Object.values(STATE_NAMES));

const ALIASES: Record<string, string> = {
  nyc: "new york city",
  "new york": "new york city",
  manhattan: "new york city",
  "washington": "washington dc",
  "washington d c": "washington dc",
  la: "los angeles",
  minneapolis: "minneapolis-st paul",
  "st paul": "minneapolis-st paul",
};

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[.’']/g, "")
    .replace(/\bsaint\b/g, "st")
    .replace(/\s+/g, " ")
    .trim();

export function milesBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const rad = Math.PI / 180;
  const dLat = (bLat - aLat) * rad;
  const dLng = (bLng - aLng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 3958.8 * Math.asin(Math.sqrt(h));
}

/** Splits "Austin, TX", "Austin Texas" or "Austin" into city and state code. */
export function parseCity(input: string): { city: string; state: string } {
  let city = normalize(input.replace(/,?\s*(usa|us|united states)\s*$/i, ""));
  let state = "";
  const comma = city.lastIndexOf(",");
  if (comma >= 0) {
    const tail = city.slice(comma + 1).trim();
    city = city.slice(0, comma).trim();
    state = STATE_NAMES[tail] ?? (STATE_CODES.has(tail.toUpperCase()) ? tail.toUpperCase() : "");
  } else {
    const words = city.split(" ");
    for (const take of [2, 1]) {
      if (words.length <= take) continue;
      const tail = words.slice(-take).join(" ");
      const code = STATE_NAMES[tail] ?? (take === 1 && STATE_CODES.has(tail.toUpperCase()) ? tail.toUpperCase() : "");
      // "Kansas City" and "New York" are names, not a city followed by a state.
      if (code && !(tail === "york")) {
        state = code;
        city = words.slice(0, -take).join(" ");
        break;
      }
    }
  }
  return { city: ALIASES[city] ?? city, state };
}

/** "Add the state, like Portland, ME or Portland, OR." */
export function stateHint(options: string[]): string {
  const shown = options.slice(0, 3);
  const list = shown.length > 1 ? `${shown.slice(0, -1).join(", ")} or ${shown.at(-1)}` : shown[0];
  return `Add the state, like ${list}`;
}

// Viator joins some neighbours into one destination, such as "Napa & Sonoma".
const namesFor = (d: Destination) => {
  const full = normalize(d.name);
  return [full, ...full.split(" & ")];
};

export type CityMatch =
  | { status: "ok"; destination: Destination }
  | { status: "ambiguous"; options: string[] }
  | { status: "unknown" };

export function resolveCity(input: string): CityMatch {
  const { city, state } = parseCity(input.slice(0, 60));
  if (!city) return { status: "unknown" };
  const named = ALL.filter((d) => namesFor(d).includes(city));
  const matches = state ? named.filter((d) => d.state === state) : named;
  if (matches.length === 1) return { status: "ok", destination: matches[0] };
  if (matches.length > 1) return { status: "ambiguous", options: matches.map((d) => d.label) };
  return { status: "unknown" };
}

/** The closest destination to a point, if one is near enough to stand in for it. */
export function nearestDestination(lat: number, lng: number): Destination | null {
  let best: Destination | null = null;
  let bestMiles = NEAREST_MILES;
  for (const d of ALL) {
    const miles = milesBetween(lat, lng, d.lat, d.lng);
    if (miles <= bestMiles) {
      best = d;
      bestMiles = miles;
    }
  }
  return best;
}
