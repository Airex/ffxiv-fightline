import { startOffsetConst } from "./Utils";

/*
 * Following the boss's timeline: the same attack comes earlier or later from pull to pull, as the
 * party pushes a phase or an add phase takes longer. Before a pull is compared with the plan, its
 * times are moved onto the plan's timeline, with the boss's casts, which both have, as anchors.
 *
 * Known limits:
 * - A jump of minutes held by a handful of casts is not taken: a pull that skips 228 s and ends
 *   five casts later is compared unshifted there.
 * - A very short pull, of a few casts, can still get one false stretch.
 */

/**
 * The boss's casts of a pull, kept small for the browser's storage: [index of the name, ms from the
 * pull], cut to whole seconds as the party's casts and the plan's attacks are.
 */
export interface BossCasts {
  names: string[];
  casts: [number, number][];
}

/** A cast of the boss, in the plan or in the pull: what the two are matched by. */
export interface BossAnchor {
  name: string;
  /** When, as a time of the plan (as PullCast.at). */
  at: number;
}

/** Why a pull is not aligned: a side has no casts of the boss, or too few could be matched. */
export type NotAlignedReason = "noPlanCasts" | "noPullCasts" | "noMatch";

/** A part of the pull that has one offset against the plan. */
export interface PullStretch {
  /** Its first anchor's time in the pull. */
  begins: number;
  /** From this time of the pull on, times are moved by its shift: half way from the stretch before. */
  cut: number;
  /** Pull time minus plan time, in ms: below 0 the pull is ahead of the plan, above 0 behind. */
  shift: number;
  /** How many casts of the boss hold it. */
  anchors: number;
}

export interface PullAlignment {
  aligned: boolean;
  /** Set when not aligned. */
  reason?: NotAlignedReason;
  /** By time; none when not aligned. */
  stretches: PullStretch[];
  /** How many of the plan's anchors were paired with one of the pull, of how many. */
  matched: number;
  planAnchors: number;
  /** The times of the plan, without their ends, that the pull has no counterpart for. */
  skipped: { from: number; to: number }[];
  /** The checkpoint of the plan the pull begins at: the first of `skipped` is then the plan before it. */
  startsAt?: number;
}

/** Offsets this close are one stretch. */
const SAME_SHIFT_MS = 2000;
/** Fewer anchors in a row are noise: an attack moved by hand, or a name matched with another cast of it. */
const MIN_ANCHORS = 3;
/** The least a jump from one offset to another costs a chain of anchors, in anchors. */
const MIN_JUMP_COST = 3;
/** ...and a jump costs one anchor for each of these, when that is more. */
const JUMP_COST_MS = 20000;
/** A pull may begin this far from the plan for nothing; further away counts as a jump. */
const FREE_START_MS = 15000;
/** The stretches hold at least this share of the casts of the side that has fewer: else it is another fight. */
const MIN_HELD_SHARE = 0.25;
/** From here on a shift is told to the user; a smaller one is applied all the same. */
export const TOLD_SHIFT_MS = 2000;

/** Packs the boss's casts, given in ms from the pull. */
export function packBossCasts(casts: readonly { name: string; ms: number }[]): BossCasts {
  const index = new Map<string, number>();
  const packed = casts.map(({ name, ms }): [number, number] => {
    if (!index.has(name)) {
      index.set(name, index.size);
    }
    return [index.get(name), ms];
  });
  return { names: Array.from(index.keys()), casts: packed };
}

/** The anchors of a pull, by time. */
export function pullAnchors(casts: BossCasts | undefined): BossAnchor[] {
  return (casts?.casts ?? [])
    .map(([name, ms]) => ({ name: casts.names[name], at: startOffsetConst + ms }))
    .sort((a, b) => a.at - b.at);
}

/** What a chain pays for a change of the offset by this much: in pairs, as each pair counts 1. */
function jumpCost(change: number): number {
  const cost = change / JUMP_COST_MS;
  return cost > MIN_JUMP_COST ? cost : MIN_JUMP_COST;
}

/**
 * Pairs the anchors as the best chain of casts of one name that goes forward in the plan and in
 * the pull: each pair counts 1, and a change of the offset has to be paid for. So a jump is taken
 * only where enough casts hold it, and the last casts of a wipe do not leap far ahead in the plan
 * for one more match. Of chains as good, the one found first. A pull may begin at the plan's 0:00
 * or at one of its checkpoints for nothing.
 */
function pairAnchors(
  plan: readonly BossAnchor[],
  pull: readonly BossAnchor[],
  checkpoints: readonly number[]
): { pullAt: number; offset: number }[] {
  const byName = new Map<string, number[]>();
  plan.forEach((cast, i) => {
    const same = byName.get(cast.name);
    if (same) {
      same.push(i);
    } else {
      byName.set(cast.name, [i]);
    }
  });
  // the candidates are every pair of one name, by the pull's cast, then by the plan's. In arrays of
  // numbers: each is held against all before it, tens of millions of times for a long fight
  const candidates = pull.flatMap((cast, inPull) =>
    (byName.get(cast.name) ?? []).map((inPlan) => ({ inPlan, inPull }))
  );
  const inPlan = Int32Array.from(candidates, (c) => c.inPlan);
  const inPull = Int32Array.from(candidates, (c) => c.inPull);
  const offset = Float64Array.from(candidates, (c) => pull[c.inPull].at - plan[c.inPlan].at);
  // of the best chain that ends with each candidate: its score, and the candidate before (-1: it begins there)
  const score = new Float64Array(candidates.length);
  const before = new Int32Array(candidates.length).fill(-1);
  let best = -1;
  for (let k = 0; k < candidates.length; k++) {
    const own = offset[k];
    const fromZero = own < 0 ? -own : own;
    const free = fromZero <= FREE_START_MS || startCheckpoint(checkpoints, own) !== undefined;
    let top = 1 - (free ? 0 : jumpCost(fromZero));
    for (let q = 0; q < k; q++) {
      const total = score[q] + 1;
      // no chain gains more by this candidate than the 1 it counts
      if (total <= top || inPlan[q] >= inPlan[k] || inPull[q] >= inPull[k]) {
        continue;
      }
      const change = offset[q] < own ? own - offset[q] : offset[q] - own;
      const paid = change > SAME_SHIFT_MS ? total - jumpCost(change) : total;
      if (paid > top) {
        top = paid;
        before[k] = q;
      }
    }
    score[k] = top;
    if (best < 0 || top > score[best]) {
      best = k;
    }
  }
  const pairs: { pullAt: number; offset: number }[] = [];
  for (let k = best; k >= 0; k = before[k]) {
    pairs.push({ pullAt: pull[inPull[k]].at, offset: offset[k] });
  }
  return pairs.reverse();
}

/** The checkpoint a pull with this shift begins at; undefined when its 0:00 is near none of them. */
function startCheckpoint(checkpoints: readonly number[], shift: number): number | undefined {
  const begins = startOffsetConst - shift;
  return checkpoints.find((c) => Math.abs(begins - c) <= FREE_START_MS);
}

/** The middle value; of an even number, the upper one of the two in the middle. */
function median(values: readonly number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
}

interface Run {
  first: number;
  last: number;
  offsets: number[];
}

/** The runs of pairs with about one offset, without the noise, neighbours of about one shift as one. */
function findRuns(pairs: readonly { pullAt: number; offset: number }[]): Run[] {
  const runs: Run[] = [];
  for (const p of pairs) {
    const run = runs[runs.length - 1];
    if (run && Math.abs(p.offset - median(run.offsets)) <= SAME_SHIFT_MS) {
      run.offsets.push(p.offset);
      run.last = p.pullAt;
    } else {
      runs.push({ first: p.pullAt, last: p.pullAt, offsets: [p.offset] });
    }
  }
  const merged: Run[] = [];
  for (const run of runs.filter((r) => r.offsets.length >= MIN_ANCHORS)) {
    merged.push(run);
    // joining two moves their median, which may bring them to the one before as well
    while (merged.length > 1) {
      const [a, b] = merged.slice(-2);
      if (Math.abs(median(a.offsets) - median(b.offsets)) > SAME_SHIFT_MS) {
        break;
      }
      merged.splice(-2, 2, { first: a.first, last: b.last, offsets: [...a.offsets, ...b.offsets] });
    }
  }
  return merged;
}

/**
 * Finds how the pull runs against the plan, from the boss's casts of each, both by time.
 * @param checkpoints the plan's checkpoints: the pull may begin at one, and has then skipped the plan before it
 */
export function alignPull(
  plan: readonly BossAnchor[],
  pull: readonly BossAnchor[],
  checkpoints: readonly number[] = []
): PullAlignment {
  const pairs = pairAnchors(plan, pull, checkpoints);
  const found = findRuns(pairs);
  const held = found.reduce((sum, run) => sum + run.offsets.length, 0);
  const runs = held >= MIN_HELD_SHARE * Math.min(plan.length, pull.length) ? found : [];
  const stretches = runs.map((run, i): PullStretch => ({
    begins: run.first,
    cut: i === 0 ? Number.NEGATIVE_INFINITY : (runs[i - 1].last + run.first) / 2,
    shift: median(run.offsets),
    anchors: run.offsets.length,
  }));
  const skipped = stretches
    .slice(1)
    .map((s, i) => ({ from: s.cut - stretches[i].shift, to: s.cut - s.shift }))
    // the pull got further ahead there; where it fell behind, nothing is left out
    .filter((gap) => gap.to > gap.from);
  // a pull within the free start of the plan's own 0:00 begins there, however early the checkpoint is
  const first = stretches[0]?.shift;
  const startsAt =
    first === undefined || Math.abs(first) <= FREE_START_MS ? undefined : startCheckpoint(checkpoints, first);
  if (startsAt !== undefined) {
    skipped.unshift({ from: Number.NEGATIVE_INFINITY, to: startsAt });
  }
  const reason: NotAlignedReason | undefined = stretches.length
    ? undefined
    : !plan.length
      ? "noPlanCasts"
      : !pull.length
        ? "noPullCasts"
        : "noMatch";
  return {
    aligned: !reason,
    ...(reason ? { reason } : {}),
    stretches,
    matched: pairs.length,
    planAnchors: plan.length,
    skipped,
    ...(startsAt !== undefined ? { startsAt } : {}),
  };
}

/**
 * The alignment of each pull as last worked out, with the plan's anchors it is for. Kept by the
 * pull's own casts object, weakly: it goes with the pull when its comparison closes.
 */
const lastAlignments = new WeakMap<
  BossCasts,
  { plan: readonly BossAnchor[]; checkpoints: readonly number[]; alignment: PullAlignment }
>();

/**
 * How a pull with these casts runs against the plan. Worked out again only when the plan's anchors
 * or checkpoints changed: a comparison is made again after every change of the plan, for every pull of a report.
 */
export function alignmentOf(
  plan: readonly BossAnchor[],
  casts: BossCasts | undefined,
  checkpoints: readonly number[] = []
): PullAlignment {
  const last = casts && lastAlignments.get(casts);
  if (last && sameAnchors(last.plan, plan) && last.checkpoints.join() === checkpoints.join()) {
    return last.alignment;
  }
  const alignment = alignPull(plan, pullAnchors(casts), checkpoints);
  if (casts) {
    lastAlignments.set(casts, { plan, checkpoints, alignment });
  }
  return alignment;
}

function sameAnchors(a: readonly BossAnchor[], b: readonly BossAnchor[]): boolean {
  return a.length === b.length && a.every((x, i) => x.name === b[i].name && x.at === b[i].at);
}

/** The shift of the pull at a time of it; undefined when the pull is not aligned. */
export function shiftAt(alignment: PullAlignment | undefined, pullAt: number): number | undefined {
  const stretches = alignment?.stretches ?? [];
  for (let i = stretches.length - 1; i >= 0; i--) {
    if (pullAt >= stretches[i].cut) {
      return stretches[i].shift;
    }
  }
  return undefined;
}

/** A time of the pull on the plan's timeline; the same time when the pull is not aligned. */
export function toPlanTime(alignment: PullAlignment | undefined, pullAt: number): number {
  return pullAt - (shiftAt(alignment, pullAt) ?? 0);
}

/** Whether the pull skipped this time of the plan. */
export function isSkipped(alignment: PullAlignment | undefined, planAt: number): boolean {
  return !!alignment?.skipped.some((gap) => planAt > gap.from && planAt < gap.to);
}

/**
 * A time of the plan with the skipped times before it closed up: in the pull, everything planned
 * in one stands at the moment the pull jumped over it. How far a use of the pull is from a planned
 * one is told by these times, so that a use next to a skipped time is not judged by its length. The
 * plan before a checkpoint the pull begins at has no length to close up: nothing is told across it.
 */
export function closeSkipped(alignment: PullAlignment | undefined, planAt: number): number {
  let closed = planAt;
  let end = Number.NEGATIVE_INFINITY;
  for (const gap of alignment?.skipped ?? []) {
    if (gap.from === Number.NEGATIVE_INFINITY) {
      continue;
    }
    // two may overlap by the tolerance of a stretch: no time is taken off twice
    closed -= Math.max(0, Math.min(planAt, gap.to) - Math.max(gap.from, end));
    end = Math.max(end, gap.to);
  }
  return closed;
}
