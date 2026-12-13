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

/** What an action deals from the right side of the enemy: alone, and as the next step of its combo. */
const alone = (a: RotationAction) => a.positional?.potency ?? a.potency;
const inCombo = (a: RotationAction) => a.positional?.combo ?? a.comboPotency;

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
  // On one enemy an action that hits all of them is the weaker twin of one that hits one: the
  // same cost, the same statuses needed, the same place in a combo and the same recast.
  const needs = (a: RotationAction) => a.requires.filter((r) => !r.not).map((r) => r.statuses.join(",")).join(";");
  const costs = (a: RotationAction) => a.cost.map((c) => `${c.resource}:${c.amount}`).join(";");
  return !job.actions.some(
    (other) =>
      other !== action && other.gcd === action.gcd && other.targets !== "all" && other.potency > action.potency && !other.utility &&
      needs(other) === needs(action) && costs(other) === costs(action) && !!other.comboFrom === !!action.comboFrom &&
      (other.cd === action.cd || (other.cd < 0 && action.cd < 0))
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
  /**
   * For a status only abilities on a recast can use (Shadow Walker: Kunai's Bane and Meisui): the
   * timers of those, and how long before a timer's end a charge is back. The status is worth
   * nothing while none of them comes back before it ends. Null: something can always use it.
   */
  gate: ({ cd: number; back: number }[] | null)[];
  /** Potency of each follow-up that is ready: what the action that needs it adds. */
  ready: number[];
  /**
   * For a status whose use takes a gauge that only exists under it (Enshrouded: Communio takes a
   * Lemure Shroud): those gauges. With none of them left the status is worth nothing.
   */
  fuel: number[][];
  /** The steps that can follow each action of a combo, by action id: what standing in the combo is worth comes from them. */
  comboNext: Map<number, ComboOption[]>;
  /** About what the job deals in potency a second. */
  pps: number;
}

/** A next step of a combo, as a search values it. */
interface ComboOption {
  /** What the combo stands at after it. */
  as: number;
  /** Potency it adds over an ordinary weaponskill, with the statuses it grants and less its costs. */
  fixed: number;
  /** What it fills gauges by: worth only what still fits in them. */
  gains: { resource: number; amount: number }[];
  /** Its own id when it puts damage over time on the enemy, else 0. */
  dot: number;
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
      const spends = a.consume.includes(status) && a.requires.some((r) => r.statuses.includes(status) && !r.not);
      if (variant?.potency || spends) {
        let [potency, count] = [variant?.positional ?? variant?.potency ?? alone(a), 1];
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
    // not one that waits for a status; one the game swaps out under a status (True Thrust) is the usual one
    if (!starter.comboStarter || starter.comboFrom || job.chainKeeps[starter.chain] || starter.cd >= 0 || starter.cost.length || starter.requires.some((r) => !r.not)) {
      continue;
    }
    let potency = alone(starter);
    let count = 1;
    let at = starter;
    for (let steps = 0; steps < 6; steps++) {
      const next = weaponskills.filter((a) => a.comboFrom === at.comboAs).sort((x, y) => inCombo(y) - inCombo(x))[0];
      if (!next) {
        break;
      }
      potency += inCombo(next);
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
          .sort((x, y) => alone(y) - alone(x))[0];
        if (spender) {
          const uses = g.amount / spender.cost.find((c) => c.resource === g.resource).amount;
          const granted = spender.grant.reduce((sum, grant) => sum + fromStatus(grant.status, 2)[0], 0);
          potency += uses * (alone(spender) + granted);
          count += uses;
        }
      }
      at = next;
    }
    best = Math.max(best, potency / count);
  }
  if (!best) {
    // A job without combos (a Monk): the average of the weaponskills that are always there,
    // each with half of what a gauge adds to it.
    const plain = weaponskills.filter((a) => alone(a) > 0 && a.cd < 0 && a.global <= 2.5 && !a.cost.some((c) => !c.bonus) && !a.requires.some((r) => !r.not && r.statuses.length === 1));
    const total = plain.reduce((sum, a) => sum + alone(a) + a.cost.reduce((more, c) => more + c.bonus / 2, 0), 0);
    best = plain.length ? total / plain.length : 0;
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
  const own = (a: RotationAction) => dealt(a, alone(a), a.critical, a.direct);

  // A point of gauge is worth what the action that can always spend it makes of it: one with no
  // recast of its own and no status to wait for. The others are worth more than their cost.
  const resource = job.resources.map(() => 0);
  /**
   * The action needs a status besides `index` that cannot be counted on while `index` lasts:
   * every action that grants it, and not `index` with it, has a recast longer than that. (Zesho
   * Meppo needs Higi, from Dokumori every two minutes; Meisui lasts half a minute.)
   */
  const comesLate = (a: RotationAction, index: number): boolean => {
    const lasts = job.statuses[index].duration;
    const grants = (g: RotationAction) => [...g.grant, ...g.comboGrant];
    return a.requires.some((r) => {
      if (r.not || r.statuses.includes(index)) {
        return false;
      }
      const granters = job.actions.filter((g) => grants(g).some((x) => r.statuses.includes(x.status)));
      return granters.length > 0 && granters.every((g) => !grants(g).some((x) => x.status === index) && g.cd >= 0 && g.recast > lasts);
    });
  };
  const statusWorth = (index: number, stacks: number, depth: number): number => {
    if (depth <= 0) {
      return 0;
    }
    const def = job.statuses[index];
    const one = (at: number) => {
      let best = 0;
      for (const a of usable) {
        const need = a.requires.find((r) => r.statuses.includes(index) && !r.not);
        if (need && (!need.stacks || need.stacks === at) && a.consume.includes(index)) {
          best = Math.max(best, net(a, depth - 1));
        }
        // a status that makes an action better is worth the difference; one that makes it free, the cost too
        const variant = a.when.find((v) => v.status === index && !v.keep);
        if (variant) {
          const better = dealt(a, variant.positional ?? variant.potency ?? alone(a), a.critical || !!variant.critical, a.direct || !!variant.direct);
          const free = variant.free ? a.cost.reduce((sum, c) => sum + c.amount * resource[c.resource], 0) : 0;
          // an action that could not be used without the status (it needs another one) is worth all
          // of it; not one whose other status will not come while this one lasts: the status is
          // only worth what it adds when that one does come
          const all = a.requires.some((r) => !r.not) && !comesLate(a, index);
          best = Math.max(best, better - Math.max(0, own(a)) * (all ? 0 : 1) + free);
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
      if (def.anyCombo) {
        // a stack lets the best end of a combo come without the steps before it
        for (const a of usable) {
          if (a.gcd && a.comboFrom && a.chain >= 0 && !job.chainKeeps[a.chain]) {
            const gained = [...a.gain, ...a.comboGain].reduce((sum, g) => sum + g.amount * resource[g.resource], 0);
            best = Math.max(best, dealt(a, inCombo(a), a.critical, a.direct) + gained);
          }
        }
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
      // what comes only under a status, or on a critical hit, is not counted on
      value += g.when.length || g.onCritical ? 0 : g.amount * resource[g.resource];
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
      const paid = (a: RotationAction) => a.cost.filter((c) => !c.bonus);
      const granted = (a: RotationAction) => a.grant.reduce((sum, g) => sum + (g.extend || g.addStack ? 0 : statusWorth(g.status, job.statuses[g.status].stacks || 0, 2)), 0);
      // A gauge that only holds something under a status (Lemure Shroud and Enshrouded): needing
      // that status is no obstacle, and the action that ends it (Communio) is not what a unit of
      // the gauge is worth; that one counts for the status.
      const under = r.needsStatus;
      const all = usable.filter(
        (a) => paid(a).some((c) => c.resource === index) && !a.requires.some((q) => !q.not && q.status !== under) && !(under >= 0 && a.consume.includes(under))
      );
      // an action that takes one gauge says what that gauge is worth
      const spenders = all.filter((a) => paid(a).length === 1);
      // always there to spend it: a weaponskill, or an ability whose recast is a moment
      const always = spenders.filter((a) => a.cd < 0 || (!a.gcd && a.recast <= 2.5));
      let best = 0;
      for (const a of always.length ? always : spenders) {
        best = Math.max(best, (own(a) + granted(a)) / paid(a)[0].amount);
      }
      // One that takes several (Phantom Rush: the Beast Chakra and both Nadi): its first gauge is
      // worth what the others make of it, and the rest share what this action deals over that.
      for (const a of all) {
        const costs = paid(a);
        if (costs.length > 1 && costs[0].resource !== index) {
          const cost = costs.find((c) => c.resource === index);
          const over = own(a) + granted(a) - resource[costs[0].resource] * costs[0].amount;
          best = Math.max(best, over / ((costs.length - 1) * cost.amount));
        }
      }
      // A gauge an action can do without, but deals more with (a Monk's Fury, Kazematoi): what
      // it adds, less what the action gives up against the best other weaponskill in its place.
      const place = (a: RotationAction) => `${a.gcd}|${a.comboFrom}|${a.requires.filter((r) => !r.not).map((r) => r.statuses.join(",")).join(";")}`;
      for (const a of usable) {
        const cost = a.cost.find((c) => c.resource === index && c.bonus && !c.all);
        if (cost) {
          const others = usable.filter((o) => o !== a && place(o) === place(a) && o.cd < 0 && !o.spend && !paid(o).length);
          const full = (x: RotationAction) => (x.comboFrom ? inCombo(x) : alone(x));
          const given = Math.max(0, ...others.map((o) => full(o) - full(a)));
          best = Math.max(best, (cost.bonus - given) / cost.amount);
        }
      }
      // A gauge emptied together with others (a Samurai's Sen) is worth its share of what the
      // action that takes most of them deals, with what follows that one.
      // (not when that action pays with another gauge as well: that one carries the worth, a Monk's Beast Chakra)
      const sets = usable.filter((a) => a.spend?.exactly && a.spend.of.includes(index) && !a.requires.some((q) => !q.not) && !a.cost.some((c) => !c.bonus));
      const largest = sets.sort((x, y) => y.spend.exactly - x.spend.exactly)[0];
      if (largest) {
        const follow = usable.filter((a) => a.comboFrom === largest.comboAs).reduce((most, a) => Math.max(most, dealt(a, inCombo(a), a.critical, a.direct)), 0);
        best = Math.max(best, (own(largest) + follow) / largest.spend.exactly);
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

  const gate = job.statuses.map((_, index) => {
    const users = usable.filter(
      (a) => (a.consume.includes(index) && a.requires.some((r) => r.statuses.includes(index) && !r.not)) || a.when.some((v) => v.status === index && !v.keep)
    );
    // a weaponskill, an ability whose recast is a moment, or a use the status itself pays for: always there
    const always = (a: RotationAction) => a.cd < 0 || a.recast <= 2.5 || a.when.some((v) => v.status === index && v.free);
    return users.length && !users.some(always) ? users.map((a) => ({ cd: a.cd, back: (a.charges - 1) * a.recast })) : null;
  });

  const fuel = job.statuses.map((_, index) => {
    const users = usable.filter((a) => a.consume.includes(index) && a.requires.some((r) => r.statuses.includes(index) && !r.not));
    return job.resources.filter((r) => r.needsStatus === index && users.some((a) => a.cost.some((c) => c.resource === r.index))).map((r) => r.index);
  });

  // standing in a combo is worth what its next steps add over ordinary weaponskills: which of
  // them, and how much of what they fill still fits in the gauges, depends on the moment (held)
  const comboNext = new Map<number, ComboOption[]>();
  for (const next of usable) {
    if (!next.comboFrom) {
      continue;
    }
    let fixed = dealt(next, inCombo(next), next.critical, next.direct);
    for (const g of [...next.grant, ...next.comboGrant]) {
      if (!g.extend && !g.addStack) {
        fixed += statusWorth(g.status, job.statuses[g.status].stacks || 0, 3);
      }
    }
    for (const c of next.cost) {
      fixed -= c.bonus ? 0 : c.amount * resource[c.resource];
    }
    const option: ComboOption = {
      as: next.comboAs,
      fixed,
      gains: [...next.gain, ...next.comboGain].filter((g) => !g.when.length && !g.onCritical).map((g) => ({ resource: g.resource, amount: g.amount })),
      dot: next.dot ? next.id : 0,
    };
    comboNext.set(next.comboFrom, [...(comboNext.get(next.comboFrom) || []), option]);
  }
  // weaponskills are about 60% of a job's damage; abilities and auto-attacks the rest
  const ready = job.ready.map((_, index) => Math.max(0, ...usable.filter((a) => a.needsReady === index).map((a) => net(a, 3))));
  return { resource, status, gate, fuel, ready, comboNext, pps: (filler / scaledTime(cfg, 2.5)) * 2.5 };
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
    // (a gauge that only holds something under a status is empty once the status is over)
    const under = cfg.job.resources[i].needsStatus;
    if (under < 0 || s.until[under] > at) {
      potency += s.res[i] * worth.resource[i];
    }
  }
  for (let i = 0; i < s.until.length; i++) {
    const gate = worth.gate[i];
    // (a second to spare: the ability is woven, not used the moment it is back)
    const fuel = worth.fuel[i];
    if (s.until[i] > at && (!gate || gate.some((g) => s.cdEnd[g.cd] - g.back <= s.until[i] - 1)) && (!fuel.length || fuel.some((r) => s.res[r] > 0))) {
      potency += worth.status[i][Math.min(s.stacks[i], worth.status[i].length - 1)];
    }
  }
  for (let i = 0; i < s.ready.length; i++) {
    potency += s.ready[i] * worth.ready[i];
  }
  // Under Meikyo Shisui the next weaponskill of a combo spends a stack of it whatever came
  // before: the combo in progress is worth nothing then, the stacks are.
  const anyCombo = cfg.job.statuses.some((status) => status.anyCombo && s.until[status.index] > at);
  for (let chain = 0; chain < s.combo.length; chain++) {
    if (s.combo[chain] && s.comboUntil[chain] > at && !(anyCombo && !cfg.job.chainKeeps[chain])) {
      potency += comboValue(sim, worth, s.combo[chain], 5);
    }
  }
  // a status that raises damage is worth what it adds to the next half minute, or to the part
  // of it that counts for one the job keeps up all the time
  for (const status of cfg.damageStatuses) {
    const left = Math.min(status.ahead, s.until[status.index] - at);
    if (left > 0) {
      potency += left * worth.pps * (status.gain - 1);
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
    if (p.grant < 0 && !p.gain && p.at < cfg.fight) {
      coming += p.potency * cfg.scale[p.kind][0] * cfg.baseHit;
    }
  }
  return potency * cfg.perPotency * rate + coming;
}

/**
 * What standing in a combo after the action `id` is worth: the best of the steps that can
 * follow, each with what it leads to.
 */
function comboValue(sim: Sim, worth: Worth, id: number, depth: number): number {
  const options = worth.comboNext.get(id);
  if (!options || depth <= 0) {
    return 0;
  }
  const s = sim.state;
  const resources = sim.cfg.job.resources;
  let best = 0;
  for (const option of options) {
    let value = option.fixed + comboValue(sim, worth, option.as, depth - 1);
    // a gauge that is full gains nothing: a Sen that is open already
    for (const g of option.gains) {
      value += Math.max(0, Math.min(g.amount, resources[g.resource].max - s.res[g.resource])) * worth.resource[g.resource];
    }
    if (option.dot) {
      // Damage over time the combo will put on the enemy again takes the place of what is left
      // of it. What is left counts twice: putting it on later, when less is left, loses nothing.
      for (const p of s.pending) {
        if (p.dotOf === option.dot) {
          value -= 2 * p.potency;
        }
      }
    }
    best = Math.max(best, value);
  }
  return best;
}

interface Line {
  sim: Sim;
  steps: RotationStep[];
  value: number;
  /** When its global cooldown is over: lines of one round are not at the same moment when their weaponskills differ in length. */
  at: number;
}

function stateKey(s: SimState): string {
  return [
    Math.round(s.damage),
    s.res.join(","),
    s.stacks.join(","),
    s.cdEnd.map((v) => (v === -Infinity ? "" : v.toFixed(2))).join(","),
    s.until.map((v) => (v === -Infinity ? "" : v === Infinity ? "i" : v.toFixed(1))).join(","),
    s.combo.join(","),
    s.ready.join(""),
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
  const beam = options.beam ?? 24;

  const partStart = opener ? 0 : loopStartTime(cfg, doc, loopStart);
  const target = Math.min(cfg.fight, partStart + Math.max(0, options.length));
  // A new loop must repeat, whatever the length of this fight: it is searched and judged in a
  // fight long enough for four passes of it.
  const newLoop = !opener && !hasLoop;
  const world = newLoop
    ? buildConfig(job, { ...doc.settings, fight: Math.min(1800, Math.max(cfg.fight, target + 5 * Math.max(0, options.length))) })
    : cfg;

  // the state the new steps start from: the rotation so far, played once.
  // For the opener that is what is before the loop; for the loop, its own steps too
  const start = newSim(world, false);
  playOnce(start, opener ? { ...doc, steps: doc.steps.slice(0, loopStart) } : doc);
  const from = Math.max(0, start.state.gcdAt, start.state.free);
  if (from >= target - EPS) {
    return { doc, added: 0 };
  }

  // A loop may come out a few weaponskills shorter or longer than asked for: a Dragoon's ten
  // weaponskills do not go into two minutes a whole number of times, and a loop that ends in
  // the middle of a combo cannot start again. So the search runs a little past the length, and
  // every place it can be cut near it is a loop to judge.
  const gcd = scaledTime(cfg, 2.5);
  const slack = newLoop && target < cfg.fight - EPS ? LOOP_SLACK * gcd : 0;
  const length = target - from;
  const lines = search(job, world, start, target + slack, beam);
  // each candidate: what joins the opener, what joins the part that is filled, and how many
  // weaponskills it is off the length asked for
  const candidates: { before: RotationStep[]; added: RotationStep[]; cut: number }[] = [];
  lines.slice(0, newLoop ? 3 : lines.length).forEach((line) => cuts(start, line, target, slack, gcd).forEach((c) => candidates.push({ before: [], ...c })));
  const withAdded = (c: { before: RotationStep[]; added: RotationStep[] }): RotationDoc =>
    opener
      ? withSteps(doc, [...doc.steps.slice(0, loopStart), ...c.added, ...doc.steps.slice(loopStart)], loopStart + c.added.length)
      : hasLoop
        ? withSteps(doc, [...doc.steps, ...c.added], loopStart)
        : withSteps(doc, [...doc.steps, ...c.before, ...c.added], doc.steps.length + c.before.length);
  if (newLoop && lines.length) {
    // A loop is first played from where the opener leaves off, then from where it leaves off
    // itself, with other gauges and recasts: what works once may not repeat. So the search goes
    // on from the end of each pass it found. A later pass is tried as the loop by itself, and
    // with the passes before it as the end of the opener, which is how a rotation usually is:
    // an opener, a first cycle of its own, then what repeats.
    const exact = (found: { added: RotationStep[]; cut: number }[], line: RotationStep[]) => found.find((c) => c.cut === 0)?.added ?? line;
    const passes = [exact(cuts(start, lines[0], target, slack, gcd), lines[0])];
    for (let round = 0; round < 3; round++) {
      const again = newSim(world, false);
      playOnce(again, withSteps(doc, [...doc.steps, ...passes.flat()], doc.steps.length));
      const goal = Math.max(0, again.state.gcdAt, again.state.free) + length;
      const next = search(job, world, again, goal + slack - EPS, beam);
      if (!next.length) {
        break;
      }
      const found = cuts(again, next[0], goal, slack, gcd);
      for (const c of found) {
        candidates.push({ before: [], ...c });
        candidates.push({ before: passes.flat(), ...c });
      }
      passes.push(exact(found, next[0]));
    }
  }

  // The best lines are close: the one that does best over the whole fight wins. Of loops that
  // repeat as well as each other, the one that leaves the opener shortest, then the one nearest
  // the length asked for.
  interface Made {
    doc: RotationDoc;
    score: Score;
    before: number;
    cut: number;
  }
  const order = (x: Made, y: Made) =>
    x.score.errors - y.score.errors || x.before - y.before || Math.abs(x.cut) - Math.abs(y.cut) || y.score.damage - x.score.damage;
  const made: Made[] = candidates
    .map((candidate) => {
      const doc = withAdded(candidate);
      return { doc, score: evaluate(doc, world) as Score, before: candidate.before.length, cut: candidate.cut };
    })
    .sort(order);
  let pick = made[0];
  if (pick?.score.errors) {
    // None can be used as it is: a loop found for its first pass may ask for an ability a moment
    // too early in a later one, or start in another form than it ends in. The nearest few are
    // put right, of the loops that leave the opener alone and of the others, and the best of
    // those is taken.
    const first = opener ? loopStart : doc.steps.length;
    const near = [...new Set([...made.filter((m) => !m.before).slice(0, 2), made[0]])];
    pick = near
      .map((m) => {
        const fixed = repaired(job, world, m.doc, first);
        return { ...m, doc: fixed, score: evaluate(fixed, world) as Score };
      })
      .sort(order)[0];
  }
  let best: RotationDoc | null = pick ? pick.doc : null;
  let bestScore: Score | null = pick ? pick.score : null;
  if (best) {
    bestScore = evaluate(best, cfg);
  }
  if (best && !opener) {
    best = withLoopPotion(job, cfg, best, bestScore);
  }
  return best ? { doc: best, added: best.steps.length - doc.steps.length } : { doc, added: 0 };
}

/** Weaponskills a new loop may be shorter or longer than the length asked for. */
const LOOP_SLACK = 3;

/**
 * The places a line of steps can end near `goal`: after each weaponskill and its abilities whose
 * global cooldown is over within `slack` seconds of it. `cut` is how many weaponskills that is
 * off the goal. Without slack the line is taken whole.
 */
function cuts(start: Sim, line: RotationStep[], goal: number, slack: number, gcd: number): { added: RotationStep[]; cut: number }[] {
  if (!(slack > 0)) {
    return [{ added: line, cut: 0 }];
  }
  const job = start.cfg.job;
  const sim = fork(start);
  const result: { added: RotationStep[]; cut: number }[] = [];
  const add = (count: number) => {
    const time = Math.max(0, sim.state.gcdAt);
    if (count > 0 && Math.abs(time - goal) <= slack + EPS) {
      result.push({ added: line.slice(0, count), cut: Math.round((time - goal) / gcd) });
    }
  };
  line.forEach((step, i) => {
    const action = job.byId.get(step.a);
    if (action.gcd) {
      add(i);
    }
    use(sim, action, step);
  });
  add(line.length);
  return result.length ? result : [{ added: line, cut: 0 }];
}

/**
 * The rotation with the steps that cannot be used put right: each one moved a few places, or
 * taken out when no place works. Only the steps from `from` on are touched: the ones Fill added.
 */
function repaired(job: RotationJob, cfg: SimConfig, doc: RotationDoc, from: number): RotationDoc {
  let now = doc;
  let nowScore: Score = evaluate(now, cfg);
  // the best seen: taking a step out can leave as many errors as before for a while
  let best = now;
  let bestScore = nowScore;
  for (let round = 0; round < 60 && nowScore.errors; round++) {
    const sim = newSim(cfg, true);
    run(sim, now);
    const failed = sim.log.placed.find((p) => !p.ok && !p.skipped && p.part !== "prepull" && p.index >= from);
    if (!failed) {
      break;
    }
    const i = failed.index;
    const [low, high] = i < now.loopStart ? [from, now.loopStart] : [Math.max(from, now.loopStart), now.steps.length];
    let next: RotationDoc | null = null;
    let nextScore = nowScore;
    for (let to = Math.max(low, i - 5); to < Math.min(high, i + 6); to++) {
      if (to === i) {
        continue;
      }
      const steps = now.steps.slice();
      steps.splice(i, 1);
      steps.splice(to, 0, now.steps[i]);
      const candidate = withSteps(now, steps, now.loopStart);
      const score = evaluate(candidate, cfg, nextScore.errors);
      if (better(score, nextScore)) {
        next = candidate;
        nextScore = score;
      }
    }
    if (!next && job.byId.get(now.steps[i].a)?.gcd) {
      // a weaponskill that is not ready in a later pass (a fifth Soul Slice in two minutes):
      // another one in its place keeps every weaponskill after it where it is
      for (const other of job.actions) {
        if (other.gcd && !other.utility && other.cd < 0 && other.id !== now.steps[i].a) {
          const steps = now.steps.slice();
          steps[i] = { a: other.id };
          const candidate = withSteps(now, steps, now.loopStart);
          const score = evaluate(candidate, cfg, nextScore.errors);
          if (better(score, nextScore)) {
            next = candidate;
            nextScore = score;
          }
        }
      }
    }
    if (!next) {
      // Nowhere it works: the rotation does without it. What came after it may fail in its
      // place (the next step of a chain), so as many errors as before is no reason to stop.
      const steps = now.steps.slice();
      steps.splice(i, 1);
      next = withSteps(now, steps, now.loopStart - (i < now.loopStart ? 1 : 0));
      nextScore = evaluate(next, cfg);
      if (nextScore.errors > nowScore.errors) {
        break;
      }
    }
    now = next;
    nowScore = nextScore;
    if (better(nowScore, bestScore)) {
      best = now;
      bestScore = nowScore;
    }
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
        ok = ok && !overwrites(after, ability) && use(after, ability, { a: ability.id }) === USED;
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
      result.push({
        sim: after,
        steps: [...steps, ...weave.map((a) => ({ a: a.id }))],
        value: judged.state.damage + held(judged, worth),
        at: Math.max(0, judged.state.gcdAt),
      });
    }
    return result;
  };

  // A line that took a short weaponskill (a ninjutsu of Ten Chi Jin: one second) is behind the
  // others in damage and ahead of them in time: lines are compared by what they have over the
  // going rate of damage for the time they used. The rate is the best line's so far.
  let rate = worth.pps * cfg.perPotency * 1.5;
  const ahead = (line: Line) => line.value - rate * line.at;
  const best = (x: Line, y: Line) => ahead(y) - ahead(x);
  // abilities fit before the first weaponskill when the global cooldown is still running
  let lines: Line[] = start.state.gcdAt > Math.max(0, start.state.free) + EPS
    ? woven(fork(start), [], new Set()).sort(best).slice(0, width)
    : [{ sim: fork(start), steps: [], value: 0, at: from }];
  // one round a global cooldown; some are shorter than the usual (under haste, or a Reaper's under Enshroud)
  for (let round = 0; round < Math.ceil((target - from) / Math.min(gcd, 1)) + 2; round++) {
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
    next.sort(best);
    lines = next.slice(0, width);
    if (lines[0].at - from > 10) {
      rate = (lines[0].sim.state.damage - start.state.damage) / (lines[0].at - from);
    }
  }
  lines.sort(best);
  return lines.slice(0, 8).map((line) => line.steps).filter((steps) => steps.length);
}

/**
 * An ability that would only grant again what is still up: a second Meikyo Shisui on the stacks
 * of the first. A search does not try it; its charge is worth more later.
 */
function overwrites(sim: Sim, ability: RotationAction): boolean {
  if (ability.potency || ability.gain.length || ability.hits.length || ability.dot || !ability.grant.length) {
    return false;
  }
  const at = Math.max(sim.state.free, sim.state.now);
  return ability.grant.every((g) => !g.extend && !g.addStack && !sim.cfg.job.statuses[g.status].maxDuration && sim.state.until[g.status] > at + EPS);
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
  // under Meikyo Shisui any step of a combo can come next
  const at = Math.max(0, s.gcdAt);
  const anyCombo = sim.cfg.job.statuses.some((status) => status.anyCombo && s.until[status.index] > at);
  return weaponskills.filter((a) => {
    if (a.comboFrom) {
      return anyCombo || a.comboFrom === s.combo[a.chain];
    }
    if (a.comboStarter) {
      // not while its own combo is under way, nor (unless it leaves combos alone) another one
      return !open(a.chain) && (a.preservesCombo || !ordinaryOpen);
    }
    // a plain weaponskill that would break the combo in progress
    return a.preservesCombo || !ordinaryOpen;
  });
}
