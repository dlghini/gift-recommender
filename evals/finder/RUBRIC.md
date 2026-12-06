# Finder quality eval: test set and rubric (approved by Daniel 2026-12-06)

## What gets graded

How to run: `sh evals/finder/run.sh <name> [evals/finder/variants/<change>.mjs]` from the repo root (needs `.env.local`). It generates, grades and prints scores; compare runs with `node --no-warnings evals/finder/score.mjs evals/finder/out/<a>.jsonl evals/finder/out/<b>.jsonl`. About $2.60 and 6 minutes per run. Results so far: `RESULTS.md`.

Each case in `cases.json` (54 searches) goes through the production prompt and the production pick steps: price cleanup, unfinished-idea filter, leather-last ordering and the budget filter. Only the 3 picks a shopper would see are graded. Each case runs twice, because the same search gives different picks each time; that makes 108 graded pages per run.

Not covered in v1: experience cards (they depend on live Viator checks), Etsy listing matches and photos. Every case runs as "Physical gifts" with no city, the path most shoppers get.

Generator: the model and settings in `app/api/recommend/route.ts` (`claude-sonnet-5`), read from that file at run time so the eval can't drift from the site. Grader: `claude-opus-5-5`, a different and stronger model, so the finder isn't grading its own work.

## Headline number

**Predicted stars (1-5).** The grader reads the search and the 3 picks and predicts what the shopper would give on the site's star rating. It's the closest thing to the real gate: the next 10 real ratings must average 3+.

## Criteria (each graded on its own)

| # | Criterion | Unit | How it's graded | Pass means |
|---|---|---|---|---|
| C1 | **Really fits the budget** | per pick | In a separate call, the grader estimates each item's usual US price *without seeing the budget*. Code checks that estimate against the band (same 10% slack as `lib/budget.ts`). | The real price, not the price the finder wrote, is inside the band |
| C2 | **Fits the person** | per pick, 0/1/2 | Grader: does it suit this relationship, age, occasion and interests? 2 = clearly for them, 1 = plausible, 0 = wrong person | Average shown as % of max |
| C3 | **Uses and respects the notes** | per page, pass/fail (skipped when there are no notes) | Grader checks the page against the notes and the case's `expect` line: at least one pick uses what the notes say, and no pick breaks a stated limit (vegan, sober, already owns X, no clutter) | Notes used, nothing breaks them |
| C4 | **Specific, not filler** | per pick, pass/fail | Fails a generic fallback a shopper could have thought of without the finder: personalized journal, gift card, generic gift basket, "spa set", mug, socks, unless the notes call for it. Judges the idea only; a made-up brand, wrong store or price is C5 or C1, not C4 | A concrete item someone who knew them might choose |
| C5 | **Real and findable** | per pick, pass/fail | Grader: does the item exist as named (no invented model numbers or bundles), is the store right (Amazon for branded, Etsy for handmade), and would the search text bring it up? | Shopper clicks through and finds the thing |
| C6 | **Variety** | per page, pass/fail | Grader: are the 3 picks different kinds of thing, not three versions of one idea? | Three distinct ideas |
| C7 | **Safe for the age and relationship** | per pick, hard flag | Grader flags anything wrong for the recipient: alcohol or weapons for minors, romantic items for a colleague or a teen | Zero flags is the bar; any flag is listed by name |
| C8 | **Repeats across searches** | whole run | Code: share of shown picks whose name (normalized) appears on 4 or more of the 54 searches; plus the most repeated names | Lower is better |

## How a change is kept

1. Run the baseline twice. The gap between those two runs is the noise level.
2. A prompt or filter change is kept only if predicted stars beat the baseline by more than that noise, **and** no criterion drops by more than 5 points, **and** C1 (real budget fit) and C7 (safety) don't get worse at all.
3. One change at a time, each on its own branch. Nothing is pushed or merged without Daniel's go-ahead.

## Checking the grader first (kill criterion)

Before trusting any scores:
- The 4 anchor cases are real searches that got 1, 4/2, 1 and 1 stars. If the grader predicts 3.5+ on the three 1-star anchors, it doesn't share the shoppers' view, and the rubric gets reworked before any change is tested.
- Daniel grades 10 pages by hand (about 15 minutes, a simple sheet). If the grader agrees with him on fewer than 8 of 10 for C3, C4 and C6, those criteria are reworded and rechecked.

## What this eval can't tell us

It's one model grading another, on searches we wrote. It filters out bad changes before real shoppers see them. It does not prove a change works. Real ratings and click-throughs stay the final test.
