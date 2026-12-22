// V9 treated limits as interests: "already has a Kindle" got a Kindle, "sober" got a mocktail kit with bitters.
// Same rule, but only for things the person enjoys.
export const description = "V9, with limits, things owned and life situations excluded";
export const RULE = "If the additional context names two or more separate things this person enjoys, gift 1 must serve one of them and gift 2 must serve a different one. When one is broad and another is narrow, a gift for the narrow one does not count for the broad one: choose something outside the narrow one. Something they avoid, already own or no longer do is a limit, not an interest: never pick a gift around it. If only one interest is named, ignore this paragraph.";
export const apply = (P) => ({
  ...P,
  buildUserMessage: (input, mix) => P.buildUserMessage(input, mix) + (input.freetext ? `\n\n${RULE}` : ""),
});
