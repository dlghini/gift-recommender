// V1: treat the shopper's typed notes as the strongest signal.
export const description = "notes are the strongest signal; at least 2 picks must use them";
export function apply(P) {
  return {
    ...P,
    SYSTEM_PROMPT: P.SYSTEM_PROMPT + `

When the request has additional context, the shopper typed it about this one person, so it outranks the ticked interests. At least two of your top three picks must make direct use of it, and none may go against it (an item they already own, a material or substance they avoid, a size of gift they said would not fit their life).`,
  };
}
