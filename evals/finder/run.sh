#!/bin/sh
# One full eval run: generate picks for every test case (twice each), grade them, print the scores.
#   sh evals/finder/run.sh baseline-1                         # the site as it is
#   sh evals/finder/run.sh v1-try-1 evals/finder/variants/x.mjs   # a proposed change
# Safe to rerun with the same name: finished work is kept and only the rest is done
# (e.g. after API credits run out). Raw output goes to evals/finder/out/ (not committed).
set -e
NAME="$1"; VARIANT="$2"
[ -z "$NAME" ] && { echo "usage: sh evals/finder/run.sh <name> [variant.mjs]"; exit 1; }
OUT="evals/finder/out/$NAME.jsonl"
node --no-warnings --env-file=.env.local scripts/study/run.mjs --cases evals/finder/cases.json --repeats 2 --out "$OUT" ${VARIANT:+--variant "$VARIANT"}
node --no-warnings --env-file=.env.local evals/finder/grade.mjs "$OUT"
node --no-warnings evals/finder/score.mjs "$OUT"
