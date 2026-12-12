import { attackKey, definitionOf } from "./AttackLibrary";
import { LAST_SECOND, offsetOf, secondsOf } from "./AttackSequences";
import { IBossAbility } from "./Models";

/**
 * Repeating boss attacks: the attacks picked are added again later in the fight, keeping the
 * time between them. A loop of the fight is entered once and repeated.
 */

/** How the attacks are repeated. Times are whole seconds. */
export type RepeatRule =
  /** `count` more runs, each `interval` after the start of the one before. */
  | { kind: "every"; interval: number; count: number }
  /** One more run, with its first attack at `time` from the pull. */
  | { kind: "at"; time: number };

/** How much one repeat may add: far more than a fight has, few enough to undo with ease. */
export const REPEAT_LIMITS = { count: 50, attacks: 500 } as const;

export interface RepeatResult {
  /** The attacks to add, in the order of their time. */
  attacks: IBossAbility[];
  /** When each run that adds something starts, in seconds from the pull. */
  starts: number[];
  /** How many attacks would come after the end of the timeline and are left out. */
  dropped: number;
  /** How many attacks the plan has already, the same attack in the same second, and are not added again. */
  existing: number;
}

export type RepeatProblem =
  | "intervalRequired"
  | "countRequired"
  | "tooManyRuns"
  | "timeRequired"
  | "sameTime"
  | "tooManyAttacks"
  | "nothingFits"
  | "allThere";

const sorted = (attacks: readonly IBossAbility[]): { at: number; attack: IBossAbility }[] =>
  attacks.map((attack) => ({ at: secondsOf(attack.offset), attack })).sort((a, b) => a.at - b.at);

/** From the first of the attacks to the last, in seconds. */
export function spanOf(attacks: readonly IBossAbility[]): number {
  const times = sorted(attacks);
  return times.length ? times[times.length - 1].at - times[0].at : 0;
}

/** When the runs start, in seconds from the pull, wherever that is. */
function startsOf(first: number, rule: RepeatRule): number[] {
  if (rule.kind === "at") {
    return [rule.time];
  }
  const result: number[] = [];
  for (let i = 1; i <= rule.count; i++) {
    result.push(first + rule.interval * i);
  }
  return result;
}

/**
 * What is wrong with the rule for these attacks; null when nothing is.
 * @param others the plan's attacks that are not picked
 */
export function repeatProblem(
  attacks: readonly IBossAbility[],
  rule: RepeatRule,
  others: readonly IBossAbility[] = []
): RepeatProblem | null {
  if (rule.kind === "every") {
    if (!Number.isInteger(rule.interval) || rule.interval < 1) {
      return "intervalRequired";
    }
    if (!Number.isInteger(rule.count) || rule.count < 1) {
      return "countRequired";
    }
    if (rule.count > REPEAT_LIMITS.count) {
      return "tooManyRuns";
    }
  } else {
    if (!Number.isInteger(rule.time) || rule.time < 0 || rule.time > LAST_SECOND) {
      return "timeRequired";
    }
    const times = sorted(attacks);
    if (times.length && times[0].at === rule.time) {
      return "sameTime";
    }
  }
  const result = repeatOf(attacks, rule, others);
  if (!result.attacks.length) {
    return result.existing ? "allThere" : "nothingFits";
  }
  return result.attacks.length > REPEAT_LIMITS.attacks ? "tooManyAttacks" : null;
}

/**
 * The attacks the rule adds: each run is the attacks picked, as far from the start of the run
 * as they are from the first one picked. An attack is added as another one of it starts (see
 * definitionOf): with its name, damage type, hit, tags, raw damage, colour and description,
 * without its FFLogs sync rule and what FFLogs recorded of it. What would come after the end
 * of the timeline is left out, and so is what the plan has already: the same attack in the
 * same second, as when a loop is repeated over the part of it that was entered before.
 *
 * @param others the plan's attacks that are not picked
 */
export function repeatOf(
  attacks: readonly IBossAbility[],
  rule: RepeatRule,
  others: readonly IBossAbility[] = []
): RepeatResult {
  const picked = sorted(attacks.filter((a) => (a.name || "").trim()));
  const result: RepeatResult = { attacks: [], starts: [], dropped: 0, existing: 0 };
  if (!picked.length) {
    return result;
  }
  const place = (at: number, attack: IBossAbility) => at + "|" + attackKey(attack);
  const taken = new Set([...sorted(others), ...picked].map((p) => place(p.at, p.attack)));
  const first = picked[0].at;
  startsOf(first, rule).forEach((start) => {
    let added = 0;
    picked.forEach((p) => {
      const at = start + (p.at - first);
      if (at < 0 || at > LAST_SECOND) {
        result.dropped++;
        return;
      }
      if (taken.has(place(at, p.attack))) {
        result.existing++;
        return;
      }
      taken.add(place(at, p.attack));
      result.attacks.push({ ...definitionOf(p.attack), offset: offsetOf(at) } as IBossAbility);
      added++;
    });
    if (added) {
      result.starts.push(start);
    }
  });
  return result;
}

/**
 * The rule the dialog starts with. The time between runs is read from the plan where it can
 * be: the first attack picked has come before (or comes again later), and what is picked fits
 * in that time. Otherwise the runs follow each other with 10 seconds between them, and a
 * single attack comes again after 30 seconds. It suggests as many runs as it takes to add
 * something: where the plan has the next runs already, the first run that is new.
 *
 * @param others the plan's attacks that are not picked
 * @returns the rule, and whether its time between runs was read from the plan
 */
export function suggestRepeat(
  picked: readonly IBossAbility[],
  others: readonly IBossAbility[]
): { kind: "every"; interval: number; count: number; fromPlan: boolean } {
  const times = sorted(picked);
  if (!times.length) {
    return { kind: "every", interval: 30, count: 1, fromPlan: false };
  }
  const first = times[0];
  const span = times[times.length - 1].at - first.at;
  const key = attackKey(first.attack);
  const same = sorted(others.filter((a) => attackKey(a) === key));
  const before = same.filter((o) => o.at < first.at).pop();
  const after = same.find((o) => o.at > first.at + span);
  const seen = before ? first.at - before.at : after ? after.at - first.at : 0;
  const fallback = span ? Math.ceil((span + 10) / 5) * 5 : 30;
  const interval = seen > span ? seen : fallback;
  let count = 1;
  for (let runs = 1; runs <= REPEAT_LIMITS.count && first.at + interval * runs <= LAST_SECOND; runs++) {
    if (repeatOf(picked, { kind: "every", interval, count: runs }, others).attacks.length) {
      count = runs;
      break;
    }
  }
  return { kind: "every", interval, count, fromPlan: seen > span };
}

/**
 * Reads a length of time as it is typed: minutes and seconds ("1:10", "1.10") or seconds
 * ("70"). Null when it is neither.
 */
export function parseSeconds(text: string): number | null {
  const value = (text || "").trim();
  const parts = /^(\d{1,2})[:.](\d{1,2})$/.exec(value);
  if (parts) {
    return +parts[2] > 59 ? null : +parts[1] * 60 + +parts[2];
  }
  return /^\d{1,4}$/.test(value) ? +value : null;
}

/** A length of time as it is shown: "1:10". */
export function formatSeconds(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
