/**
 * The reading levels grade 1 plays. The ids are the level table's (levels.json).
 * A source-game test checks those ids. Reading level is selected independently of math.
 */
export const READING_LEVELS = ["picture", "firstWords", "early", "reader"] as const;

export type ReadingLevel = (typeof READING_LEVELS)[number];

export function isReadingLevel(value: unknown): value is ReadingLevel {
  return typeof value === "string" && (READING_LEVELS as readonly string[]).includes(value);
}
