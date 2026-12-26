import { LATE_WEAVE, PrepullStep, RotationDoc, RotationJob, RotationSettings, RotationStep } from "./model";
import { cleanNotes, cleanStepNote, MAX_PREPULL, MAX_PREPULL_TIME, MAX_STEPS } from "./storage";

/*
  Changes to a rotation. Each returns a new rotation and leaves the one it was given alone,
  so the page can keep the old ones for undo.
*/

/** A step picked on the page: before the pull, or one of the opener and loop. */
export interface StepPick {
  part: "prepull" | "main";
  index: number;
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** A time before the pull, in tenths of a second. */
export function prepullTime(at: number): number {
  return Math.round(clamp(at, -MAX_PREPULL_TIME, 0) * 10) / 10;
}

/**
 * The step without its hold (`RotationStep.t`) and without its mark of the log (`RotationStep.log`):
 * it is the planner's step, played as early as it can and judged by the job's model.
 */
export function withoutHold<T extends RotationStep>(step: T): T {
  if (step.t === undefined && step.log === undefined) {
    return step;
  }
  const { t, log, ...rest } = step;
  return rest as T;
}

/** The step without its mark of the log (`RotationStep.log`): changed by the user, it is the planner's step. */
export function withoutLog<T extends RotationStep>(step: T): T {
  if (step.log === undefined) {
    return step;
  }
  const { log, ...rest } = step;
  return rest as T;
}

/**
 * Adds a step at `index` of the opener and loop. At the border between the two it joins the
 * loop when `intoLoop` is set, else the opener. A step added has no hold and is not the log's:
 * no log says when.
 */
export function insertStep(doc: RotationDoc, index: number, step: RotationStep, intoLoop = false): RotationDoc {
  if (doc.steps.length >= MAX_STEPS) {
    return doc;
  }
  const at = clamp(index, 0, doc.steps.length);
  const steps = doc.steps.slice();
  steps.splice(at, 0, withoutHold(step));
  const grows = at < doc.loopStart || (at === doc.loopStart && !intoLoop);
  return { ...doc, steps, loopStart: doc.loopStart + (grows ? 1 : 0) };
}

export function removeStep(doc: RotationDoc, index: number): RotationDoc {
  if (index < 0 || index >= doc.steps.length) {
    return doc;
  }
  const steps = doc.steps.slice();
  steps.splice(index, 1);
  return { ...doc, steps, loopStart: doc.loopStart - (index < doc.loopStart ? 1 : 0) };
}

/**
 * Moves the step at `from` so that it comes before what is at `to` now (`to` as for `insertStep`).
 * A step moved loses its hold and its mark of the log: it is no longer where the log had it.
 */
export function moveStep(doc: RotationDoc, from: number, to: number, intoLoop = false): RotationDoc {
  if (from < 0 || from >= doc.steps.length) {
    return doc;
  }
  const step = doc.steps[from];
  const without = removeStep(doc, from);
  return insertStep(without, to > from ? to - 1 : to, step, intoLoop);
}

/** The step at `index` of the opener and loop without its hold: the planner's step again. */
export function releaseHold(doc: RotationDoc, index: number): RotationDoc {
  if (!isHeld(doc.steps[index])) {
    return doc;
  }
  return { ...doc, steps: doc.steps.map((s, i) => (i === index ? withoutHold(s) : s)) };
}

/**
 * Every step of the opener and loop without its hold: the rotation plays as early as it can, in
 * the order it has, and the job's model judges every step. Steps before the pull have no hold and
 * stay as they are.
 */
export function releaseHolds(doc: RotationDoc): RotationDoc {
  return hasHolds(doc) ? { ...doc, steps: doc.steps.map(withoutHold) } : doc;
}

/** Some step of the opener and loop has a hold, or is the log's (held to the pull). */
export function hasHolds(doc: RotationDoc): boolean {
  return doc.steps.some(isHeld);
}

function isHeld(step: RotationStep | undefined): boolean {
  return !!step && (step.t !== undefined || step.log !== undefined);
}

export function addPrepull(doc: RotationDoc, step: RotationStep, at: number): RotationDoc {
  if (doc.prepull.length >= MAX_PREPULL) {
    return doc;
  }
  const added: PrepullStep = { ...withoutHold(step), at: prepullTime(at) };
  return { ...doc, prepull: [...doc.prepull, added] };
}

export function removePrepull(doc: RotationDoc, index: number): RotationDoc {
  return { ...doc, prepull: doc.prepull.filter((_, i) => i !== index) };
}

/** A step before the pull moved to `at`: it is the planner's step from then on, not the log's. */
export function setPrepullTime(doc: RotationDoc, index: number, at: number): RotationDoc {
  return { ...doc, prepull: doc.prepull.map((s, i) => (i === index ? { ...withoutLog(s), at: prepullTime(at) } : s)) };
}

export function removePick(doc: RotationDoc, pick: StepPick): RotationDoc {
  return pick.part === "prepull" ? removePrepull(doc, pick.index) : removeStep(doc, pick.index);
}

/** The loop starts at the step at `index`; at the end of the steps there is no loop. */
export function setLoopStart(doc: RotationDoc, index: number): RotationDoc {
  return { ...doc, loopStart: clamp(Math.round(index), 0, doc.steps.length) };
}

/**
 * Sets an option of a step; `isDefault` when the value is the option's default, which is not stored.
 * A step changed so is the planner's: it loses its mark of the log, and keeps its hold.
 */
export function setStepOption(doc: RotationDoc, pick: StepPick, key: string, value: boolean, isDefault: boolean): RotationDoc {
  const change = <T extends RotationStep>(step: T): T => {
    const options = { ...step.o };
    if (isDefault) {
      delete options[key];
    } else {
      options[key] = value;
    }
    const { o, ...rest } = withoutLog(step);
    return (Object.keys(options).length ? { ...rest, o: options } : rest) as T;
  };
  return pick.part === "prepull"
    ? { ...doc, prepull: doc.prepull.map((s, i) => (i === pick.index ? change(s) : s)) }
    : { ...doc, steps: doc.steps.map((s, i) => (i === pick.index ? change(s) : s)) };
}

/** The rotation with this text as its notes (Markdown); an empty one takes them away. */
export function setNotes(doc: RotationDoc, text: string): RotationDoc {
  const notes = cleanNotes(text);
  if (notes === (doc.notes ?? "")) {
    return doc;
  }
  const { notes: _before, ...rest } = doc;
  return notes ? { ...rest, notes } : rest;
}

/**
 * The rotation with this note on a step; an empty one takes it away. It says nothing about when the
 * step is used: a step of the log stays the log's.
 */
export function setStepNote(doc: RotationDoc, pick: StepPick, text: string): RotationDoc {
  const note = cleanStepNote(text);
  const step = pick.part === "prepull" ? doc.prepull[pick.index] : doc.steps[pick.index];
  if (!step || note === (step.n ?? "")) {
    return doc;
  }
  const change = <T extends RotationStep>(s: T): T => {
    const { n, ...rest } = s;
    return (note ? { ...rest, n: note } : rest) as T;
  };
  return pick.part === "prepull"
    ? { ...doc, prepull: doc.prepull.map((s, i) => (i === pick.index ? change(s) : s)) }
    : { ...doc, steps: doc.steps.map((s, i) => (i === pick.index ? change(s) : s)) };
}

/** Whether there is something to read about the rotation: its notes, or a note on one of its abilities. */
export function hasNotes(doc: RotationDoc): boolean {
  return !!doc.notes || doc.steps.some((s) => !!s.n) || doc.prepull.some((s) => !!s.n);
}

/**
 * The step at `index` of the opener and loop is the last ability before a GCD, in a gap between two:
 * the step after it is a GCD, and before it, past any other abilities, comes a GCD of the opener
 * and loop (not the start of the steps). After the loop's last step comes its first again; after
 * the last step of an opener without a loop comes nothing.
 */
export function lastBeforeGcd(doc: RotationDoc, job: RotationJob, index: number): boolean {
  const gcd = (step: RotationStep | undefined) => !!step && !!job.byId.get(step.a)?.gcd;
  const next = index + 1 < doc.steps.length ? index + 1 : doc.loopStart < doc.steps.length ? doc.loopStart : -1;
  if (next < 0 || next === index || !gcd(doc.steps[next])) {
    return false;
  }
  let before = index - 1;
  while (before >= 0 && !gcd(doc.steps[before])) {
    before--;
  }
  return before >= 0;
}

/**
 * The ability at `index` of the opener and loop woven late (`LATE_WEAVE`) when `late` is asked
 * and it is the last ability before a GCD (`lastBeforeGcd`: alone in its gap or the second of two),
 * without a hold and not the log's; else without the option, so no flag is left that would not
 * apply. A GCD, or a step already so, is left as it is, and so are the other abilities of the gap.
 */
export function withLateWeave(doc: RotationDoc, job: RotationJob, index: number, late: boolean): RotationDoc {
  const step = doc.steps[index];
  const action = step ? job.byId.get(step.a) : undefined;
  if (!action || action.gcd) {
    return doc;
  }
  const value = late && step.t === undefined && !step.log && lastBeforeGcd(doc, job, index);
  return (step.o?.[LATE_WEAVE] === true) === value ? doc : setStepOption(doc, { part: "main", index }, LATE_WEAVE, value, !value);
}

/**
 * Where a dragged action goes: before the pull at a time, or in front of the step at `index` of
 * the opener and loop (`intoLoop` as for `insertStep`). `wantsLate`: dropped in the right half of
 * the gap between two GCDs, which asks for a late weave (`withLateWeave`).
 */
export type StepDrop = { part: "prepull"; at: number } | { part: "main"; index: number; intoLoop: boolean; wantsLate?: boolean };

/**
 * The rotation after a drop of an action from the bar (`action`), or of a step of the rotation
 * (`from`), and the step it became, to select. A step of the opener and loop moved after the
 * pull goes where it is dropped, the ones after it closing up; one before the pull keeps its
 * options and its note. After the pull the last ability before a GCD is woven late when the drop asks for it,
 * early when not: with the move, one step to undo. A drop the rotation does not take (it is full)
 * gives the same rotation.
 */
export function dropOnto(
  doc: RotationDoc, job: RotationJob | null | undefined, from: "bar" | StepPick, action: { id: number } | null, drop: StepDrop,
): { doc: RotationDoc; select: StepPick } {
  const step: RotationStep = from === "bar" ? { a: action.id } : from.part === "prepull" ? withoutTime(doc.prepull[from.index]) : doc.steps[from.index];
  if (drop.part === "prepull") {
    if (from !== "bar" && from.part === "prepull") {
      return { doc: setPrepullTime(doc, from.index, drop.at), select: from };
    }
    const base = from === "bar" ? doc : removeStep(doc, from.index);
    return { doc: addPrepull(base, step, drop.at), select: { part: "prepull", index: base.prepull.length } };
  }
  let next: RotationDoc;
  let index = drop.index;
  if (from === "bar") {
    next = insertStep(doc, drop.index, step, drop.intoLoop);
  } else if (from.part === "prepull") {
    next = insertStep(removePrepull(doc, from.index), drop.index, step, drop.intoLoop);
  } else {
    index = drop.index > from.index ? drop.index - 1 : drop.index;
    next = moveStep(doc, from.index, drop.index, drop.intoLoop);
  }
  if (next !== doc && job) {
    next = withLateWeave(next, job, index, !!drop.wantsLate);
  }
  return { doc: next, select: { part: "main", index } };
}

/** A step before the pull as one of the opener and loop, which has no time. */
function withoutTime(step: PrepullStep): RotationStep {
  const { at, ...rest } = step;
  return rest;
}

export type RotationPart = "prepull" | "opener" | "loop" | "all";

/** Empties a part of the rotation. */
export function clearPart(doc: RotationDoc, part: RotationPart): RotationDoc {
  switch (part) {
    case "prepull":
      return { ...doc, prepull: [] };
    case "opener":
      return { ...doc, steps: doc.steps.slice(doc.loopStart), loopStart: 0 };
    case "loop":
      return { ...doc, steps: doc.steps.slice(0, doc.loopStart) };
    default:
      return { ...doc, prepull: [], steps: [], loopStart: 0 };
  }
}

export function setSettings(doc: RotationDoc, change: Partial<RotationSettings>): RotationDoc {
  return { ...doc, settings: { ...doc.settings, ...change } };
}

/** What was done to a rotation, to take back and do again. */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];

  constructor(private readonly limit = 200) {}

  get canUndo(): boolean {
    return this.past.length > 0;
  }

  get canRedo(): boolean {
    return this.future.length > 0;
  }

  /** Call with the value that is about to be replaced. */
  record(before: T): void {
    this.past.push(before);
    if (this.past.length > this.limit) {
      this.past.shift();
    }
    this.future = [];
  }

  /** The value before `current`, or `current` when there is none. */
  undo(current: T): T {
    if (!this.past.length) {
      return current;
    }
    this.future.push(current);
    return this.past.pop();
  }

  redo(current: T): T {
    if (!this.future.length) {
      return current;
    }
    this.past.push(current);
    return this.future.pop();
  }

  clear(): void {
    this.past = [];
    this.future = [];
  }
}
