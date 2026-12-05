// The budget bands the finder offers, and whether a price string fits one.

export const BUDGET_BANDS: Record<string, [number, number]> = {
  "under-25": [0, 25],
  "25-50": [25, 50],
  "50-100": [50, 100],
  "100-250": [100, 250],
  "250+": [250, Infinity],
};

// Prices are estimates, so a little overlap past either edge is allowed.
const SLACK = 0.1;

/** Lowest price that still counts as inside the band. */
export const budgetFloor = (budget: string) => (BUDGET_BANDS[budget]?.[0] ?? 0) * (1 - SLACK);

function numbers(price: string): number[] {
  return (price.replace(/,/g, "").match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
}

/**
 * Experiences list a "from" price that is usually for one person, so they may
 * start at half the band's low end.
 */
export const experienceFloor = (budget: string) => (BUDGET_BANDS[budget]?.[0] ?? 0) / 2;

/** True when the whole price or range sits inside the band. Unreadable input passes. */
export function fitsBudget(budget: string, price: string): boolean {
  const band = BUDGET_BANDS[budget];
  const found = numbers(price);
  if (!band || found.length === 0) return true;
  return Math.min(...found) >= budgetFloor(budget) && Math.max(...found) <= band[1] * (1 + SLACK);
}

/** How far outside the band a price sits, in dollars. Zero when it fits. */
export function budgetMiss(budget: string, price: string): number {
  const band = BUDGET_BANDS[budget];
  const found = numbers(price);
  if (!band || found.length === 0 || fitsBudget(budget, price)) return 0;
  return Math.max(budgetFloor(budget) - Math.min(...found), Math.max(...found) - band[1] * (1 + SLACK), 0);
}

/** Product prices are estimates and say so wherever they are shown. */
export function aboutPrice(price: string): string {
  return /^\$/.test(price) ? `About ${price}` : price;
}
