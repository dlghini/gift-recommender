// Reads finished gifts out of the model's answer while it is still being written,
// so their store lookups can start before the last idea is done.

/** The text of every complete object inside the answer's "gifts" list, in order. */
export function finishedGifts(answer: string): string[] {
  const list = answer.indexOf("[");
  if (list < 0) return [];
  const found: string[] = [];
  let depth = 0;
  let start = 0;
  let quoted = false;
  for (let i = list + 1; i < answer.length; i++) {
    const c = answer[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{") {
      if (depth++ === 0) start = i;
    } else if (c === "}") {
      if (--depth === 0) found.push(answer.slice(start, i + 1));
    } else if (c === "]" && depth === 0) break;
  }
  return found;
}
