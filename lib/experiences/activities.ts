// The experiences the finder may suggest. Each one has been tested against Viator:
// how to search for it, which Viator categories belong to it, and which listing
// titles count. Add an activity only after checking its results by hand.

export interface Activity {
  /** Name the shopper would recognise, also used to describe the promise being checked. */
  label: string;
  /** Free-text search sent to Viator. */
  search: string;
  /** Viator category ids. Searched one at a time, because several at once means "all of". */
  tags: number[];
  /** A listing title that clearly names this activity. */
  title: RegExp;
  /** What has to be true for a listing to count, where the name alone is loose. */
  must?: string;
}

export const ACTIVITIES = {
  wine_tasting: {
    label: "Wine tasting",
    search: "wine tasting tour",
    tags: [13289, 11891, 21574],
    title: /wine (tast|tour)|winer(y|ies)|vineyard|wine.{0,25}(tasting|tour|shuttle)/i,
    must: "tasting wine is the main thing, not an extra on a tour of something else",
  },
  cooking_class: {
    label: "Cooking class",
    search: "pasta making class",
    tags: [12034, 13283, 13112, 21486],
    title: /(pasta|cooking|culinary|chef|baking|sushi|pizza)\b.*(class|workshop|lesson)|(class|lesson).*(cooking|pasta)|pasta making|cooking class/i,
    must: "the recipient cooks or bakes, hands on",
  },
  cocktail_class: {
    label: "Cocktail making class",
    search: "cocktail making class",
    tags: [21483],
    title: /(cocktail|mixology).{0,30}(class|workshop|making|lesson)|mixology|(class|workshop).{0,30}cocktail/i,
  },
  brewery_tour: {
    label: "Brewery tour",
    search: "brewery tour",
    tags: [13280, 11953],
    title: /(brew\w*|beer).{0,25}(tour|tasting|crawl|flight)|(tour|tasting|crawl).{0,25}(brew|beer)/i,
    must: "visits working breweries and tastes beer there. A bar crawl, a ghost tour or a history walk with one drink does not count",
  },
  coffee_tasting: {
    label: "Coffee tasting",
    search: "coffee tasting tour",
    tags: [13282, 12073],
    title: /coffee|barista|\blatte\b/i,
    must: "coffee is the main thing, not an extra on a sightseeing tour",
  },
  food_tour: {
    label: "Food tour",
    search: "food tour",
    tags: [13285, 21567, 20245, 13288],
    title: /food.*tour|tasting tour|culinary tour/i,
  },
  walking_tour: {
    label: "Walking tour",
    search: "walking tour",
    tags: [13030, 12046, 19119],
    title: /walking tour|walk(ing)?\b.*tour/i,
    must: "a tour mainly on foot",
  },
  sunset_cruise: {
    label: "Sunset cruise",
    search: "sunset cruise",
    tags: [11963, 11888, 12988],
    title: /sunset.*(cruise|sail)|(cruise|sail).*sunset/i,
    must: "on a boat around sunset, motor or sail",
  },
  kayaking: {
    label: "Kayaking",
    search: "kayak tour",
    tags: [13298, 12047],
    title: /kayak/i,
  },
  guided_hike: {
    label: "Guided hike",
    search: "guided hiking tour",
    tags: [11902, 13130, 18991],
    title: /\bhik/i,
    must: "a guided hike on trails outdoors in nature. A city walk or food walk is not a hike, whatever its title says",
  },
  rock_climbing: {
    label: "Rock climbing",
    search: "indoor rock climbing experience",
    tags: [21546, 21533, 13128, 11949],
    title: /climb|boulder/i,
    must: "climbing rock or a climbing wall. Ropes and treetop courses do not count",
  },
  botanical_garden: {
    label: "Botanical garden visit",
    search: "botanical garden tour",
    tags: [],
    title: /botanic/i,
  },
  pottery_class: {
    label: "Pottery class",
    search: "pottery class",
    tags: [20237, 13117],
    title: /pottery|ceramic|wheel throwing/i,
    must: "working with clay. Only painting finished pieces does not count",
  },
  painting_class: {
    label: "Painting class",
    search: "painting class",
    tags: [20233, 13116],
    title: /paint/i,
  },
  escape_room: {
    label: "Escape room",
    search: "escape room",
    tags: [20212, 12719],
    title: /escape (room|game)|\bescape\b.*(room|adventure|game)/i,
  },
  go_karting: {
    label: "Go-kart racing",
    search: "go kart racing experience",
    tags: [21461],
    title: /go[- ]?kart|karting/i,
  },
  laser_tag: {
    label: "Laser tag",
    search: "laser tag",
    tags: [21460],
    title: /laser tag|arcade/i,
    must: "playing laser tag",
  },
  golf_lesson: {
    label: "Golf lesson",
    search: "golf lesson",
    tags: [21539],
    title: /golf.*(lesson|instruction|coach)|(lesson|instruction).*golf/i,
  },
  spa_day: {
    label: "Spa day or massage",
    search: "spa day massage experience",
    tags: [12727, 9169, 12078, 19022],
    title: /massage|\bspa\b/i,
  },
  live_music: {
    label: "Live music show",
    search: "live music show",
    tags: [21624, 21609],
    title: /concert|live music|jazz|live show|music show/i,
    must: "a concert or show where the music is the main event. A cruise, meal, tour or bar crawl with musicians does not count",
  },
} satisfies Record<string, Activity>;

export type ActivityKey = keyof typeof ACTIVITIES;

/** The promise a listing is checked against. */
export function describeActivity(key: ActivityKey): string {
  const { label, must }: Activity = ACTIVITIES[key];
  return must ? `${label} (${must})` : label;
}

export const ACTIVITY_KEYS = Object.keys(ACTIVITIES) as ActivityKey[];

export function isActivityKey(value: unknown): value is ActivityKey {
  return typeof value === "string" && Object.hasOwn(ACTIVITIES, value);
}
