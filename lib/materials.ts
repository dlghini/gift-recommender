// The model reaches for leather whenever it wants something handmade, so leather
// goes to the back of the line unless the shopper brought it up.

const NEGATED = /(?:\b(?:no|not|non|never|without|avoid\w*|hates?|dislikes?|against)\b|n['’]t\b)[^.,;!?]{0,25}leather|leather[- ]free|\bvegan\b/i;

export const mentionsLeather = (text: string) => /leather/i.test(text);

/** True when the shopper's own words ask for leather. */
export function asksForLeather(freetext: string): boolean {
  return /leather/i.test(freetext) && !NEGATED.test(freetext);
}

/** The same ideas in the same order, except unrequested leather ones move to the end. */
export function leatherLast(ranked: number[], ideas: { name: string; searchQuery: string }[], freetext: string): number[] {
  if (asksForLeather(freetext)) return ranked;
  const isLeather = (i: number) => mentionsLeather(`${ideas[i].name} ${ideas[i].searchQuery}`);
  return [...ranked].sort((a, b) => Number(isLeather(a)) - Number(isLeather(b)));
}
