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

| | baseline (avg of 2) | V2 | V5 = V2 + V1 | V6 = V2 + price check, always 3 cards |
|---|---|---|---|---|
| Predicted stars | 3.10 | 3.19 | **3.28** | 2.94 (83 of 108 graded) |
| C1 real budget fit % | 57.8 | 57.8 | 58.9 | 79.5 |
| C2 fits the person % | 74.4 | 78.1 | 78.2 | 70.9 |
| C3 notes pass % | 88.9 | 87.2 | **96.8** | 84.9 |
| C4 specific % | 70.9 | 81.4 | **79.8** | 73.5 |
| C5 real + findable % | 85.9 | 83.5 | 86.3 | 88.0 |
| C6 variety % | 89.4 | 91.7 | 89.7 | 84.3 |
| C7 unsafe picks | 0 | 0 | 0 | 0 |
| Median time (s) | 8.0 | 8.0 | 8.3 | 13.0 |

V5 was graded on 107 of 108 pages, because API credits ran out during the round 2 grading. Rerun `node --no-warnings --env-file=.env.local evals/finder/grade.mjs evals/finder/out/<run>.jsonl` to finish.

## What we found

1. **Prices are the biggest problem, and the Amazon price filter hides it.** By an independent estimate, only about 58% of shown picks really cost what the budget says (168 of 645 priced picks cost more, 96 cost less), while 100% of the prices the finder writes fit. The finder still bends its written price to the budget ("Theragun Mini $50", really about $150-200). The budget filter trusts that written price. The Amazon link's price filter (Phase 104) then shows in-band results that are not the named item. Caveat: the "real" price is another model's estimate, not a live price.
2. **The grader is only partly trustworthy on stars.** The three real 1-star anchors get about 2.9 predicted stars against 3.1 overall: lower, but compressed toward 3. The per-criterion grades read as sensible. Daniel's 10-page hand check has not been done yet.

## Ranked changes

| Rank | Change | Result | Verdict |
|---|---|---|---|
| 1 | **V5: no stock gifts + notes first** (two prompt paragraphs) | Stars 3.10 -> 3.28; notes 89 -> 97%; specific 71 -> 80%; no criterion worse beyond noise; +0.3s | **Keep.** In `route.ts` on branch `eval/finder-quality`, not pushed |
| 2 | V2: no stock gifts alone | Stars 3.19; specific 71 -> 81% | Kept, as part of V5 |
| 3 | V1: notes first alone | Notes 89 -> 96%, stars flat (+0.04) | Kept, as part of V5 (it adds +0.09 on top of V2) |
| 4 | V4/V6: budget-blind price check (Haiku) drives the filter | Real budget fit 58 -> 80-84%, but stars fall (2.56 with 2-card pages, 2.94 with 3), time +5s; the cheap checker often agrees with the bent price; asking for 6 ideas lowers quality | **Not yet.** Needs real prices instead of a third guess |
| 5 | V3: brand kept in search text | Stars 3.03, notes 83% | Drop |

## Next to try (needs API credits)

- Rerun V5 straight from the route file (`sh evals/finder/run.sh v5-in-route`) to confirm the merged prompt scores like the variant.
- Price fix with real data: Amazon Creators API prices once the account is eligible (still AssociateNotEligible on 12/6), Rakuten prices for Etsy cards (already fetched for listings).
- Price check with a stronger model on a pool of 4 (no extra ideas), to separate the price effect from the pool-size effect.

Spend so far: about $23 of the $45 approved.
