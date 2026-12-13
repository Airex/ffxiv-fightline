import { expectedHitFactor, hitFactor } from "./formulas";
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
  return a.gcd && !a.comboFrom && !a.cost.length && !a.requires.length && !a.grant.length && !a.gain.length && !a.dot && !a.hits.length && !a.when.length && a.cd < 0;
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
  /** Potency of standing in a combo after each action, by action id: what its next steps will add. */
  combo: Map<number, number>;
  /** About what the job deals in potency a second. */
  pps: number;
}

/**
 * What a global cooldown is worth when nothing special is up: the potency a weaponskill of the
 * job's basic cycle averages, counting what the combo brings with it. A Paladin's combo grants
 * three Atonement weaponskills and an instant Holy Spirit, a Warrior's fills the gauge for
 * Fell Cleave: those are part of the cycle, and their potency and global cooldowns are in.
 * Anything a weaponskill deals over this is what choosing it adds.
 */
function fillerPotency(job: RotationJob, cfg?: SimConfig): number {
  const one = !cfg || cfg.targets <= 1;
  const fits = (a: RotationAction) => !a.utility && (!one || a.targets !== "all");
  const weaponskills = job.actions.filter((a) => a.gcd && fits(a));
  // what a status granted by the cycle adds: the weaponskill it allows, and what that one grants
  const fromStatus = (status: number, depth: number): [number, number] => {
    if (depth <= 0) {
      return [0, 0];
    }
    for (const a of weaponskills) {
      const variant = a.when.find((v) => v.status === status);
      const spends = a.consume.includes(status) && a.requires.some((r) => r.status === status && !r.not);
      if (variant?.potency || spends) {
        let [potency, count] = [variant?.potency ?? a.potency, 1];
        for (const g of a.grant) {
          const [p, n] = fromStatus(g.status, depth - 1);
          potency += p;
          count += n;
        }
        return [potency, count];
      }
    }
    // an ability it allows is extra potency in the same global cooldown
    const ability = job.actions.find((a) => !a.gcd && fits(a) && a.consume.includes(status));
    return [ability ? ability.potency : 0, 0];
  };
  let best = 0;
  for (const starter of weaponskills) {
    if (!starter.comboStarter || starter.comboFrom || job.chainKeeps[starter.chain] || starter.cd >= 0 || starter.cost.length || starter.requires.length) {
      continue;
    }
    let potency = starter.potency;
    let count = 1;
    let at = starter;
    for (let steps = 0; steps < 6; steps++) {
      const next = weaponskills.filter((a) => a.comboFrom === at.id).sort((x, y) => y.comboPotency - x.comboPotency)[0];
      if (!next) {
        break;
      }
      potency += next.comboPotency;
      count++;
      for (const g of [...next.grant, ...next.comboGrant]) {
        if (!g.extend && !g.addStack) {
          const [p, n] = fromStatus(g.status, 4);
          potency += p;
          count += n;
        }
      }
      for (const g of [...next.gain, ...next.comboGain]) {
        // the gauge it fills pays for the weaponskill that can always spend it
        const spender = weaponskills
          .filter((a) => a.cd < 0 && !a.requires.some((r) => !r.not) && a.cost.some((c) => c.resource === g.resource))
          .sort((x, y) => y.potency - x.potency)[0];
        if (spender) {
          const uses = g.amount / spender.cost.find((c) => c.resource === g.resource).amount;
          const granted = spender.grant.reduce((sum, grant) => sum + fromStatus(grant.status, 2)[0], 0);
          potency += uses * (spender.potency + granted);
          count += uses;
        }
      }
      at = next;
    }
    best = Math.max(best, potency / count);
  }
  return best;
}

function worthOf(job: RotationJob, cfg: SimConfig): Worth {
  const filler = fillerPotency(job, cfg);
  const enemies = cfg.targets;
  const usable = job.actions.filter((a) => !a.utility && worthUsing(a, job, cfg));
  // a hit that is always critical or direct, in the potency of an ordinary one
  const sure = (critical: boolean, direct: boolean) => hitFactor(cfg.scale, 0, 0, critical, direct) / cfg.baseHit;
  /** What an action deals, all its hits: over an ordinary weaponskill when it takes the place of one. */
  const dealt = (a: RotationAction, potency: number, critical: boolean, direct: boolean) => {
    const later = (a.dot ? a.dot.potency * Math.floor(a.dot.duration / 3) : 0) + a.hits.reduce((sum, h) => sum + h.potency * targetFactor(h.targets, enemies), 0);
    const all = potency * targetFactor(a.targets, enemies) * sure(critical, direct) + later * targetFactor(a.dot ? a.targets : undefined, enemies);
    return a.gcd ? all - filler : all;
  };
  const own = (a: RotationAction) => dealt(a, a.potency, a.critical, a.direct);

  // A point of gauge is worth what the action that can always spend it makes of it: one with no
  // recast of its own and no status to wait for. The others are worth more than their cost.
  const resource = job.resources.map(() => 0);
  const statusWorth = (index: number, stacks: number, depth: number): number => {
    if (depth <= 0) {
      return 0;
    }
    const def = job.statuses[index];
    const one = (at: number) => {
      let best = 0;
      for (const a of usable) {
        const need = a.requires.find((r) => r.status === index && !r.not);
        if (need && (!need.stacks || need.stacks === at) && a.consume.includes(index)) {
          best = Math.max(best, net(a, depth - 1));
        }
        // a status that makes an action better is worth the difference; one that makes it free, the cost too
        const variant = a.when.find((v) => v.status === index && !v.keep);
        if (variant) {
          const better = dealt(a, variant.potency ?? a.potency, a.critical || !!variant.critical, a.direct || !!variant.direct);
          const free = variant.free ? a.cost.reduce((sum, c) => sum + c.amount * resource[c.resource], 0) : 0;
          // an action that could not be used without the status (it needs another one) is worth all of it
          best = Math.max(best, better - Math.max(0, own(a)) * (a.requires.some((r) => !r.not) ? 0 : 1) + free);
        }
        // a status that pays a cost is worth what it saves
        for (const c of a.cost) {
          if (c.freeWith === index) {
            best = Math.max(best, c.amount * resource[c.resource]);
          }
        }
      }
      for (const g of def.onGcdGain) {
        best += g.amount * resource[g.resource];
      }
      return best;
    };
    if (!def.stacks) {
      return one(0);
    }
    let total = 0;
    for (let at = 1; at <= stacks; at++) {
      total += one(at);
    }
    return total;
  };
  /** What using an action adds beyond the weaponskill it takes the place of: damage, gauge, statuses, less its cost. */
  const net = (a: RotationAction, depth: number): number => {
    let value = own(a);
    for (const g of a.gain) {
      value += g.amount * resource[g.resource];
    }
    for (const g of a.grant) {
      if (!g.extend && !g.addStack) {
        value += statusWorth(g.status, job.statuses[g.status].stacks || 0, depth);
      }
    }
    for (const c of a.cost) {
      value -= c.amount * resource[c.resource];
    }
    return value;
  };
  for (let pass = 0; pass < 2; pass++) {
    job.resources.forEach((r, index) => {
      const spenders = usable.filter((a) => a.cost.some((c) => c.resource === index) && !a.requires.some((q) => !q.not));
      const always = spenders.filter((a) => a.cd < 0);
      let best = 0;
      for (const a of always.length ? always : spenders) {
        const cost = a.cost.find((c) => c.resource === index);
        const granted = a.grant.reduce((sum, g) => sum + (g.extend || g.addStack ? 0 : statusWorth(g.status, job.statuses[g.status].stacks || 0, 2)), 0);
        best = Math.max(best, (own(a) + granted) / cost.amount);
      }
      resource[index] = Math.max(0, best);
    });
  }

  const status = job.statuses.map((def, index) => {
    const byStacks = [Math.max(0, statusWorth(index, 0, 4))];
    for (let stacks = 1; stacks <= (def.stacks || 0); stacks++) {
      byStacks.push(Math.max(0, statusWorth(index, stacks, 4)));
    }
    return byStacks;
  });

  // standing in a combo is worth what its next steps add over ordinary weaponskills
  const combo = new Map<number, number>();
  const comboWorth = (id: number, depth: number): number => {
    if (depth <= 0) {
      return 0;
    }
    let best = 0;
    for (const next of usable) {
      if (next.comboFrom !== id) {
        continue;
      }
      let value = dealt(next, next.comboPotency, next.critical, next.direct) + comboWorth(next.id, depth - 1);
      for (const g of [...next.gain, ...next.comboGain]) {
        value += g.amount * resource[g.resource];
      }
      for (const g of [...next.grant, ...next.comboGrant]) {
        if (!g.extend && !g.addStack) {
          value += statusWorth(g.status, job.statuses[g.status].stacks || 0, 3);
        }
      }
      for (const c of next.cost) {
        value -= c.amount * resource[c.resource];
      }
      best = Math.max(best, value);
    }
    return best;
  };
  for (const a of usable) {
    if (a.comboStarter) {
      combo.set(a.id, Math.max(0, comboWorth(a.id, 5)));
    }
  }
  // weaponskills are about 60% of a job's damage; abilities and auto-attacks the rest
  return { resource, status, combo, pps: (filler / scaledTime(cfg, 2.5)) * 2.5 };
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
  for (let chain = 0; chain < s.combo.length; chain++) {
    if (s.combo[chain] && s.comboUntil[chain] > at) {
      potency += worth.combo.get(s.combo[chain]) || 0;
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
    s.combo.join(","),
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


  const lines = search(job, cfg, start, target, options.beam ?? 24);
  // each candidate: what joins the opener, and what joins the part that is filled
  const candidates: { before: RotationStep[]; added: RotationStep[] }[] = lines.map((added) => ({ before: [], added }));
  const withAdded = (c: { before: RotationStep[]; added: RotationStep[] }): RotationDoc =>
    opener
      ? withSteps(doc, [...doc.steps.slice(0, loopStart), ...c.added, ...doc.steps.slice(loopStart)], loopStart + c.added.length)
      : hasLoop
        ? withSteps(doc, [...doc.steps, ...c.added], loopStart)
        : withSteps(doc, [...doc.steps, ...c.before, ...c.added], doc.steps.length + c.before.length);
  if (!opener && !hasLoop && lines.length) {
    // A loop is first played from where the opener leaves off, then from where it leaves off
    // itself, with other gauges and recasts: what works once may not repeat. So the search goes
    // on from the end of each pass it found. A later pass is tried as the loop by itself, and
    // with the passes before it as the end of the opener, which is how a rotation usually is:
    // an opener, a first cycle of its own, then what repeats.
    const length = target - from;
    const passes = [lines[0]];
    for (let round = 0; round < 3; round++) {
      const again = newSim(cfg, false);
      playOnce(again, withSteps(doc, [...doc.steps, ...passes.flat()], doc.steps.length));
      const next = search(job, cfg, again, Math.max(0, again.state.gcdAt, again.state.free) + length - EPS, options.beam ?? 24);
      if (!next.length) {
        break;
      }
      candidates.push({ before: [], added: next[0] });
      candidates.push({ before: passes.flat(), added: next[0] });
      passes.push(next[0]);
    }
  }

  // A loop must repeat, whatever the length of this fight: it is judged over four passes of it.
  const judge = !opener && !hasLoop
    ? buildConfig(job, { ...doc.settings, fight: Math.min(1800, Math.max(cfg.fight, target + 4 * (target - from))) })
    : cfg;
  // the best lines are close: the one that does best over the whole fight wins; of loops that
  // repeat as well as each other, the one that leaves the opener shortest
  let best: RotationDoc | null = null;
  let bestScore: Score | null = null;
  let bestBefore = 0;
  for (const candidate of candidates) {
    const made = withAdded(candidate);
    const score = evaluate(made, judge);
    const shorter = candidate.before.length < bestBefore;
    if (!bestScore || score.errors < bestScore.errors || (score.errors === bestScore.errors && (shorter || (candidate.before.length === bestBefore && score.damage > bestScore.damage)))) {
      best = made;
      bestScore = score;
      bestBefore = candidate.before.length;
    }
  }
  if (best && bestScore.errors) {
    // a loop found for its first pass may ask for an ability a moment too early in a later one
    best = repaired(job, judge, best, opener ? loopStart : doc.steps.length);
  }
  if (best) {
    bestScore = evaluate(best, cfg);
  }
  if (best && !opener) {
    best = withLoopPotion(job, cfg, best, bestScore);
  }
  return best ? { doc: best, added: best.steps.length - doc.steps.length } : { doc, added: 0 };
}

/**
 * The rotation with the steps that cannot be used put right: each one moved a few places, or
 * taken out when no place works. Only the steps from `from` on are touched: the ones Fill added.
 */
function repaired(job: RotationJob, cfg: SimConfig, doc: RotationDoc, from: number): RotationDoc {
  let best = doc;
  let bestScore: Score = evaluate(best, cfg);
  for (let round = 0; round < 60 && bestScore.errors; round++) {
    const sim = newSim(cfg, true);
    run(sim, best);
    const failed = sim.log.placed.find((p) => !p.ok && !p.skipped && p.part !== "prepull" && p.index >= from);
    if (!failed) {
      break;
    }
    const i = failed.index;
    const [low, high] = i < best.loopStart ? [from, best.loopStart] : [Math.max(from, best.loopStart), best.steps.length];
    let next: RotationDoc | null = null;
    let nextScore = bestScore;
    for (let to = Math.max(low, i - 5); to < Math.min(high, i + 6); to++) {
      if (to === i) {
        continue;
      }
      const steps = best.steps.slice();
      steps.splice(i, 1);
      steps.splice(to, 0, best.steps[i]);
      const candidate = withSteps(best, steps, best.loopStart);
      const score = evaluate(candidate, cfg, nextScore.errors);
      if (better(score, nextScore)) {
        next = candidate;
        nextScore = score;
      }
    }
    if (!next) {
      // nowhere it works: the rotation does without it
      const steps = best.steps.slice();
      steps.splice(i, 1);
      next = withSteps(best, steps, best.loopStart - (i < best.loopStart ? 1 : 0));
      nextScore = evaluate(next, cfg);
      if (nextScore.errors >= bestScore.errors) {
        break;
      }
    }
    best = next;
    bestScore = nextScore;
  }
  return best;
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

/** The weaponskills worth trying next: one that continues a combo in progress, not one that breaks it. */
function usableWeaponskills(sim: Sim, weaponskills: RotationAction[]): RotationAction[] {
  const s = sim.state;
  const keeps = sim.cfg.job.chainKeeps;
  // a combo is in progress when an action could continue it
  const open = (chain: number) => !!s.combo[chain] && weaponskills.some((a) => a.chain === chain && a.comboFrom === s.combo[chain]);
  const ordinaryOpen = s.combo.some((_, chain) => !keeps[chain] && open(chain));
  return weaponskills.filter((a) => {
    if (a.comboFrom) {
      return a.comboFrom === s.combo[a.chain];
    }
    if (a.comboStarter) {
      // not while its own combo is under way, nor (unless it leaves combos alone) another one
      return !open(a.chain) && (a.preservesCombo || !ordinaryOpen);
    }
    // a plain weaponskill that would break the combo in progress
    return a.preservesCombo || !ordinaryOpen;
  });
}
