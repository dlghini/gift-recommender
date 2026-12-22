export const RELATIONSHIPS = [
  "Husband",
  "Wife",
  "Boyfriend",
  "Girlfriend",
  "Partner",
  "Mother",
  "Father",
  "Brother",
  "Sister",
  "Son",
  "Daughter",
  "Grandparent",
  "Grandchild",
  "Friend",
  "Other",
] as const;

/** The choices for a profile, keeping a word it was saved with that is no longer offered ("Child"). */
export function relationshipOptions(current: string): string[] {
  return !current || (RELATIONSHIPS as readonly string[]).includes(current) ? [...RELATIONSHIPS] : [current, ...RELATIONSHIPS];
}

export type Relationship = (typeof RELATIONSHIPS)[number];

/** Relationship values whose partner-type profile also collects an anniversary date. */
export const PARTNER_RELATIONSHIPS: string[] = ["Husband", "Wife", "Boyfriend", "Girlfriend", "Partner"];

const RELATIONSHIP_EMOJI: Record<string, string> = {
  Husband: "🤵",
  Wife: "👰",
  Boyfriend: "💑",
  Girlfriend: "💑",
  Partner: "💞",
  Mother: "👩",
  Father: "👨",
  Brother: "🧑",
  Sister: "👧",
  Son: "👦",
  Daughter: "👧",
  Child: "🧒",
  Grandparent: "🧓",
  Grandchild: "🧒",
  Friend: "🙂",
  Other: "⭐",
};

export function pickRelationshipEmoji(relationship: string): string {
  return RELATIONSHIP_EMOJI[relationship] ?? "⭐";
}
