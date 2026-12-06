// Round 2: V2 (no stock gifts, kept) + V1 (notes first).
import * as v1 from "./v1-notes-first.mjs";
import * as v2 from "./v2-no-default-gifts.mjs";
export const description = "V2 + V1";
export const apply = (P) => v1.apply(v2.apply(P));
