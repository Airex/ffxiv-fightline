/*
 * The notes of a plan: one page of free text for everyone who opens it, kept with the plan as
 * `note`. The text is Markdown; how it is drawn is in components/planNotes.
 */

/** The most characters the notes have. */
export const PLAN_NOTE_MAX = 10_000;

/**
 * The notes from a saved plan, a command or a text field, which can be another person's: "" for
 * none (what is no text, and a text of spaces only), and at most PLAN_NOTE_MAX characters.
 */
export function readPlanNote(value: unknown): string {
  if (typeof value !== "string" || !value.trim()) {
    return "";
  }
  // a character of two halves (an emoji) is not cut in the middle
  return value.length > PLAN_NOTE_MAX ? value.slice(0, PLAN_NOTE_MAX).replace(/[\uD800-\uDBFF]$/, "") : value;
}
