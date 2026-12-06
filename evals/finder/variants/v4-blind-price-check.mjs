// V4: a second, cheap call prices each idea WITHOUT seeing the budget; the budget filter and the card
// use that price. The finder also returns 6 ideas instead of 4, so there are spares when some miss.
export const description = "budget-blind price check (Haiku) drives the budget filter; pool 6";
const MODEL = "claude-haiku-5-5";
const SCHEMA = {
  type: "object",
  properties: { prices: { type: "array", items: { type: "object", properties: { i: { type: "integer" }, low: { type: "number" }, high: { type: "number" } }, required: ["i", "low", "high"], additionalProperties: false } } },
  required: ["prices"], additionalProperties: false,
};
const SYSTEM = "For each item, give its usual price new at a major US retailer, as a low and high figure in US dollars. For a named product, use its normal price, not a sale. For a type of item, give the price of a decent, typical one. Always answer.";
export function apply(P) {
  return {
    ...P,
    MIXES: { ...P.MIXES, gifts: { ...P.MIXES.gifts, count: 6 } },
    async priceCheck(pool, client) {
      const list = pool.map((g, i) => `${i}. ${g.name} (search: "${g.searchQuery}", store: ${g.store})`).join("\n");
      const r = await client.messages.create({
        model: MODEL, max_tokens: 1500, thinking: { type: "disabled" },
        output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
        system: SYSTEM, messages: [{ role: "user", content: list }],
      });
      const data = JSON.parse(r.content.find((b) => b.type === "text").text);
      const prices = pool.map(() => null);
      for (const p of data.prices) if (p.i in prices) prices[p.i] = Math.round(p.low) === Math.round(p.high) ? `$${Math.round(p.low)}` : `$${Math.round(p.low)}–$${Math.round(p.high)}`;
      return { prices, usage: { ...r.usage, model: MODEL } };
    },
  };
}
