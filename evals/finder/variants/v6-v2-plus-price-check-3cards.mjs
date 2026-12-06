// Round 2: V2 (no stock gifts, kept) + a budget-blind price check that returns ONE typical price,
// drives the budget filter and the card, and always fills the page to 3 (nearest misses show their
// honest price). Pool of 6 ideas so there are spares.
import * as v2 from "./v2-no-default-gifts.mjs";
export const description = "V2 + single-price blind check, always 3 cards, pool 6";
const MODEL = "claude-haiku-5-5";
const SCHEMA = {
  type: "object",
  properties: { prices: { type: "array", items: { type: "object", properties: { i: { type: "integer" }, usd: { type: "number" } }, required: ["i", "usd"], additionalProperties: false } } },
  required: ["prices"], additionalProperties: false,
};
const SYSTEM = "For each item, give the price most shoppers would pay for it new at a major US retailer, as one number in US dollars. For a named product, use its normal price, not a sale. For a type of item, give the price of a decent, typical one. Always answer.";
export function apply(P0) {
  const P = v2.apply(P0);
  return {
    ...P,
    MIN_SHOWN: 3,
    MIXES: { ...P.MIXES, gifts: { ...P.MIXES.gifts, count: 6 } },
    async priceCheck(pool, client) {
      const list = pool.map((g, i) => `${i}. ${g.name} (search: "${g.searchQuery}", store: ${g.store})`).join("\n");
      const r = await client.messages.create({
        model: MODEL, max_tokens: 1000, thinking: { type: "disabled" },
        output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
        system: SYSTEM, messages: [{ role: "user", content: list }],
      });
      const data = JSON.parse(r.content.find((b) => b.type === "text").text);
      const prices = pool.map(() => null);
      for (const p of data.prices) if (p.i in prices && p.usd > 0) prices[p.i] = `$${Math.round(p.usd)}`;
      return { prices, usage: { ...r.usage, model: MODEL } };
    },
  };
}
