// Offline finder runner (first built for the gift-recommendation study, reused by the
// quality eval). Sends each search through the SAME prompt code, schema, model and settings as
// app/api/recommend/route.ts (loaded from that file at run time, see evals/finder/route-prompt.mjs),
// bypassing the rate limit and the database.
//
// Study personas:  node --env-file=.env.local scripts/study/run.mjs --n 100 --seed 1 --out scripts/study/out/test.jsonl
// Eval test set:   node --env-file=.env.local scripts/study/run.mjs --cases evals/finder/cases.json --repeats 2 \
//                    --out evals/finder/out/baseline-1.jsonl [--variant evals/finder/variants/x.mjs]
//
// In --cases mode each row also runs the site's pick steps (cleanup, unfinished filter, one retry when
// too thin, leather last, budget filter) and records the 3 picks a shopper would see in `shown`.
// Resumable: rows already saved are skipped. Failed calls are never saved. Stops at once when the API
// says credits ran out, and after 5 failures in a row otherwise; rerun the same command to resume.
import fs from "node:fs";
import path from "node:path";
import Anthropic from "@anthropic-ai/sdk";
import { generatePersonas } from "./personas.mjs";
import { loadRoutePrompt } from "../../evals/finder/route-prompt.mjs";
import { cleanGift, isUnfinished } from "../../lib/gift-format.ts";
import { leatherLast } from "../../lib/materials.ts";
import { aboutPrice } from "../../lib/budget.ts";

const args = Object.fromEntries(
  process.argv.slice(2).reduce((a, v, i, arr) => (v.startsWith("--") ? [...a, [v.slice(2), arr[i + 1]]] : a), [])
);
const OUT = args.out ?? "scripts/study/out/test.jsonl";
const CONCURRENCY = Number(args.concurrency ?? 6);
const REPEATS = Number(args.repeats ?? 1);

let P = loadRoutePrompt();
if (args.variant) {
  const mod = await import(path.resolve(args.variant));
  P = mod.apply(P);
  console.log(`variant: ${args.variant} (${mod.description ?? ""})`);
}

const client = new Anthropic();

function jobs() {
  if (args.cases) {
    const { cases } = JSON.parse(fs.readFileSync(args.cases, "utf8"));
    const only = args.only ? new Set(args.only.split(",")) : null;
    return cases
      .filter((c) => !only || only.has(c.id))
      .flatMap((c) => Array.from({ length: REPEATS }, (_, r) => ({ ...c, caseId: c.id, repeat: r + 1, id: `${c.id}#${r + 1}` })));
  }
  return generatePersonas(Number(args.n ?? 100), Number(args.seed ?? 1)).map((p) => ({ ...p, freetext: "" }));
}

class OutOfCredits extends Error {}

async function askOnce(p, mix) {
  const r = await client.messages.create({
    model: P.model,
    max_tokens: P.maxTokens,
    thinking: { type: "disabled" },
    system: [{ type: "text", text: P.SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
    output_config: { effort: P.effort, format: { type: "json_schema", schema: P.GIFT_SCHEMA } },
    messages: [{ role: "user", content: P.buildUserMessage({ ...p, exclude: [] }, mix) }],
  });
  const text = r.content.find((b) => b.type === "text")?.text ?? "";
  const gifts = JSON.parse(text).gifts.map(cleanGift);
  const usable = gifts.filter((g) => !isUnfinished(g));
  return { usable, unfinished: gifts.length - usable.length, usage: r.usage, stop_reason: r.stop_reason };
}

async function runOne(p) {
  const t0 = Date.now();
  const mix = P.MIXES.gifts; // test set and personas run as "Physical gifts" with no city
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      let a = await askOnce(p, mix);
      const usage = [a.usage];
      let unfinished = a.unfinished;
      // Same rule as the route's tooThin, but from P so a variant's SHOWN_COUNT/MIN_SHOWN count.
      const tooThin = (ideas) =>
        ideas.length < P.SHOWN_COUNT || ideas.filter((g) => g.type === "product" && g.store !== "viator").length < P.MIN_SHOWN;
      const retried = tooThin(a.usable);
      if (retried) {
        try {
          const b = await askOnce(p, mix);
          usage.push(b.usage);
          unfinished += b.unfinished;
          if (!tooThin(b.usable) || b.usable.length > a.usable.length) a = b;
        } catch (e) {
          // Like the route: a failed retry keeps the first answer (out of credits still stops the run).
          if (/credit balance/i.test(String(e?.message ?? e))) throw e;
        }
      }
      const pool = a.usable;
      const isExperience = (g) => g.type === "experience" || g.store === "viator";
      const ranks = leatherLast(pool.map((_, i) => i).filter((i) => !isExperience(pool[i])), pool, p.freetext ?? "");
      // A variant may check prices separately; the budget filter and the card then use the checked price.
      let checked = null;
      if (P.priceCheck) {
        const c = await P.priceCheck(pool, client);
        checked = c.prices;
        usage.push(c.usage);
      }
      const priceOf = (i) => checked?.[i] ?? pool[i].price;
      const picked = P.pickProducts(ranks, priceOf, p.budget, P.SHOWN_COUNT, P.MIN_SHOWN).sort((x, y) => x - y);
      const shown = picked.map((i) => ({ ...pool[i], position: i, shownPrice: aboutPrice(priceOf(i)) }));
      return { ...p, model: P.model, variant: args.variant ?? null, ok: pool.length > 0, ms: Date.now() - t0, retried, unfinished, usage, checked, gifts: pool, shown };
    } catch (e) {
      const msg = String(e?.message ?? e);
      if (/credit balance/i.test(msg)) throw new OutOfCredits(msg);
      if (attempt === 4) return { ...p, ok: false, error: msg };
      await new Promise((res) => setTimeout(res, 1500 * attempt));
    }
  }
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
const done = new Set();
if (fs.existsSync(OUT)) for (const l of fs.readFileSync(OUT, "utf8").split("\n")) if (l) { const r = JSON.parse(l); if (r.ok) done.add(r.id); }
const todo = jobs().filter((p) => !done.has(p.id));
console.log(`model=${P.model} already=${done.size} todo=${todo.length} out=${OUT}`);

let i = 0, finished = 0, consecutiveFails = 0, stopped = null;
async function worker() {
  while (i < todo.length && !stopped) {
    const p = todo[i++];
    if (consecutiveFails >= 5) { stopped = "5 failures in a row"; return; }
    let rec;
    try { rec = await runOne(p); } catch (e) {
      if (e instanceof OutOfCredits) { stopped = `out of API credits (${e.message})`; return; }
      throw e;
    }
    if (!rec.ok) { consecutiveFails++; console.error(`FAILED ${p.id}: ${rec.error}`); continue; }
    consecutiveFails = 0;
    fs.appendFileSync(OUT, JSON.stringify(rec) + "\n");
    if (++finished % 10 === 0) console.log(`${finished}/${todo.length}`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
console.log(stopped ? `STOPPED: ${stopped}. Saved ${finished} new rows; rerun the same command to resume.` : `done: ${finished} new rows`);
if (stopped) process.exitCode = 2;
