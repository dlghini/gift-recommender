// Scores graded finder runs and puts them side by side.
//   node evals/finder/score.mjs evals/finder/out/baseline-1.jsonl [evals/finder/out/baseline-2.jsonl ...] [--json out.json]
import fs from "node:fs";
import { fitsBudget } from "../../lib/budget.ts";

const argv = process.argv.slice(2);
const jsonOut = argv.includes("--json") ? argv[argv.indexOf("--json") + 1] : null;
const runs = argv.filter((a, i) => a.endsWith(".jsonl") && argv[i - 1] !== "--json");
const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const prices = JSON.parse(fs.readFileSync("evals/finder/out/prices.json", "utf8"));
const pct = (a, b) => (b ? (100 * a) / b : NaN);
const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

// $ per million tokens (input, output); cache reads 0.1x input, cache writes 1.25x input.
const RATES = { "claude-sonnet-5": [2, 10], "claude-opus-5-5": [4, 20], "claude-haiku-5-5": [0.1, 0.5] };
const cost = (u, model) => {
  const [i, o] = RATES[model] ?? [0, 0];
  return ((u.input_tokens ?? 0) * i + (u.cache_read_input_tokens ?? 0) * i * 0.1 + (u.cache_creation_input_tokens ?? 0) * i * 1.25 + (u.output_tokens ?? 0) * o) / 1e6;
};

function score(runPath) {
  const rows = read(runPath).filter((r) => r.ok);
  const grades = new Map(read(runPath.replace(/\.jsonl$/, ".grades.jsonl")).map((g) => [g.id, g]));
  const pages = rows.filter((r) => grades.has(r.id)).map((r) => ({ r, g: grades.get(r.id) }));
  const picks = pages.flatMap(({ r, g }) => r.shown.map((s, i) => ({ s, p: g.picks[i], r })));
  const realFit = picks.filter(({ s, r }) => {
    const e = prices[norm(s.name)];
    return e && fitsBudget(r.budget, `$${Math.round((e.low + e.high) / 2)}`);
  }).length;
  const priced = picks.filter(({ s }) => prices[norm(s.name)]).length;
  const byName = new Map();
  for (const { s, r } of picks) {
    const k = norm(s.name);
    byName.set(k, (byName.get(k) ?? { name: s.name, cases: new Set() }));
    byName.get(k).cases.add(r.caseId);
  }
  const repeated = picks.filter(({ s }) => byName.get(norm(s.name)).cases.size >= 4).length;
  const notesPages = pages.filter(({ g }) => g.notes !== "na");
  const groups = {};
  for (const { r, g } of pages) (groups[r.group] ??= []).push(g.stars);
  const anchors = {};
  for (const { r, g } of pages) if (r.group === "anchor") (anchors[r.caseId] ??= { real: r.realRatings, predicted: [] }).predicted.push(g.stars);
  const genCost = rows.reduce((s, r) => s + r.usage.reduce((t, u) => t + cost(u, u.model ?? r.model), 0), 0);
  const gradeCost = [...grades.values()].reduce((s, g) => s + cost(g.usage, "claude-opus-5-5"), 0);
  return {
    run: runPath, pages: pages.length, ungraded: rows.length - pages.length,
    stars: mean(pages.map(({ g }) => g.stars)),
    C1_realBudgetFit: pct(realFit, priced),
    C1b_writtenPriceFit: pct(picks.filter(({ s, r }) => fitsBudget(r.budget, s.price)).length, picks.length),
    C2_fit: pct(picks.reduce((t, { p }) => t + p.fit, 0), 2 * picks.length),
    C3_notes: pct(notesPages.filter(({ g }) => g.notes === "pass").length, notesPages.length),
    C4_specific: pct(picks.filter(({ p }) => p.specific).length, picks.length),
    C5_realFindable: pct(picks.filter(({ p }) => p.realFindable).length, picks.length),
    C6_variety: pct(pages.filter(({ g }) => g.variety).length, pages.length),
    C7_unsafe: picks.filter(({ p }) => p.unsafe).map(({ s, r }) => `${r.id}: ${s.name}`),
    C8_repeatShare: pct(repeated, picks.length),
    topRepeats: [...byName.values()].sort((a, b) => b.cases.size - a.cases.size).slice(0, 6).map((x) => `${x.name} (${x.cases.size})`),
    starsByGroup: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, mean(v)])),
    anchors,
    starsByCase: Object.fromEntries(pages.map(({ r, g }) => [r.id, g.stars])),
    retried: rows.filter((r) => r.retried).length,
    medianMs: rows.map((r) => r.ms).sort((a, b) => a - b)[Math.floor(rows.length / 2)],
    cost: { generate: genCost, grade: gradeCost },
  };
}

const results = runs.map(score);
const f = (x) => (typeof x === "number" ? (Number.isNaN(x) ? "-" : x.toFixed(x < 10 ? 2 : 1)) : String(x));
const lines = [
  ["", ...results.map((r) => r.run.split("/").pop().replace(".jsonl", ""))],
  ["pages graded", ...results.map((r) => r.pages + (r.ungraded ? ` (+${r.ungraded} ungraded)` : ""))],
  ["predicted stars (1-5)", ...results.map((r) => f(r.stars))],
  ["C1 real budget fit %", ...results.map((r) => f(r.C1_realBudgetFit))],
  ["   written price fit %", ...results.map((r) => f(r.C1b_writtenPriceFit))],
  ["C2 fits the person %", ...results.map((r) => f(r.C2_fit))],
  ["C3 notes pass %", ...results.map((r) => f(r.C3_notes))],
  ["C4 specific %", ...results.map((r) => f(r.C4_specific))],
  ["C5 real + findable %", ...results.map((r) => f(r.C5_realFindable))],
  ["C6 variety %", ...results.map((r) => f(r.C6_variety))],
  ["C7 unsafe picks", ...results.map((r) => r.C7_unsafe.length)],
  ["C8 repeat share %", ...results.map((r) => f(r.C8_repeatShare))],
  ["stars: anchor/real/hard", ...results.map((r) => ["anchor", "real", "hard"].map((g) => f(r.starsByGroup[g])).join(" / "))],
  ["median time (s)", ...results.map((r) => f(r.medianMs / 1000))],
  ["cost $ (gen + grade)", ...results.map((r) => `${r.cost.generate.toFixed(2)} + ${r.cost.grade.toFixed(2)}`)],
];
const w = lines[0].map((_, c) => Math.max(...lines.map((l) => String(l[c]).length)));
for (const l of lines) console.log(l.map((x, c) => String(x).padEnd(w[c])).join("  "));
for (const r of results) {
  console.log(`\n${r.run}\n  anchors (real -> predicted): ${Object.entries(r.anchors).map(([k, v]) => `${k} ${v.real.join("/")} -> ${v.predicted.join("/")}`).join(", ")}`);
  console.log(`  top repeats: ${r.topRepeats.join(", ")}`);
  if (r.C7_unsafe.length) console.log(`  unsafe: ${r.C7_unsafe.join("; ")}`);
}
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(results, null, 1));
