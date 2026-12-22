// Counts how many of the shopper's typed topics a page covers (cases with `topics`, see topics-cases.json).
//   node --env-file=.env.local evals/finder/topics.mjs evals/finder/out/a.jsonl [b.jsonl ...]
// The model only labels each pick with the topics it serves; it is not told which run a page came from.
import fs from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
const client = new Anthropic();
const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const SCHEMA = { type: "object", properties: { picks: { type: "array", items: { type: "array", items: { type: "integer" } } } }, required: ["picks"], additionalProperties: false };
const SYSTEM = `You label gift picks. Given numbered topics and numbered gifts, return for each gift, in order, the list of topic numbers it clearly serves (empty if none). Count a topic only when the item itself is for it, not because the reason text mentions it.`;
async function label(r) {
  const res = await client.messages.create({
    model: "claude-opus-5-5", max_tokens: 3000, output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } }, system: SYSTEM,
    messages: [{ role: "user", content: `Topics:\n${r.topics.map((t, i) => `${i}. ${t}`).join("\n")}\n\nGifts:\n${r.shown.map((g, i) => `${i}. ${g.name} (search: "${g.searchQuery}"; ${g.kind})`).join("\n")}` }],
  });
  return JSON.parse(res.content.find((b) => b.type === "text").text).picks;
}
for (const path of process.argv.slice(2)) {
  const out = path.replace(/\.jsonl$/, ".topics.jsonl");
  const have = new Set(read(out).map((x) => x.id));
  const todo = read(path).filter((r) => r.ok && r.topics?.length > 1 && !have.has(r.id));
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let r; (r = todo.shift()); ) fs.appendFileSync(out, JSON.stringify({ id: r.id, group: r.group, topics: r.topics, names: r.shown.map((g) => g.name), picks: await label(r) }) + "\n");
  }));
  const rows = read(out).filter((x) => x.group === "multi");
  const covered = (x) => new Set(x.picks.flat()).size;
  console.log(`${path}: ${rows.filter((x) => covered(x) >= 2).length}/${rows.length} multi-topic pages cover 2+ topics`);
  for (const x of rows.filter((x) => covered(x) < 2)) console.log(`  only ${covered(x)}: ${x.id} [${x.topics.join(" / ")}] ${x.names.join("; ")}`);
}
