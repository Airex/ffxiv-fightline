import { expectedHitFactor } from "./formulas";
import { POTION, RotationAction, RotationDoc, RotationJob, RotationStep } from "./model";
import { buffsAt } from "./partyBuffs";
import { advance, buildConfig, evaluate, fork, newSim, run, scaledTime, Sim, SimConfig, SimState, targetFactor, use, USED } from "./simulate";

/*
  Two ways to make a rotation better, both judged by the simulation's damage over the fight.

  Improve keeps the rotation and tries small changes: an action a few places earlier or later,
  a damage ability added where one is ready, a weaponskill swapped for another, a step that
  cannot be used taken out. It keeps a change when the damage goes up (or an error goes away),
  and stops when no change helps or its time is up.

  Fill writes steps after the ones that are there, one global cooldown at a time: at each it
  tries every weaponskill with every pair of abilities woven after it, and keeps the best few
  lines (a beam search). A line is judged by its damage plus what it still holds: gauge, stacks
  and statuses that pay off later.

  Both use the potion. In a loop it is not ready in most passes, and is passed over in those
  (see simulate.ts): Fill puts it where it adds most over the whole fight.
*/

const EPS = 1e-6;

// ---------------------------------------------------------------- Improve

export type Change =
  | { kind: "move"; action: number; from: number; to: number }
  | { kind: "add"; action: number; at: number }
  | { kind: "replace"; action: number; by: number; at: number }
  | { kind: "remove"; action: number; at: number };

export interface Score {
  damage: number;
  errors: number;
}

export interface ImproveResult {
  doc: RotationDoc;
  before: Score;
  after: Score;
  changes: Change[];
  /** False when it stopped because its time was up, not because nothing helped any more. */
  finished: boolean;
}

export interface ImproveOptions {
  /** Milliseconds to spend at most. */
  budget?: number;
  /** How many places an action may move in one change. */
  reach?: number;
  now?: () => number;
}

/** A change is worth keeping: fewer errors, or the same and clearly more damage. */
function better(a: Score, b: Score): boolean {
  return a.errors < b.errors || (a.errors === b.errors && a.damage > b.damage * (1 + 1e-7));
}

function withSteps(doc: RotationDoc, steps: RotationStep[], loopStart: number): RotationDoc {
  return { ...doc, steps, loopStart };
}

/** The actions Improve may add or swap in: the ones that deal damage or feed it, the potion among them. */
function candidates(job: RotationJob, cfg: SimConfig): RotationAction[] {
  return job.actions.filter((a) => !a.utility && worthUsing(a, job, cfg));
}

/** A weaponskill that only deals its potency: no combo, cost, status or gauge. */
function isPlain(a: RotationAction): boolean {
  return a.gcd && !a.comboFrom && !a.cost.length && !a.requires.length && !a.grant.length && !a.gain.length && !a.dot && !a.hits.length;
}

/** Not an action that only makes sense on more enemies than there are. */
function worthUsing(action: RotationAction, job: RotationJob, cfg: SimConfig): boolean {
  // a ranged filler is never better than the first step of the combo
  if (isPlain(action) && !action.comboStarter && job.actions.some((o) => o !== action && o.gcd && o.comboStarter && !o.comboFrom && o.targets !== "all" && o.potency >= action.potency)) {
    return false;
  }
  if (action.targets !== "all" || action.dot || cfg.targets > 1) {
    return true;
  }
  // on one enemy an action that hits all of them is the weaker twin of one that hits one
  return !job.actions.some(
    (other) => other !== action && other.gcd === action.gcd && other.targets !== "all" && other.potency > action.potency && !other.utility
  );
}

/**
 * Tries small changes until none helps. A generator: it yields the best rotation so far now
 * and then, so a page can show progress and stay alive; its return value is the result.
 */
export function* improve(job: RotationJob, doc: RotationDoc, options: ImproveOptions = {}): Generator<ImproveResult, ImproveResult> {
  const now = options.now || (() => Date.now());
  const deadline = now() + (options.budget ?? 4000);
  const reach = options.reach ?? 6;
  const cfg = buildConfig(job, doc.settings);
  const score = (d: RotationDoc, limit: number): Score => evaluate(d, cfg, limit);
  const before = score(doc, Infinity);
  let best = doc;
  let bestScore = before;
  const changes: Change[] = [];
  const pool = candidates(job, cfg);
  const abilities = pool.filter((a) => !a.gcd);
  const weaponskills = pool.filter((a) => a.gcd);
  const result = (finished: boolean): ImproveResult => ({ doc: best, before, after: bestScore, changes, finished });

  let lastYield = now();
  let improved = true;
  while (improved) {
    improved = false;
    // every change of the round is tried on the rotation as it is now: an accepted one restarts it
    const steps = best.steps;
    const loopStart = best.loopStart;
    const attempts: { steps: RotationStep[]; loopStart: number; change: Change }[] = [];
    const inPart = (i: number) => (i < loopStart ? [0, loopStart] : [loopStart, steps.length]);

    for (let i = 0; i < steps.length; i++) {
      const action = job.byId.get(steps[i].a);
      if (!action) {
        continue;
      }
      const [low, high] = inPart(i);
      // an ability or weaponskill a few places earlier or later, within its part; what the
      // user put there for another reason than damage (a defensive) stays where it is
      for (let to = Math.max(low, i - reach); !action.utility && to < Math.min(high, i + reach + 1); to++) {
        if (to === i) {
          continue;
        }
        const moved = steps.slice();
        moved.splice(i, 1);
        moved.splice(to, 0, steps[i]);
        attempts.push({ steps: moved, loopStart, change: { kind: "move", action: action.id, from: i, to } });
      }
      // a weaponskill swapped for another
      if (action.gcd && !action.utility) {
        for (const other of weaponskills) {
          if (other.id !== action.id) {
            const swapped = steps.slice();
            swapped[i] = { a: other.id };
            attempts.push({ steps: swapped, loopStart, change: { kind: "replace", action: action.id, by: other.id, at: i } });
          }
        }
      }
    }
    // a damage ability added: in the opener up to its end, in the loop from its start
    const hasLoop = loopStart < steps.length;
    for (let i = 0; i <= steps.length; i++) {
      for (const ability of abilities) {
        const added = steps.slice();
        added.splice(i, 0, { a: ability.id });
        const change: Change = { kind: "add", action: ability.id, at: i };
        if (i <= loopStart) {
          attempts.push({ steps: added, loopStart: loopStart + 1, change });
        }
        if (hasLoop && i >= loopStart) {
          attempts.push({ steps: added, loopStart, change });
        }
      }
    }

    // steps that cannot be used go first: they hide what the rest is worth
    if (bestScore.errors) {
      const sim = newSim(cfg, true);
      run(sim, best);
      const failed = sim.log.placed.find((p) => !p.ok && p.part !== "prepull" && p.pass === 0);
      if (failed) {
        const removed = steps.slice();
        removed.splice(failed.index, 1);
        attempts.unshift({
          steps: removed,
          loopStart: failed.index < loopStart ? loopStart - 1 : loopStart,
          change: { kind: "remove", action: steps[failed.index].a, at: failed.index },
        });
      }
    }

    for (const attempt of attempts) {
      const candidate = withSteps(best, attempt.steps, attempt.loopStart);
      const s = score(candidate, bestScore.errors);
      if (better(s, bestScore)) {
        best = candidate;
        bestScore = s;
        changes.push(attempt.change);
        improved = true;
        break;
      }
      if (now() > deadline) {
        return result(false);
      }
      if (now() - lastYield > 60) {
        yield result(false);
        lastYield = now();
      }
    }
  }
  return result(true);
}

/** Runs Improve to its end at once: for tests and scripts. */
export function improveNow(job: RotationJob, doc: RotationDoc, options: ImproveOptions = {}): ImproveResult {
  const steps = improve(job, doc, options);
  for (;;) {
    const next = steps.next();
    if (next.done) {
      return next.value;
    }
  }
}

// ---------------------------------------------------------------- Fill

export interface FillOptions {
  /** What to add to: the opener (before the loop) or the loop. */
  part: "opener" | "loop";
  /** Seconds the part should reach: into the fight for the opener, of its own length for the loop. */
  length: number;
  /** Lines kept at each global cooldown. */
  beam?: number;
}

export interface FillResult {
  doc: RotationDoc;
  /** Steps added. */
  added: number;
}

/** What a line of the search still holds, as damage: gauge, stacks and statuses that pay off later. */
interface Worth {
  /** Potency a point of each gauge buys. */
  resource: number[];
  /** Potency of having each status, by the stacks it has (index 0: a status without stacks). */
  status: number[][];
  /** About what the job deals in potency a second. */
  pps: number;
}

/** The potency an average weaponskill of the job's plain combo deals: what a better one replaces. */
function fillerPotency(job: RotationJob): number {
  const plain = job.actions.filter((a) => a.gcd && !a.utility && !a.cost.length && !a.requires.length && a.targets !== "all" && (a.comboStarter || a.comboFrom));
  if (!plain.length) {
    return 0;
  }
  return plain.reduce((sum, a) => sum + (a.comboFrom ? a.comboPotency : a.potency), 0) / plain.length;
}

function worthOf(job: RotationJob, cfg: SimConfig): Worth {
  const filler = fillerPotency(job);
  const enemies = cfg.targets;
  // what using an action is worth over doing without it
  const value = (a: RotationAction) => {
    const potency = Math.max(a.potency, a.comboPotency) * targetFactor(a.targets, enemies);
    return a.gcd ? Math.max(0, potency - filler) : potency;
  };
  const resource = job.resources.map((r) => {
    let best = 0;
    for (const a of job.actions) {
      const cost = a.cost.find((c) => c.resource === r.index);
      if (cost && !a.utility && worthUsing(a, job, cfg)) {
        best = Math.max(best, value(a) / cost.amount);
      }
    }
    return best;
  });
  const status = job.statuses.map((s) => {
    // what the action that spends the status at `stacks` stacks is worth
    const spent = (stacks: number) => {
      let best = 0;
      for (const a of job.actions) {
        if (a.utility || !worthUsing(a, job, cfg)) {
          continue;
        }
        const need = a.requires.find((r) => r.status === s.index);
        if (need && (!need.stacks || need.stacks === stacks) && a.consume.includes(s.index)) {
          best = Math.max(best, value(a));
        }
        // a status that pays a cost is worth what it saves
        for (const c of a.cost) {
          if (c.freeWith === s.index) {
            best = Math.max(best, c.amount * resource[c.resource]);
          }
        }
      }
      for (const g of s.onGcdGain) {
        best += g.amount * resource[g.resource];
      }
      return best;
    };
    const byStacks = [spent(0)];
    for (let stacks = 1; stacks <= (s.stacks || 0); stacks++) {
      byStacks.push(byStacks[stacks - 1] * (stacks > 1 ? 1 : 0) + spent(stacks));
    }
    return byStacks;
  });
  // weaponskills are about 60% of a job's damage; abilities and auto-attacks the rest
  return { resource, status, pps: (filler / scaledTime(cfg, 2.5)) * 2.5 };
}

/** How much more a hit at `at` deals than a plain one, from the party's buffs. */
function partyGain(cfg: SimConfig, at: number): number {
  const buffs = buffsAt(cfg.buffs, at);
  return (buffs.damage * expectedHitFactor(cfg.scale, buffs.critical, buffs.directHit)) / cfg.baseHit;
}

/** What is held loses a little against what is dealt, so nothing is held without a reason. */
const HELD = 0.97;
/** Seconds ahead a buff is worth holding for. */
const HOLD_AHEAD = 12;

function held(sim: Sim, worth: Worth): number {
  const cfg = sim.cfg;
  const s = sim.state;
  const at = Math.max(0, s.gcdAt);
  let potency = 0;
  for (let i = 0; i < s.res.length; i++) {
    potency += s.res[i] * worth.resource[i];
  }
  for (let i = 0; i < s.until.length; i++) {
    if (s.until[i] > at) {
      potency += worth.status[i][Math.min(s.stacks[i], worth.status[i].length - 1)];
    }
  }
  // a status that raises damage is worth what it adds to the next half minute
  for (const status of cfg.damageStatuses) {
    const left = Math.min(30, s.until[status.index] - at);
    if (left > 0) {
      potency += left * worth.pps * (status.damage - 1);
    }
  }
  // and so is the potion, for the time it has left
  if (cfg.potionStatus >= 0 && s.until[cfg.potionStatus] > at) {
    potency += Math.min(30, s.until[cfg.potionStatus] - at) * worth.pps * (cfg.scale.action[1] / cfg.scale.action[0] - 1);
  }
  // holding pays when a buff is about to start and none is up
  const soon = Math.max(partyGain(cfg, at + HOLD_AHEAD / 2), partyGain(cfg, at + HOLD_AHEAD));
  const rate = partyGain(cfg, at) > 1 + EPS ? HELD : Math.max(HELD, soon * 0.99);
  // hits on their way (a pet's, damage over time) are as good as dealt
  let coming = 0;
  for (const p of s.pending) {
    if (p.grant < 0 && p.at < cfg.fight) {
      coming += p.potency * cfg.scale[p.kind][0] * cfg.baseHit;
    }
  }
  return potency * cfg.perPotency * rate + coming;
}

interface Line {
  sim: Sim;
  steps: RotationStep[];
  value: number;
}

function stateKey(s: SimState): string {
  return [
    Math.round(s.damage),
    s.res.join(","),
    s.stacks.join(","),
    s.cdEnd.map((v) => (v === -Infinity ? "" : v.toFixed(2))).join(","),
    s.until.map((v) => (v === -Infinity ? "" : v === Infinity ? "i" : v.toFixed(1))).join(","),
    s.combo,
  ].join("|");
}

/**
 * Adds steps to the opener or the loop of `doc` until the part is `length` seconds long.
 * What is there stays as it is. The potion is never added: when to drink it is the user's call.
 */
export function fill(job: RotationJob, doc: RotationDoc, options: FillOptions): FillResult {
  const cfg = buildConfig(job, doc.settings);
  const loopStart = Math.max(0, Math.min(doc.loopStart ?? doc.steps.length, doc.steps.length));
  const hasLoop = loopStart < doc.steps.length;
  const opener = options.part === "opener";

  // the state the new steps start from: the rotation so far, played once.
  // For the opener that is what is before the loop; for the loop, its own steps too
  const start = newSim(cfg, false);
  playOnce(start, opener ? { ...doc, steps: doc.steps.slice(0, loopStart) } : doc);
  const from = Math.max(0, start.state.gcdAt, start.state.free);
  const partStart = opener ? 0 : loopStartTime(cfg, doc, loopStart);
  const target = Math.min(cfg.fight, partStart + Math.max(0, options.length));
  if (from >= target - EPS) {
    return { doc, added: 0 };
  }

  const withAdded = (added: RotationStep[]): RotationDoc =>
    opener
      ? withSteps(doc, [...doc.steps.slice(0, loopStart), ...added, ...doc.steps.slice(loopStart)], loopStart + added.length)
      : withSteps(doc, [...doc.steps, ...added], hasLoop ? loopStart : doc.steps.length);

  const candidates = search(job, cfg, start, target, options.beam ?? 24);
  if (!opener && !hasLoop) {
    // A loop is first played from where the opener leaves off, then from where it leaves off
    // itself, with other gauges and recasts. Search again from there: a loop found for the
    // state it repeats in often does better over the fight than one found for its first pass.
    let previous = candidates[0];
    for (let round = 0; round < 2 && previous; round++) {
      const again = newSim(cfg, false);
      playOnce(again, withAdded(previous));
      const length = Math.max(0, again.state.gcdAt, again.state.free) - from;
      const next = search(job, cfg, again, Math.max(0, again.state.gcdAt, again.state.free) + length - EPS, options.beam ?? 24);
      candidates.push(...next.slice(0, 4));
      previous = next[0];
    }
  }

  // the best lines are close: the one that does best over the whole fight wins
  let best: RotationDoc | null = null;
  let bestScore: Score | null = null;
  for (const added of candidates) {
    const candidate = withAdded(added);
    const s = evaluate(candidate, cfg);
    if (!bestScore || better(s, bestScore)) {
      best = candidate;
      bestScore = s;
    }
  }
  if (best && !opener) {
    best = withLoopPotion(job, cfg, best, bestScore);
  }
  return best ? { doc: best, added: best.steps.length - doc.steps.length } : { doc, added: 0 };
}

/**
 * The rotation with the potion in its loop, where it adds most over the fight; the rotation as
 * it is when the loop has one or none helps. The search above cannot place it: where the loop
 * starts the potion of the opener is still on its recast.
 */
function withLoopPotion(job: RotationJob, cfg: SimConfig, doc: RotationDoc, score: Score): RotationDoc {
  if (!job.byId.has(POTION) || doc.steps.slice(doc.loopStart).some((s) => s.a === POTION)) {
    return doc;
  }
  let best = doc;
  let bestScore = score;
  for (let i = doc.loopStart + 1; i <= doc.steps.length; i++) {
    const steps = doc.steps.slice();
    steps.splice(i, 0, { a: POTION });
    const candidate = withSteps(doc, steps, doc.loopStart);
    const s = evaluate(candidate, cfg, bestScore.errors);
    if (better(s, bestScore)) {
      best = candidate;
      bestScore = s;
    }
  }
  return best;
}

/**
 * The best few lines of steps from the state of `start` until the global cooldown reaches
 * `target`, best first.
 */
function search(job: RotationJob, cfg: SimConfig, start: Sim, target: number, width: number): RotationStep[][] {
  const worth = worthOf(job, cfg);
  const pool = candidates(job, cfg);
  const weaponskills = pool.filter((a) => a.gcd);
  const abilities = pool.filter((a) => !a.gcd);
  const gcd = scaledTime(cfg, 2.5);
  const from = Math.max(0, start.state.gcdAt, start.state.free);

  const weaves: RotationAction[][] = [[]];
  for (const first of abilities) {
    weaves.push([first]);
    for (const second of abilities) {
      // the same ability twice only when its recast lets it: Edge of Shadow
      if (second !== first || first.recast <= 1.5) {
        weaves.push([first, second]);
      }
    }
  }
  /** Every weave that fits after `sim` without making the next weaponskill late. */
  const woven = (sim: Sim, steps: RotationStep[], seen: Set<string>): Line[] => {
    const result: Line[] = [];
    for (const weave of weaves) {
      const after = weave.length ? fork(sim) : sim;
      let ok = true;
      for (const ability of weave) {
        ok = ok && use(after, ability, { a: ability.id }) === USED;
      }
      if (!ok || (weave.length && after.state.free > Math.max(0, after.state.gcdAt) + EPS)) {
        continue;
      }
      const key = stateKey(after.state);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      // judged at the same moment as the others: what has landed by the next weaponskill
      const judged = fork(after);
      advance(judged, Math.max(0, judged.state.gcdAt));
      result.push({ sim: after, steps: [...steps, ...weave.map((a) => ({ a: a.id }))], value: judged.state.damage + held(judged, worth) });
    }
    return result;
  };

  // abilities fit before the first weaponskill when the global cooldown is still running
  let lines: Line[] = start.state.gcdAt > Math.max(0, start.state.free) + EPS
    ? woven(fork(start), [], new Set()).sort((x, y) => y.value - x.value).slice(0, width)
    : [{ sim: fork(start), steps: [], value: 0 }];
  // one round a global cooldown
  for (let round = 0; round < Math.ceil((target - from) / Math.max(gcd, 0.5)) + 2; round++) {
    const next: Line[] = [];
    const seen = new Set<string>();
    let open = false;
    for (const line of lines) {
      if (Math.max(0, line.sim.state.gcdAt) >= target - EPS) {
        // this line is long enough: it waits for the others
        next.push(line);
        continue;
      }
      open = true;
      for (const weaponskill of usableWeaponskills(line.sim, weaponskills)) {
        const afterGcd = fork(line.sim);
        const step: RotationStep = { a: weaponskill.id };
        if (use(afterGcd, weaponskill, step) !== USED) {
          continue;
        }
        next.push(...woven(afterGcd, [...line.steps, step], seen));
      }
    }
    if (!open || !next.length) {
      break;
    }
    next.sort((a, b) => b.value - a.value);
    lines = next.slice(0, width);
  }
  return lines.slice(0, 8).map((line) => line.steps).filter((steps) => steps.length);
}

/** Plays a rotation's steps once each, the loop not repeated, and leaves the clock at its last action. */
function playOnce(sim: Sim, doc: RotationDoc) {
  const job = sim.cfg.job;
  const once = doc;
  // not `run`: it lets the clock run on to the end, and the search needs the state before that
  const before = (once.prepull || []).slice().sort((a, b) => a.at - b.at);
  if (before.length) {
    const first = Math.min(0, before[0].at);
    for (let i = 0; i < sim.state.regenAt.length; i++) {
      const regen = job.resources[i].regen;
      if (regen) {
        sim.state.regenAt[i] = Math.floor(first / regen.every) * regen.every;
      }
    }
  }
  for (const step of before) {
    const action = job.byId.get(step.a);
    if (action) {
      use(sim, action, step, undefined, Math.min(step.at, 0));
    }
  }
  for (const step of once.steps) {
    const action = job.byId.get(step.a);
    if (action) {
      use(sim, action, step);
    }
  }
}

/** When the loop of `doc` starts, or would start if it had steps. */
function loopStartTime(cfg: SimConfig, doc: RotationDoc, loopStart: number): number {
  const sim = newSim(cfg, false);
  playOnce(sim, { ...doc, steps: doc.steps.slice(0, loopStart) });
  return Math.max(0, sim.state.gcdAt, sim.state.free);
}

/** The weaponskills worth trying next: one that continues the combo in progress, not one that breaks it. */
function usableWeaponskills(sim: Sim, weaponskills: RotationAction[]): RotationAction[] {
  const s = sim.state;
  const inCombo = s.combo && weaponskills.some((a) => a.comboFrom === s.combo);
  return weaponskills.filter((a) => {
    if (a.comboFrom) {
      return a.comboFrom === s.combo;
    }
    if (a.comboStarter) {
      return !inCombo;
    }
    // a plain weaponskill that would break the combo in progress
    return a.preservesCombo || !inCombo;
  });
}
