// V9's rule, sent only when the typed note is a plain list of interests ("Pets, Chickens").
// V9 and V10 sent it with every note, and it pulled picks toward limits ("already has a Kindle" -> a Kindle).
// Any other note gets exactly today's prompt.
import { RULE } from "./v8-second-pick-topic.mjs";
export const description = "second pick must serve a different topic, list-style notes only";
const NOT_A_LIST = /\b(no|not|non|never|nothing|none|without|already|has|have|had|own|owns|hates?|dislikes?|avoid|avoids|allerg\w*|sensitiv\w*|intoleran\w*|gluten|dairy|celiac|coeliac|diabet\w*|diet|dieting|kosher|halal|sober|alcoholic|recover\w*|pregnant|expecting|disab\w*|blind|deaf|wheelchair|cancer|chemo|dementia|alzheimer\w*|sick|ill|illness|surgery|depress\w*|anxiety|divorc\w*|widow\w*|griev\w*|retired|broke|vegan|vegetarian|anti|less|free|stop|stopped|quit|used|wants?|needs?|is|isn|don|doesn|can|cannot|won|just|my|he|she|they|we|i)\b/i;
export function isInterestList(note) {
  // "and" or "&" alone doesn't make a list: "Dungeons and Dragons" is one interest.
  if (NOT_A_LIST.test(note)) return false;
  const parts = note.split(/[,;\n]/).map((s) => s.trim().replace(/^and\s+/i, "")).filter(Boolean);
  return parts.length >= 2 && parts.every((s) => s.split(/\s+/).length <= 4);
}
export const apply = (P) => ({
  ...P,
  buildUserMessage: (input, mix) => P.buildUserMessage(input, mix) + (isInterestList(input.freetext) ? `\n\n${RULE}` : ""),
});
