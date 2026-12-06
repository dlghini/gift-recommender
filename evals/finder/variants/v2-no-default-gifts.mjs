// V2: stop leaning on stock gifts that could go to anyone.
export const description = "no stock gifts; each pick tied to a named interest";
export function apply(P) {
  return {
    ...P,
    SYSTEM_PROMPT: P.SYSTEM_PROMPT + `

Avoid stock gifts that could go to almost anyone: tumblers and water bottles, mugs, personalized cutting boards, journals and notebooks, generic gift baskets, spa or bath sets, candles, socks, blankets, gift cards. Suggest one only when the recipient's details ask for it. Each pick should be something a person who shares this recipient's interest would recognise as a good choice, tied to a specific interest or detail you were given.`,
  };
}
