# Finder quality eval: results

Rubric and method: `RUBRIC.md`. Each run = 54 searches x 2 = 108 pages, graded by `claude-opus-5-5`. Raw output is in `evals/finder/out/` (not committed).

## Round 1 (2026-12-06)

| | baseline-1 | baseline-2 | V1 notes first | V2 no stock gifts | V3 brand in search | V4 blind price check |
|---|---|---|---|---|---|---|
| Predicted stars (1-5) | 3.12 | 3.07 | 3.14 | **3.19** | 3.03 | 2.56 |
| C1 real budget fit % | 57.1 | 58.5 | 58.3 | 57.8 | 58.9 | **84.3** |
| (written price fit %) | 99.7 | 100.0 | 100.0 | 100.0 | 99.7 | 99.6 |
| C2 fits the person % | 75.0 | 73.7 | 76.4 | 78.1 | 72.7 | 74.3 |
| C3 notes pass % | 88.3 | 89.4 | **95.7** | 87.2 | 83.0 | 86.2 |
| C4 specific % | 71.4 | 70.3 | 70.4 | **81.4** | 66.4 | 71.5 |
| C5 real + findable % | 88.2 | 83.6 | 84.0 | 83.5 | 90.7 | 92.8 |
| C6 variety % | 88.9 | 89.8 | 88.0 | 91.7 | 93.5 | 94.4 |
| C7 unsafe picks | 0 | 0 | 0 | 0 | 1 | 1 |
| C8 repeat share % | 3.1 | 0.0 | 0.0 | 0.0 | 1.9 | 0.0 |
| Median time (s) | 8.1 | 8.0 | 8.1 | 8.0 | 8.0 | 12.8 |

Noise: the two identical baseline runs differ by 0.05 stars and up to 4.6 points on a criterion.

## Round 2: building on V2

| | baseline (avg of 2) | V2 | V5 = V2 + V1 | **V5 run from route.ts** | V6 = V2 + price check, always 3 cards |
|---|---|---|---|---|---|
| Predicted stars | 3.10 | 3.19 | 3.28 | **3.31** | 3.01 |
| C1 real budget fit % | 57.8 | 57.8 | 59.0 | 56.2 | 82.1 |
| C2 fits the person % | 74.4 | 78.1 | 78.4 | 77.5 | 72.7 |
| C3 notes pass % | 88.9 | 87.2 | 95.7 | 94.7 | 86.2 |
| C4 specific % | 70.9 | 81.4 | 79.9 | 80.2 | 74.7 |
| C5 real + findable % | 85.9 | 83.5 | 86.4 | 88.0 | 87.7 |
| C6 variety % | 89.4 | 91.7 | 89.8 | 90.7 | 84.3 |
| C7 unsafe picks | 0 | 0 | 0 | 0 | 0 |
| Median time (s) | 8.0 | 8.0 | 8.3 | 8.4 | 13.0 |

All 108 pages graded in every run (the pages left ungraded when credits ran out were finished later). The "run from route.ts" column is the prompt as merged, run straight from the route file: it matches the variant run, so the change behaves the same in the site's code.

By store (baseline, independent price estimate): Amazon picks 58% really in budget (132 above, 77 below, of 494), Etsy 64% (36 above, 19 below, of 151). This eval does not include the live Etsy listing lookup, which shows a real in-budget listing price on about half of Etsy cards.

## What we found

1. **Prices are the biggest problem, and the Amazon price filter hides it.** By an independent estimate, only about 58% of shown picks really cost what the budget says (168 of 645 priced picks cost more, 96 cost less), while 100% of the prices the finder writes fit. The finder still bends its written price to the budget ("Theragun Mini $50", really about $150-200). The budget filter trusts that written price. The Amazon link's price filter (Phase 104) then shows in-band results that are not the named item. Caveat: the "real" price is another model's estimate, not a live price.
2. **The grader is only partly trustworthy on stars.** The three real 1-star anchors get about 2.9 predicted stars against 3.1 overall: lower, but compressed toward 3. The per-criterion grades read as sensible. Daniel's 10-page hand check has not been done yet.

## Ranked changes

| Rank | Change | Result | Verdict |
|---|---|---|---|
| 1 | **V5: no stock gifts + notes first** (two prompt paragraphs) | Stars 3.10 -> 3.28 (3.31 when run from route.ts); notes 89 -> 95-96%; specific 71 -> 80%; no criterion worse beyond noise; +0.3s | **Kept. LIVE 12/6 (PR #102)** |
| 2 | V2: no stock gifts alone | Stars 3.19; specific 71 -> 81% | Kept, as part of V5 |
| 3 | V1: notes first alone | Notes 89 -> 96%, stars flat (+0.04) | Kept, as part of V5 (it adds +0.09 on top of V2) |
| 4 | V4/V6: budget-blind price check (Haiku) drives the filter | Real budget fit 58 -> 82-84%, but stars fall (2.56 with 2-card pages, 3.01 with 3), time +5s; the cheap checker often agrees with the bent price; asking for 6 ideas lowers quality | **Not yet.** Needs real prices instead of a third guess |
| 5 | V3: brand kept in search text | Stars 3.03, notes 83% | Drop |

## Next to try (needs API credits)

- Price fix with real data: Amazon Creators API prices once the account is eligible (still AssociateNotEligible on 12/6), Rakuten prices for Etsy cards (already fetched for listings).
- Price check with a stronger model on a pool of 4 (no extra ideas), to separate the price effect from the pool-size effect.

- Etsy cards: run the budget filter on the listing price whenever a listing arrives.

## Hand check of the grader (12/6)

Daniel graded 10 pages of the V5 run by hand. Agreement with the grader:

| Question | Original grader | Reworded grader |
|---|---|---|
| Notes used, nothing against them (6 pages with notes) | 6 of 6 | 6 of 6 |
| Variety | 8 of 10 | 8 of 10 |
| Specific (per pick) | 23 of 30 | 23 of 30 |
| Stars within 1 | 7 of 10 (avg 3.1 vs Daniel 4.0) | 8 of 10 (avg 3.4 vs 4.0) |

The original grader marked picks "not specific" for made-up brands and wrong prices. The reword says to judge the idea only, and caps findability problems at one star. Specific stayed at 23 of 30, but the misses changed.

Daniel answered the "specific" question as "is this a good pick?". Read that way, the grader never calls a pick bad when Daniel called it good, but it calls 5 of his 6 rejected picks "okay" (fit 1) rather than bad (fit 0). It also gives full marks (fit 2) to only 18 of the 30 picks, where Daniel liked 24. So it is softer on clearly bad picks and harsher on great ones, and its scores bunch toward the middle. Use them to compare versions, not as an absolute measure.

The grader sits between Daniel (avg 4.0 on these pages) and real shoppers (avg 1.8 on the site so far), so it is not too harsh.

The V5 win holds under the reworded grader (both baselines and V5 regraded, out/g2/):

| | Baseline avg | V5 (route.ts) |
|---|---|---|
| Predicted stars | 3.25 | 3.42 |
| Notes pass | 90.5% | 94.7% |
| Specific | 75.4% | 84.3% |
| Real budget fit | 57.8% | 56.2% |

From here on, the reworded grader is the one to use. Old runs graded with the original wording are not comparable to new ones without a regrade (about $1.70 a run).

Spend so far: about $31 of the $45 approved.

## Notes that name several interests (12/22)

A shopper typed "Pets, Chickens" and got nine chicken gifts in three tries. `topics-cases.json` holds 16 searches with several typed interests and 8 with one interest or a limit; `topics.mjs` counts pages covering two or more. Three runs each, plus the 54 standard cases twice.

| Version | Pages covering 2+ topics | Verdict |
|---|---|---|
| Today | 37 of 48 | |
| V7: soft wording | 41 of 48 | Too weak, "Pets, Chickens" still failed |
| V8: fixed rank order, system prompt | 42 of 48 | V9 is better |
| V9: same rule, in the request | 44 of 48 | Drop: treats limits as interests (owns a Kindle -> Kindle; sober -> bitters) |
| V10: V9 plus "limits are not interests" | 43 of 48 | Drop: an e-reader for the Kindle owner in 2 of 6 tries, today 0 of 6 |
| V11: V9's rule, only when the note is a plain comma list | 38 of 39 (today 33 of 39) | Built into route.ts |

V11 was scored from the V9 and baseline runs, keeping the searches where the rule would be sent; the built version then got 24 of 26 in its own run (both misses were "mountain biking, reads the Bible"). On those 19 searches predicted stars go 3.45 -> 3.57 (difference 0.13 +/- 0.20, so no proven change), time is level at 8.1 s, no unsafe picks. All other searches keep today's prompt. The comma check was tightened after seeing "Dungeons and Dragons" match.
