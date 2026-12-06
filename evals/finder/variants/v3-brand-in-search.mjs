// V3: when the name has a brand, the search text keeps it, so the store shows that item.
export const description = "searchQuery keeps the brand when the name has one";
export function apply(P) {
  return {
    ...P,
    SYSTEM_PROMPT: P.SYSTEM_PROMPT + `

If a gift's name includes a brand, its searchQuery must include that brand too, or the store will show something else. If you are not sure the brand makes that exact item, drop the brand from the name as well and name the type of item.`,
  };
}
