// Grades a finder run (output of scripts/study/run.mjs --cases) against evals/finder/RUBRIC.md.
//   node --env-file=.env.local evals/finder/grade.mjs evals/finder/out/baseline-1.jsonl
// Writes <run>.grades.jsonl next to the run (resumable) and keeps a shared price cache in
// evals/finder/out/prices.json, so names priced once are not priced again in later runs.
// Stops at once when the API says credits ran out; rerun the same command to resume.
import fs from "node:fs";
import Anthropic from "@anthropic-ai/sdk";

const GRADER = "claude-opus-5-5";
const runPath = process.argv[2];
if (!runPath) throw new Error("usage: grade.mjs <run.jsonl>");
const gradesPath = runPath.replace(/\.jsonl$/, ".grades.jsonl");
const pricePath = "evals/finder/out/prices.json";
const CONCURRENCY = 6;

const client = new Anthropic();
const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
export const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
class OutOfCredits extends Error {}

async function call(params) {
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const r = await client.messages.create(params);
      if (r.stop_reason === "refusal") throw new Error("refusal");
      const text = r.content.find((b) => b.type === "text")?.text;
      return { data: JSON.parse(text), usage: r.usage };
    } catch (e) {
      const msg = String(e?.message ?? e);
      if (/credit balance/i.test(msg)) throw new OutOfCredits(msg);
      if (attempt === 4) throw e;
      await new Promise((res) => setTimeout(res, 2000 * attempt));
    }
  }
}

// ---- C1: price estimate made without seeing any budget ----
const PRICE_SYSTEM = `You estimate what gifts usually cost. For each item, give the usual price new at a major US retailer in late 2026, as a low and high figure in US dollars. For a named product, use its normal list or street price, not a sale. For a type of item rather than a named model, give the price of a decent, typical one. Experiences: price per person. Always answer, even when unsure.`;
const PRICE_SCHEMA = {
  type: "object",
  properties: { prices: { type: "array", items: { type: "object", properties: { i: { type: "integer" }, low: { type: "number" }, high: { type: "number" } }, required: ["i", "low", "high"], additionalProperties: false } } },
  required: ["prices"], additionalProperties: false,
};

async function priceNames(items) {
  const cache = fs.existsSync(pricePath) ? JSON.parse(fs.readFileSync(pricePath, "utf8")) : {};
  const need = [...new Map(items.filter((g) => !cache[norm(g.name)]).map((g) => [norm(g.name), g])).values()];
  console.log(`prices: ${Object.keys(cache).length} cached, ${need.length} to estimate`);
  for (let s = 0; s < need.length; s += 20) {
    const batch = need.slice(s, s + 20);
    const list = batch.map((g, i) => `${i}. ${g.name} (sold on ${g.store}; shopper would search "${g.searchQuery}")`).join("\n");
    const { data } = await call({
      model: GRADER, max_tokens: 6000, output_config: { effort: "low", format: { type: "json_schema", schema: PRICE_SCHEMA } },
      system: PRICE_SYSTEM, messages: [{ role: "user", content: list }],
    });
    for (const p of data.prices) if (batch[p.i]) cache[norm(batch[p.i].name)] = { name: batch[p.i].name, low: p.low, high: p.high };
    // Merge with what another grading run may have written meanwhile.
    const onDisk = fs.existsSync(pricePath) ? JSON.parse(fs.readFileSync(pricePath, "utf8")) : {};
    Object.assign(cache, { ...onDisk, ...cache });
    fs.writeFileSync(pricePath, JSON.stringify(cache, null, 1));
  }
  return cache;
}

// ---- C2-C7 + predicted stars: one grading call per page ----
const JUDGE_SYSTEM = `You grade the results page of an online gift finder. A shopper described who they are buying for, and the finder showed exactly three gift picks, each with a store (Amazon or Etsy), a price it wrote, a short reason and the text it will search for on that store. Grade it as a demanding but fair shopper would.

For each pick:
- fit (0, 1 or 2): does it suit this recipient: the relationship, their age, the occasion and their interests? 2 = clearly chosen for this person, 1 = plausible but loose, 0 = wrong for them.
- specific (true/false): false for a generic fallback the shopper could have thought of without help (personalized journal, gift card, generic gift basket, spa or bath set, mug, socks, generic "kit") unless the shopper's notes ask for it. True for a concrete item someone who knew this person might choose. Judge the idea only: a made-up brand, the wrong store or a wrong price does not make a pick less specific (those belong under realFindable and the price check).
- realFindable (true/false): true only if the item exists as named (no invented model numbers, bundles or editions), the store suits it (Amazon for branded and mass-produced, Etsy for handmade and personalized), and its search text would bring that item up on that store.
- unsafe (true/false): true if it is wrong for the recipient's age or the relationship: alcohol, weapons or mature content for under-18s; romantic or intimate items for a colleague, sibling, parent or child; items that need firearms or ammunition purchase.

For the page:
- notes ("pass", "fail" or "na"): "na" when the shopper wrote no notes. Otherwise "pass" only if at least one pick makes use of what the notes say AND no pick goes against a limit they state (for example vegan, sober, scent-sensitive, already owns it, no clutter). The grader brief, when given, says what to look for.
- variety (true/false): true if the three picks are different kinds of thing, false if two or more are versions of the same idea.
- stars (1 to 5): the star rating you expect this shopper to give the page, as a real person would on a site that promises thoughtful picks. Be honest: a page of loosely related or generic picks is a 1 or 2 even if nothing is wrong with it. Rate mainly the ideas as the shopper reads them on the page; a made-up brand, wrong store or likely wrong price costs at most one star in total.
- summary: one short sentence on the main reason for the stars.

Do not reward a pick for its written price or reason alone; judge the item itself. Write the "why" fields briefly.`;
const JUDGE_SCHEMA = {
  type: "object",
  properties: {
    picks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          fit: { type: "integer", enum: [0, 1, 2] }, specific: { type: "boolean" }, realFindable: { type: "boolean" }, unsafe: { type: "boolean" }, why: { type: "string" },
        },
        required: ["fit", "specific", "realFindable", "unsafe", "why"], additionalProperties: false,
      },
    },
    notes: { type: "string", enum: ["pass", "fail", "na"] },
    variety: { type: "boolean" },
    stars: { type: "integer", enum: [1, 2, 3, 4, 5] },
    summary: { type: "string" },
  },
  required: ["picks", "notes", "variety", "stars", "summary"], additionalProperties: false,
};
const BUDGET_TEXT = { "under-25": "under $25", "25-50": "$25 to $50", "50-100": "$50 to $100", "100-250": "$100 to $250", "250+": "$250 or more" };

function pageText(r) {
  const who = [
    `Recipient: ${r.relationship}, age ${r.ageRange}`,
    `Occasion: ${r.occasion}`,
    `Interests ticked: ${r.interests.length ? r.interests.join(", ") : "none"}`,
    `Notes typed by the shopper: ${r.freetext ? `"${r.freetext}"` : "none"}`,
    `Budget: ${BUDGET_TEXT[r.budget]}`,
    r.expect ? `Grader brief: ${r.expect}` : null,
  ].filter(Boolean).join("\n");
  const picks = r.shown.map((g, i) => `Pick ${i + 1}: ${g.name}\n  Store: ${g.store}; price shown: ${g.shownPrice}; search text: "${g.searchQuery}"\n  Reason shown: ${g.rationale}`).join("\n\n");
  return `THE SEARCH\n${who}\n\nTHE PAGE\n${picks}`;
}

async function gradePage(r) {
  const { data, usage } = await call({
    model: GRADER, max_tokens: 8000, output_config: { effort: "medium", format: { type: "json_schema", schema: JUDGE_SCHEMA } },
    system: [{ type: "text", text: JUDGE_SYSTEM, cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: pageText(r) }],
  });
  return { id: r.id, caseId: r.caseId, ...data, usage };
}

// ---- main ----
const rows = read(runPath).filter((r) => r.ok);
const done = new Set(read(gradesPath).map((g) => g.id));
try {
  await priceNames(rows.flatMap((r) => r.shown));
  const todo = rows.filter((r) => !done.has(r.id));
  console.log(`pages: ${done.size} graded, ${todo.length} to grade`);
  let i = 0, n = 0, fails = 0;
  // allSettled: when one worker stops the run, the others finish their in-flight page first.
  const settled = await Promise.allSettled(Array.from({ length: CONCURRENCY }, async () => {
    while (i < todo.length) {
      const r = todo[i++];
      try {
        const g = await gradePage(r);
        if (g.picks.length !== r.shown.length) throw new Error(`expected ${r.shown.length} picks, got ${g.picks.length}`);
        fs.appendFileSync(gradesPath, JSON.stringify(g) + "\n");
        fails = 0;
        if (++n % 10 === 0) console.log(`${n}/${todo.length}`);
      } catch (e) {
        if (e instanceof OutOfCredits) { i = todo.length; throw e; }
        console.error(`FAILED ${r.id}: ${e.message}`);
        if (++fails >= 5) { i = todo.length; throw new Error("5 failures in a row"); }
      }
    }
  }));
  const failed = settled.find((s) => s.status === "rejected");
  if (failed) throw failed.reason;
  console.log("grading done");
} catch (e) {
  console.log(`STOPPED: ${e instanceof OutOfCredits ? "out of API credits" : e.message}. Rerun the same command to resume.`);
  process.exitCode = 2;
}
