import type { RotationAction, RotationDoc, RotationJob } from "./model";
import type { SimResult } from "./simulate";

/*
  The notes of a rotation and the notes on its abilities, as they are shown: the icons of the
  abilities named in the text, and the abilities of the rotation that have a note, numbered.
*/

/** The name of an ability as it is looked up in `abilityIcons`. */
export const abilityKey = (name: string): string => name.trim().toLowerCase();

/**
 * The icon of each ability of the job by its name, in every language of the game texts: the notes
 * can be read in another language than they were written in. Two abilities with the same name (one
 * the game swaps in for the other) have the icon of the first.
 */
export function abilityIcons(job: RotationJob): Map<string, string> {
  const icons = new Map<string, string>();
  for (const action of job.actions) {
    for (const name of Object.values(action.name)) {
      const key = abilityKey(name);
      if (key && !icons.has(key)) {
        icons.set(key, action.icon);
      }
    }
  }
  return icons;
}

/** An ability of the rotation with a note. */
export interface AbilityNote {
  /** From 1, in the order the abilities are used. */
  number: number;
  /** The step's place in `SimResult.placed`. */
  index: number;
  action: RotationAction;
  text: string;
}

/**
 * The abilities with a note as they are used, once each: before the pull, in the opener and in the
 * first pass of the loop. One that cannot be used where it is placed is left out, as it is on the
 * opener's chart.
 */
export function abilityNotes(result: SimResult, doc: RotationDoc): AbilityNote[] {
  return result.placed
    .map((placed, index) => ({ placed, index, text: (placed.part === "prepull" ? doc.prepull : doc.steps)[placed.index]?.n || "" }))
    .filter(({ placed, text }) => !!text && placed.pass === 0 && !!placed.action && placed.ok && !placed.skipped)
    .sort((a, b) => a.placed.at - b.placed.at || a.index - b.index)
    .map(({ placed, index, text }, i) => ({ number: i + 1, index, action: placed.action, text }));
}
