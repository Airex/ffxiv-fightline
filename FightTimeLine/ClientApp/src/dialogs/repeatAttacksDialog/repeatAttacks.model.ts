import {
  formatSeconds,
  parseSeconds,
  repeatOf,
  repeatProblem,
  RepeatProblem,
  RepeatRule,
  REPEAT_LIMITS,
  spanOf,
  suggestRepeat,
} from "../../core/AttackRepeat";
import { offsetOf, secondsOf } from "../../core/AttackSequences";
import type { PlanClock } from "../../core/Checkpoints";
import { IBossAbility } from "../../core/Models";

/** What the dialog that repeats boss attacks is opened with. */
export interface RepeatAttacksData {
  /** The attacks to repeat. */
  attacks: IBossAbility[];
  /** The plan's other attacks: the time between runs is suggested from them. */
  others: IBossAbility[];
  /** The time since the checkpoint before the typed one, shown beside it; undefined without one. */
  sinceCheckpoint?: PlanClock["since"];
}

/** What it closes with: how to repeat them. Nothing when it was dismissed. */
export type RepeatAttacksResult = RepeatRule;

/** What is typed in the dialog. */
export interface RepeatForm {
  kind: RepeatRule["kind"];
  /** From the start of one run to the start of the next, as typed: "1:10" or "70". */
  interval: string;
  count: number | null;
  /** Where the one run starts, as typed. */
  time: string;
}

/** What the dialog starts with, and whether its time between runs was read from the plan. */
export function startForm(data: RepeatAttacksData): { form: RepeatForm; fromPlan: boolean } {
  const suggested = suggestRepeat(data.attacks, data.others);
  const first = Math.min(...data.attacks.map((a) => secondsOf(a.offset)));
  return {
    form: {
      kind: "every",
      interval: formatSeconds(suggested.interval),
      count: suggested.count,
      // where the first run that is new would start
      time: offsetOf(first + suggested.interval * suggested.count),
    },
    fromPlan: suggested.fromPlan,
  };
}

/** The rule that is typed; null where a time is not one. */
export function ruleOf(form: RepeatForm): RepeatRule | null {
  if (form.kind === "at") {
    const time = parseSeconds(form.time);
    return time === null ? null : { kind: "at", time };
  }
  const interval = parseSeconds(form.interval);
  return interval === null ? null : { kind: "every", interval, count: Math.round(+form.count) || 0 };
}

/** Beside a typed time of the one run that is after a checkpoint: the time since it. */
export function sinceOf(form: RepeatForm, data: RepeatAttacksData): string | undefined {
  const time = parseSeconds(form.time);
  return time === null ? undefined : data.sinceCheckpoint?.(offsetOf(time));
}

/** What stops the repeat as it is typed; null when it can be done. */
export function formProblem(form: RepeatForm, data: RepeatAttacksData): RepeatProblem | null {
  const rule = ruleOf(form);
  if (!rule) {
    return form.kind === "at" ? "timeRequired" : "intervalRequired";
  }
  return repeatProblem(data.attacks, rule, data.others);
}

/** What the repeat adds, for the dialog to say before it is done. */
export interface RepeatPreview {
  /** How many attacks are added. */
  attacks: number;
  /** How many runs add something. */
  runs: number;
  /** When the first runs start, as times of the plan. */
  starts: string[];
  /** How many more runs there are than `starts` lists. */
  more: number;
  /** How many attacks would come after the end of the timeline and are left out. */
  dropped: number;
  /** How many the plan has already at that time and are not added again. */
  existing: number;
}

/** How many starts the preview lists. */
export const PREVIEW_STARTS = 6;

export function previewOf(form: RepeatForm, data: RepeatAttacksData): RepeatPreview | null {
  const rule = ruleOf(form);
  if (!rule || formProblem(form, data)) {
    return null;
  }
  const result = repeatOf(data.attacks, rule, data.others);
  return {
    attacks: result.attacks.length,
    runs: result.starts.length,
    starts: result.starts.slice(0, PREVIEW_STARTS).map(offsetOf),
    more: Math.max(0, result.starts.length - PREVIEW_STARTS),
    dropped: result.dropped,
    existing: result.existing,
  };
}

/** What the dialog says of the attacks it repeats. */
export function subjectOf(attacks: readonly IBossAbility[]): { count: number; name: string; from: string; to: string; span: string } {
  const sorted = attacks.slice().sort((a, b) => secondsOf(a.offset) - secondsOf(b.offset));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  return {
    count: sorted.length,
    name: first?.name || "",
    from: first ? offsetOf(secondsOf(first.offset)) : "",
    to: last ? offsetOf(secondsOf(last.offset)) : "",
    span: formatSeconds(spanOf(attacks)),
  };
}

export const MAX_RUNS = REPEAT_LIMITS.count;
export const MAX_ATTACKS = REPEAT_LIMITS.attacks;
