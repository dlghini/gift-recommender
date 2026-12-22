// V7 was too soft (the "Pets, Chickens" search still came back all chickens). This one fixes the rank order.
export const description = "second pick must serve a different typed topic (system prompt)";
export const RULE = "If the additional context names two or more separate interests, gift 1 must serve one of them and gift 2 must serve a different one. When one is broad and another is narrow, a gift for the narrow one does not count for the broad one: choose something outside the narrow one.";
export const apply = (P) => ({ ...P, SYSTEM_PROMPT: `${P.SYSTEM_PROMPT}\n\n${RULE}` });
