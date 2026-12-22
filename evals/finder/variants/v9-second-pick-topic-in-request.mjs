// Same rule as V8, sent with the request (only when the shopper typed something) instead of the system prompt.
import { RULE } from "./v8-second-pick-topic.mjs";
export const description = "second pick must serve a different typed topic (user message)";
export const apply = (P) => ({
  ...P,
  buildUserMessage: (input, mix) => P.buildUserMessage(input, mix) + (input.freetext ? `\n\n${RULE}` : ""),
});
