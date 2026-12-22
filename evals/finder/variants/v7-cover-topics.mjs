// A real shopper typed "Pets, Chickens" (12/21) and got nine chicken gifts in three tries.
// Notes naming several interests should not be answered with only the most specific one.
export const description = "cover at least two topics from the typed notes";
const ANCHOR = "At least two of your top three picks must make direct use of it,";
const ADD = " When it names two or more separate interests, your top three picks must between them cover at least two of those interests, and a broad one counts as much as a narrow one.";
export function apply(P) {
  if (!P.SYSTEM_PROMPT.includes(ANCHOR)) throw new Error("anchor sentence not found in SYSTEM_PROMPT");
  return { ...P, SYSTEM_PROMPT: P.SYSTEM_PROMPT + ADD };
}
