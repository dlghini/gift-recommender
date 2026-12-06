// Loads the finder's prompt code straight out of app/api/recommend/route.ts (the block between
// "eval:begin" and "eval:end"), so offline runs use exactly what the site sends.
// Optional: pass a variant file to override pieces (see evals/finder/variants/).
import fs from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { PHOTO_TYPES, PHOTO_TYPE_KEYS } from "../../lib/gift-photos.ts";
import { ACTIVITIES, ACTIVITY_KEYS } from "../../lib/experiences/activities.ts";
import { fitsBudget, budgetMiss } from "../../lib/budget.ts";

export function loadRoutePrompt(routePath = "app/api/recommend/route.ts") {
  const src = fs.readFileSync(routePath, "utf8");
  const start = src.indexOf("// --- eval:begin ---");
  const end = src.indexOf("// --- eval:end ---");
  if (start < 0 || end < 0) throw new Error(`eval:begin/eval:end markers not found in ${routePath}`);
  const js = stripTypeScriptTypes(src.slice(start, end));
  const names = [
    "CANDIDATE_POOL_SIZE", "SHOWN_COUNT", "MIN_SHOWN", "SYSTEM_PROMPT", "GIFT_SCHEMA", "MIXES",
    "BUDGET_LABELS", "BUDGET_RULES", "pickProducts", "buildUserMessage", "tooThin",
  ];
  const defs = new Function(
    "PHOTO_TYPES", "PHOTO_TYPE_KEYS", "ACTIVITIES", "ACTIVITY_KEYS", "fitsBudget", "budgetMiss",
    `${js}\nreturn { ${names.join(", ")} };`
  )(PHOTO_TYPES, PHOTO_TYPE_KEYS, ACTIVITIES, ACTIVITY_KEYS, fitsBudget, budgetMiss);

  // The finder call's settings, read from the askForIdeas call in the same file.
  const callAt = src.indexOf("const askForIdeas");
  if (callAt < 0) throw new Error("askForIdeas not found in route.ts");
  const call = src.slice(callAt, src.indexOf("messages:", callAt));
  const model = /model:\s*"([^"]+)"/.exec(call)?.[1];
  const maxTokens = Number(/max_tokens:\s*(\d+)/.exec(call)?.[1]);
  const effort = /effort:\s*"([^"]+)"/.exec(call)?.[1];
  if (!model || !maxTokens || !effort) throw new Error("model settings not found in route.ts");
  return { ...defs, model, maxTokens, effort };
}
