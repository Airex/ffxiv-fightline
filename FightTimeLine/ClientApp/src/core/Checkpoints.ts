import type { Holders } from "./Holders";
import type { IAbility, IPresenterData, TimeOffset } from "./Models";
import { startOffsetConst, Utils } from "./Utils";

/*
 * Checkpoints: the moments a fight restarts from, each at the end of a phase that has the switch.
 * At a checkpoint recasts are back, statuses end, everyone is at full HP and the game's own clock
 * starts again; Medicine alone keeps its recast. They cut the plan into parts, and this is the one
 * place that knows them: what reads the plan asks here which part a time is in.
 *
 * The plan itself keeps its times as the time since the pull, the running clock; the clock that
 * restarts is only how they are shown.
 */

/** A phase as far as its checkpoint goes. */
export interface CheckpointPhase {
  start: Date;
  end: Date;
  checkpoint?: boolean;
}

const NONE: readonly number[] = [];

/** A moment cut to the second, towards the pull, as saving the plan cuts it. */
const wholeSecond = (at: number): number => startOffsetConst + Math.trunc((at - startOffsetConst) / 1000) * 1000;

/** The checkpoints these phases make, in order and each once; one at or before the pull counts for nothing. */
export function checkpointTimes(phases: readonly CheckpointPhase[]): readonly number[] {
  const ends = phases
    .filter((p) => p.checkpoint)
    // a phase can be drawn from its end to its start
    .map((p) => wholeSecond(Math.max(p.start.valueOf(), p.end.valueOf())))
    .filter((at) => at > startOffsetConst);
  return ends.length ? Array.from(new Set(ends)).sort((a, b) => a - b) : NONE;
}

/** The checkpoints of the plan, in order: the ends of the phases with the switch, after the pull. */
export function checkpointsOf(holders: Partial<Pick<Holders, "bossDownTime">> | undefined): readonly number[] {
  return holders?.bossDownTime ? checkpointTimes(holders.bossDownTime.getAll()) : NONE;
}

/** The first checkpoint after `after`; undefined for none. */
export function nextCheckpoint(checkpoints: readonly number[], after: Date | number): number | undefined {
  const at = after.valueOf();
  return checkpoints.find((c) => c > at);
}

/** The last checkpoint at or before `at`; undefined in the part from the pull on. */
export function lastCheckpoint(checkpoints: readonly number[], at: Date | number): number | undefined {
  const time = at.valueOf();
  for (let i = checkpoints.length - 1; i >= 0; i--) {
    if (checkpoints[i] <= time) {
      return checkpoints[i];
    }
  }
  return undefined;
}

/** Where the part of the fight `at` is in starts: the last checkpoint at or before it, else the pull. */
export function partStart(checkpoints: readonly number[], at: Date | number): number {
  return lastCheckpoint(checkpoints, at) ?? startOffsetConst;
}

/** Whether no checkpoint is between the two times. A time at a checkpoint is in the part after it. */
export function samePart(checkpoints: readonly number[], a: Date | number, b: Date | number): boolean {
  return !checkpoints.length || partStart(checkpoints, a) === partStart(checkpoints, b);
}

/** The checkpoints that reset this ability: none for one that keeps its recast (Medicine). */
export function resetsOf(checkpoints: readonly number[], ability: IAbility | undefined): readonly number[] {
  return ability?.keepsRecastAtCheckpoint ? NONE : checkpoints;
}

/** The parts of the fight between two times, each with its last moment: the one before the next checkpoint. */
export function partsBetween(checkpoints: readonly number[], from: number, to: number): { from: number; to: number }[] {
  const parts: { from: number; to: number }[] = [];
  let start = from;
  for (const c of checkpoints) {
    if (c > start && c <= to) {
      parts.push({ from: start, to: c - 1 });
      start = c;
    }
  }
  parts.push({ from: start, to });
  return parts;
}

// ---- the clock

/** How the times of the plan are shown. */
export interface PlanClock {
  /** A time: since the last checkpoint at or before it, else since the pull. */
  at(time: Date | number): TimeOffset;
  /**
   * The end of something, as of a use or a phase, or when an ability is ready again. One that ends
   * at a checkpoint ends in the part before it: "06:13", not "00:00".
   */
  end(time: Date | number): TimeOffset;
  /** A time as the plan writes it, which is given back as it is where the clock did not restart. */
  offset(offset: string): string;
  /** For the hint beside a typed time: the time since the last checkpoint, undefined where the clock did not restart. */
  since(offset: string | null | undefined): TimeOffset | undefined;
}

const TIME = /^\s*-?\d+:\d{1,2}\s*$/;

/** The clock that starts again at each of these checkpoints. */
export function clockWith(checkpoints: readonly number[]): PlanClock {
  const from = (start: number, time: Date | number) =>
    Utils.formatTime(new Date(startOffsetConst + time.valueOf() - start));
  const since = (offset: string | null | undefined) => {
    if (!checkpoints.length || !TIME.test(offset ?? "")) {
      return undefined;
    }
    const time = Utils.getDateFromOffset(offset);
    const start = lastCheckpoint(checkpoints, time);
    return start === undefined ? undefined : from(start, time);
  };
  return {
    at: (time) => from(partStart(checkpoints, time), time),
    end: (time) => from(partStart(checkpoints, time.valueOf() - 1), time),
    offset: (offset) => since(offset) ?? offset,
    since,
  };
}

/** The time since the pull, as the plan keeps it. */
export const runningClock: PlanClock = clockWith(NONE);

/** The checkpoints the clock restarts at: none with View → Clock restarts at a checkpoint off. */
export function clockCheckpoints(
  presenter: Partial<Pick<IPresenterData, "view" | "checkpoints">> | undefined,
  // a view kept by an older version has no value for the option: it is on then, as by default
  checkpoints: readonly number[] = presenter?.checkpoints?.() ?? NONE
): readonly number[] {
  return presenter?.view?.checkpointClock === false ? NONE : checkpoints;
}

/** The clock the plan's times are shown by. */
export function planClock(presenter: Partial<Pick<IPresenterData, "view" | "checkpoints">> | undefined): PlanClock {
  const checkpoints = clockCheckpoints(presenter);
  return checkpoints.length ? clockWith(checkpoints) : runningClock;
}
