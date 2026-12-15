import { withoutHold } from "./edit";
import { expectedHitFactor, hitFactor } from "./formulas";
import { POTION, RotationAction, RotationDoc, RotationJob, RotationStep } from "./model";
import { buffsAt } from "./partyBuffs";
import { advance, buildConfig, errorOf, evaluate, fork, hasteAt, maxOf, newSim, nextGcdOf, run, scaledTime, Sim, SimConfig, SimState, targetFactor, use, USED, UseReport } from "./simulate";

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

/**
 * What an action costs as a search counts it: all its costs, but one in a gauge one of the job's
 * refill abilities fills (`JobDef.refill`: MP, which Lucid Dreaming keeps up). Else every spell of a
 * caster would have a cost, none would count as the filler, and no gauge would find its spender.
 */
function costsOf(job: RotationJob, a: RotationAction): RotationAction["cost"] {
  return job.refill.length ? a.cost.filter((c) => !refilled(job, c.resource)) : a.cost;
}

/** One of the job's refill abilities (`JobDef.refill`) fills this gauge: a search counts it as worth nothing. */
const refilled = (job: RotationJob, resource: number) => job.refill.some((r) => r.resource === resource);

/** The action is one of the job's refill abilities (`JobDef.refill`): Fill uses it by its own rule only. */
const isRefill = (job: RotationJob, id: number) => job.refill.some((r) => r.action === id);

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

/**
 * The actions Improve may add or swap in: the ones that deal damage or feed it, the potion among
 * them. Not the ones that take turns (a Bard's songs): Fill adds those in their turn, and only so.
 * Nor the refill abilities (`JobDef.refill`): they add no damage, and Fill uses them by their own rule.
 * Nor an ability that only makes a spell instant when that is worth nothing (`idleSwift`).
 */
function candidates(job: RotationJob, cfg: SimConfig): RotationAction[] {
  return job.actions.filter(
    (a) => !a.utility && worthUsing(a, job, cfg) && !job.order.some((o) => o.action === a.id) && !isRefill(job, a.id) && !idleSwift(a, job, cfg)
  );
}

/**
 * An ability whose only effect is to grant statuses that make the next spell instant (`swift`), each
 * worth nothing to a search: no spell it applies to has a cast as long as its global cooldown (see
 * `statusWorth`), and nothing else needs it. Swiftcast for a Summoner or a Pictomancer. Fill and
 * Improve do not try it: written where lines happen to tie, it runs out unused. Placed by hand it
 * plays as ever.
 */
function idleSwift(a: RotationAction, job: RotationJob, cfg: SimConfig): boolean {
  if (a.gcd || a.potency || a.gain.length || a.hits.length || a.dot || a.reduce.length || a.ticks.length || a.refresh.length || !a.grant.length) {
    return false;
  }
  const usable = job.actions.filter((o) => o !== a && !o.utility && worthUsing(o, job, cfg));
  return a.grant.every((g) => {
    const def = job.statuses[g.status];
    // a status that does anything besides is worth that
    const more = def.damage || def.critical || def.directHit || def.haste || def.hasteByStacks || def.hastePer || def.tick || def.onGcd || def.weaponskillPotency || def.anyCombo;
    const instant = (o: RotationAction) => o.gcd && o.kind === "spell" && o.cast > 0 && usualCast(o) >= o.global && (def.swift === true || (Array.isArray(def.swift) && def.swift.includes(o.id)));
    const needed = (o: RotationAction) =>
      o.requires.some((r) => r.statuses.includes(g.status)) || o.when.some((v) => v.status === g.status) || o.cost.some((c) => c.freeWith === g.status);
    return !!def.swift && !more && !usable.some((o) => instant(o) || needed(o));
  });
}

/** The actions that take turns (`JobDef.order`) are kept in their order: a move does not take one past another. */
function passesTurn(job: RotationJob, steps: RotationStep[], from: number, to: number): boolean {
  const turns = (a: number) => job.order.some((o) => o.action === a);
  if (!job.order.length || !turns(steps[from].a)) {
    return false;
  }
  const [low, high] = from < to ? [from + 1, to] : [to, from - 1];
  for (let i = low; i <= high; i++) {
    if (turns(steps[i].a)) {
      return true;
    }
  }
  return false;
}

/**
 * A job whose loop goes by an action on a long recast: its actions take turns (`JobDef.order`: a
 * Bard's songs), or its burst follows one (`JobDef.burst`: a Dancer's Technical Step).
 */
const paced = (job: RotationJob) => job.order.length > 0 || !!job.burst;

/** One of the abilities kept for a burst (`JobDef.burst`): for the start of a round of turns, or after an action. */
const inBurst = (job: RotationJob, id: number) => !!job.burst?.actions.includes(id);

/** When the action a burst starts after was used last: by its recast, or for one without (Quadruple Technical Finish) as the state keeps it. */
function burstStarted(sim: Sim): number {
  const anchor = sim.cfg.job.byId.get(sim.cfg.job.burst.anchor);
  return anchor.cd >= 0 ? sim.state.cdEnd[anchor.cd] - anchor.recast : sim.state.burstAt;
}

/**
 * Whether `ability` may be used next in `sim`: one kept for a burst only within its seconds after
 * the action it starts after was used (a Bard's buffs after the Minuet, a Dancer's Devilment after
 * Quadruple Technical Finish), and for a burst played in its order not while it waits for one listed
 * before it (`burstWaitsFor`: an Astrologian's cards for Divination).
 */
function burstOpen(sim: Sim, ability: RotationAction): boolean {
  return inBurstWindow(sim, ability) && !burstWaitsFor(sim, ability);
}

/** Whether `ability`, if it is one kept for a burst, is within the burst's seconds in the next ability slot of `sim`. */
function inBurstWindow(sim: Sim, ability: RotationAction): boolean {
  const job = sim.cfg.job;
  if (!inBurst(job, ability.id)) {
    return true;
  }
  const used = burstStarted(sim);
  const at = Math.max(sim.state.free, sim.state.now);
  return at >= used - EPS && at <= used + job.burst.within + EPS;
}

/**
 * For a burst played in its order (`JobDef.burst.inOrder`): the ability listed before `ability` that it
 * waits for, if there is one. That is one with a recast of its own that has not been used since the
 * burst started, comes ready within the burst's seconds, and could be used, tried on a copy as
 * `burstDue` does: an Astrologian's Balance waits for Divination. One that cannot come within the burst
 * (still on its recast after it, or shut out by a status) is not waited for, so nothing waits for good.
 * An ability without a recast of its own (the cards, Lord of Crowns) is not waited for: the statuses it
 * needs and spends keep it in its place. `skip`: abilities not waited for, as they come first in the
 * same weave.
 */
function burstWaitsFor(sim: Sim, ability: RotationAction, skip: number[] = []): RotationAction | undefined {
  const job = sim.cfg.job;
  if (!job.burst?.inOrder) {
    return undefined;
  }
  const index = job.burst.actions.indexOf(ability.id);
  if (index <= 0) {
    return undefined;
  }
  const started = burstStarted(sim);
  const end = started + job.burst.within;
  for (const id of job.burst.actions.slice(0, index)) {
    const earlier = job.byId.get(id);
    if (earlier.cd < 0 || skip.includes(id)) {
      continue;
    }
    // used since the burst started: its recast began then or later
    if (sim.state.cdEnd[earlier.cd] - earlier.recast >= started - EPS) {
      continue;
    }
    const ready = sim.state.cdEnd[earlier.cd] - (earlier.charges - 1) * earlier.recast;
    if (ready > end + EPS) {
      continue;
    }
    // (a matter of time, the weave's room or the recast, is no reason not to wait)
    const why = errorOf(sim, earlier, { a: id });
    if (!why || why.code === "notReady" || why.code === "noRoom") {
      return earlier;
    }
  }
  return undefined;
}

/**
 * The abilities kept for the start of a round of turns that could be used in the next ability slot of
 * `sim`: open, off their recast, and not shut out for another reason, tried on a copy (a status they
 * need is missing: an Astrologian's Spear before Umbral Draw, or the Balance once it is played). One that
 * cannot be used would fail every weave the burst asks for, and the search would fall back on weaves by
 * worth, which never hold an ability that deals nothing. For a burst played in its order, not one that
 * waits for an earlier one (`burstWaitsFor`), but for an earlier one that is due too: that one comes
 * first in the same weave.
 */
function burstDue(sim: Sim): number[] {
  const job = sim.cfg.job;
  if (!job.burst) {
    return [];
  }
  const at = Math.max(sim.state.free, sim.state.now);
  const due: number[] = [];
  for (const id of job.burst.actions) {
    const action = job.byId.get(id);
    if (!inBurstWindow(sim, action) || sim.state.cdEnd[action.cd] > at + EPS) {
      continue;
    }
    // (a matter of time, the weave's room or the recast, is no reason: the weave says so itself)
    const why = errorOf(sim, action, { a: id });
    if ((!why || why.code === "notReady" || why.code === "noRoom") && !burstWaitsFor(sim, action, due)) {
      due.push(id);
    }
  }
  return due;
}

/**
 * Whether the refill ability `refill` (one of `JobDef.refill`: Lucid Dreaming) is ready in the gap
 * before the next global cooldown of `sim`, by the last moment an ability still fits in it, and its
 * gauge holds its `below` or less: Fill uses it then, and only then. One that comes ready within the
 * gap waits there for its recast rather than for the next gap: under Lightspeed an Astrologian's first
 * ability slot comes 0.5 s after the spell, and a Lucid Dreaming ready a second later would else slip a
 * whole global cooldown, and the next minute with it.
 */
function refillDue(sim: Sim, refill: RotationJob["refill"][number]): boolean {
  if (sim.state.res[refill.resource] > refill.below + EPS) {
    return false;
  }
  const action = sim.cfg.job.byId.get(refill.action);
  const at = Math.max(sim.state.free, sim.state.now, Math.max(0, sim.state.gcdAt) - (action.lock || sim.cfg.lock));
  return action.cd < 0 || sim.state.cdEnd[action.cd] - (action.charges - 1) * action.recast <= at + EPS;
}

/**
 * The refill abilities (`JobDef.refill`) that are due in the gap before the next global cooldown of
 * `sim` (`refillDue`) and can be used now, tried on a copy, in the job's order. One that cannot (a
 * Sage's Druochole with no Addersgall) is passed over; a matter of time, the weave's room or the wait
 * for its recast, is no reason: the weave says so itself.
 */
function refillsDue(sim: Sim): RotationAction[] {
  const job = sim.cfg.job;
  return job.refill
    .filter((r) => refillDue(sim, r))
    .map((r) => job.byId.get(r.action))
    .filter((action) => {
      const why = errorOf(sim, action, { a: action.id });
      return !why || why.code === "notReady" || why.code === "noRoom";
    });
}

/**
 * Whether the step at `index` of `doc`, an ability kept for a burst, is used within its seconds
 * after the action the burst starts after every time it is played.
 */
function burstKept(job: RotationJob, cfg: SimConfig, doc: RotationDoc, index: number): boolean {
  if (!inBurst(job, doc.steps[index]?.a)) {
    return true;
  }
  const sim = newSim(cfg, true);
  run(sim, doc);
  let first = -Infinity;
  for (const p of sim.log.placed) {
    if (p.ok && p.action?.id === job.burst.anchor) {
      first = p.at;
    }
    if (p.index === index && p.part !== "prepull" && p.ok && !(p.at >= first - EPS && p.at <= first + job.burst.within + EPS)) {
      return false;
    }
  }
  return true;
}

/**
 * What an action deals from the right side of the enemy: alone, and as the next step of its combo.
 * An action of an aspect as a player usually has it (`RotationAction.aspect`): Fire IV under Astral
 * Fire III, Fire III from Umbral Ice III.
 */
const alone = (a: RotationAction) => (a.positional?.potency ?? (a.potencyBy ? a.potencyBy.usual : a.potency)) * (a.aspect?.usual ?? 1);
const inCombo = (a: RotationAction) => (a.positional?.combo ?? a.comboPotency) * (a.aspect?.usual ?? 1);
/**
 * The cast time a search takes an action to have, as a player usually has it (`RotationAction.aspect`):
 * Fire III and Blizzard III cast from the other element's third stack, in half their 3.5 s. What makes
 * such a spell instant (Swiftcast, Triplecast) is worth nothing then, as it is for a spell whose cast
 * is shorter than its global cooldown.
 */
const usualCast = (a: RotationAction) => a.cast * (a.aspect?.cast ?? 1);

/** A weaponskill that only deals its potency: no combo, cost, status or gauge. */
function isPlain(a: RotationAction, job: RotationJob): boolean {
  return a.gcd && !a.comboFrom && !costsOf(job, a).length && !a.requires.length && !a.grant.length && !a.gain.length && !a.dot && !a.hits.length && !a.when.length && a.cd < 0;
}

/** Not an action that only makes sense on more enemies than there are. */
function worthUsing(action: RotationAction, job: RotationJob, cfg: SimConfig): boolean {
  // a ranged filler is never better than the first step of the combo
  if (isPlain(action, job) && !action.comboStarter && job.actions.some((o) => o !== action && o.gcd && o.comboStarter && !o.comboFrom && o.targets !== "all" && o.potency >= action.potency)) {
    return false;
  }
  if (action.targets !== "all" || action.dot || cfg.targets > 1) {
    return true;
  }
  // On one enemy an action that hits all of them is the weaker twin of one that hits one: the
  // same cost, the same statuses needed, the same place in a combo and the same recast.
  const needs = (a: RotationAction) => a.requires.filter((r) => !r.not).map((r) => r.statuses.join(",")).join(";");
  const costs = (a: RotationAction) => costsOf(job, a).map((c) => `${c.resource}:${c.amount}`).join(";");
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
  // (an ability kept for the start of a round of turns is not added: Fill places it with them)
  const abilities = pool.filter((a) => !a.gcd && !inBurst(job, a.id));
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
        if (to === i || passesTurn(job, steps, i, to)) {
          continue;
        }
        // (a step moved is no longer where its log had it: it loses its hold)
        const moved = steps.slice();
        moved.splice(i, 1);
        moved.splice(to, 0, withoutHold(steps[i]));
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
      // a move keeps an ability of the burst within its seconds after the turns begin
      if (better(s, bestScore) && (attempt.change.kind !== "move" || burstKept(job, cfg, candidate, attempt.change.to))) {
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
   * For a status some of whose spenders another status shuts out, and not all (Aetherhues II, which
   * Water in Blue cannot spend under Subtractive Palette and Thunder in Magenta can): what it is
   * worth while that other one is up, by its stacks. The first of the list that is up counts.
   */
  under: { shut: number; byStacks: number[] }[][];
  /**
   * For a status only abilities on a recast can use (Shadow Walker: Kunai's Bane and Meisui): the
   * timers of those, and how long before a timer's end a charge is back. The status is worth
   * nothing while none of them comes back before it ends. Null: something can always use it.
   */
  gate: ({ cd: number; back: number }[] | null)[];
  /** Potency of each follow-up that is ready, for each use left of it: what the least of the actions that need it adds. */
  ready: number[];
  /**
   * For a status whose use takes a gauge that only exists under it (Enshrouded: Communio takes a
   * Lemure Shroud): those gauges. With none of them left the status is worth nothing.
   */
  fuel: number[][];
  /**
   * For a status that a weaponskill used as soon as it can be grants again (`JobDef.onRecast`: a
   * Dancer's finishes and Last Dance Ready): the recasts of those weaponskills. Once one is back, the
   * next weaponskill is that one, and the status still up is lost to it: it is worth nothing then.
   */
  regrant: number[][];
  /** The steps that can follow each action of a combo, by action id: what standing in the combo is worth comes from them. */
  comboNext: Map<number, ComboOption[]>;
  /**
   * For a status with stacks that only weaponskills spend (Overheated: Blazing Shot): the
   * seconds the shortest of them takes, before speed. Only the stacks those can still spend
   * before it ends are worth anything. 0: not counted so.
   */
  spendable: number[];
  /** The statuses on the target that count weaponskills (Wildfire), and the timers of the actions that grant them. */
  detonate: { status: number; potency: number; max: number; duration: number; granters: { cd: number; back: number }[] }[];
  /** About what the job deals in potency a second. */
  pps: number;
  /**
   * For each hidden counter of what comes by chance: what its effect is worth, while a status is
   * up (-1: always). A counter is worth its fraction of that, never more.
   */
  procs: { status: number; value: number }[][];
  /**
   * The actions whose damage over time another one starts over (Caustic Bite and Stormbite, by Iron
   * Jaws), or that the job keeps up by casting it again (`DotDef.kept`: Dia).
   */
  kept: Set<number>;
  /**
   * Gauges that every action pays together, the same amount of each (a Red Mage's Black and White
   * Mana): only as much of each as the other holds can be spent. What one holds over the other is
   * worth `PAIR_OVER` of its worth, so a search keeps them near each other.
   */
  pairs: [number, number][];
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
  /** What it costs, and the statuses that pay for it instead: a step the gauges cannot pay for is worth nothing (a Red Mage's enchanted sword). */
  costs: { resource: number; amount: number }[];
  free: number[];
}

/**
 * What a global cooldown is worth when nothing special is up: the potency a weaponskill of the
 * job's basic cycle averages, counting what the combo brings with it. A Paladin's combo grants
 * three Atonement weaponskills and an instant Holy Spirit, a Warrior's fills the gauge for
 * Fell Cleave: those are part of the cycle, and their potency and global cooldowns are in.
 * Anything a weaponskill deals over this is what choosing it adds. A job that says what it is
 * (`JobDef.filler`: a Black Mage, each of whose spells has a cost) is taken at its word.
 */
function fillerPotency(job: RotationJob, cfg?: SimConfig): number {
  if (job.def.filler !== undefined) {
    return job.def.filler;
  }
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
    if (!starter.comboStarter || starter.comboFrom || job.chainKeeps[starter.chain] || starter.cd >= 0 || costsOf(job, starter).length || starter.requires.some((r) => !r.not)) {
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
          .filter((a) => a.cd < 0 && !a.requires.some((r) => !r.not) && costsOf(job, a).some((c) => c.resource === g.resource))
          .sort((x, y) => alone(y) - alone(x))[0];
        if (spender) {
          const uses = g.amount / costsOf(job, spender).find((c) => c.resource === g.resource).amount;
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
    // each with half of what a gauge adds to it. (Not one that puts damage over time on the enemy
    // or starts it over: a Bard's bites and Iron Jaws come every 45 seconds.)
    // (nor one that only exists as the next step of a combo: a Red Mage's Scorch and Resolution)
    const plain = weaponskills.filter(
      (a) =>
        alone(a) > 0 && a.cd < 0 && a.global <= 2.5 && !costsOf(job, a).some((c) => !c.bonus) && !a.requires.some((r) => !r.not && r.statuses.length === 1) &&
        !a.dot && !a.refresh.length && !a.mustCombo
    );
    const total = plain.reduce((sum, a) => sum + alone(a) + costsOf(job, a).reduce((more, c) => more + c.bonus / 2, 0), 0);
    best = plain.length ? total / plain.length : 0;
  }
  return best;
}

function worthOf(job: RotationJob, cfg: SimConfig): Worth {
  const filler = fillerPotency(job, cfg);
  // about what the job deals in potency a second (`Worth.pps`)
  const pps = (filler / scaledTime(cfg, 2.5)) * 2.5;
  const enemies = cfg.targets;
  const usable = job.actions.filter((a) => !a.utility && worthUsing(a, job, cfg));
  // a hit that is always critical or direct, in the potency of an ordinary one
  const sure = (critical: boolean, direct: boolean) => hitFactor(cfg.scale, 0, 0, critical, direct) / cfg.baseHit;
  // a pet's potency in that of the job's own hits: it counts its stats its own way
  const petRate = cfg.scale.action[0] > 0 ? cfg.scale.pet[0] / cfg.scale.action[0] : 0;
  /** What an action deals, all its hits: over an ordinary weaponskill when it takes the place of one. */
  const dealt = (a: RotationAction, potency: number, critical: boolean, direct: boolean) => {
    const hits = a.hits.reduce((sum, h) => sum + h.potency * targetFactor(h.targets, enemies), 0) * (a.pet ? petRate : 1);
    const later = (a.dot ? a.dot.potency * Math.floor(a.dot.duration / 3) : 0) + hits;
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
  /**
   * What holding a status is worth. `shut`: a status taken as up, which shuts out the actions that
   * need it not to be (-1: none). Water in Blue cannot spend Aetherhues II under Subtractive
   * Palette; Thunder in Magenta does then.
   */
  const statusWorth = (index: number, stacks: number, depth: number, shut = -1): number => {
    if (depth <= 0) {
      return 0;
    }
    const def = job.statuses[index];
    const one = (at: number) => {
      let best = 0;
      // What the actions that need and spend it give, over the ones they are shown in place of
      // (`inPlaceOf`). One that needs and spends another status as well (Thunder in Magenta, a stack
      // of Subtractive Palette besides Aetherhues II) counts only when no action spends this one
      // alone (Water in Blue); with nothing it is shown in place of, less what the other status is
      // worth and the time it takes over the usual global cooldown: what both give is not counted for each.
      const { list, single } = spenders(index, at, shut);
      for (const a of list) {
        const instead = inPlaceOf(a, index, depth - 1, shut);
        const besides = instead ?? (single ? 0 : timeOver(a) + coSpent(a, index).reduce((sum, c) => sum + statusWorth(c, 1, depth - 1, c === shut ? -1 : shut), 0));
        best = Math.max(best, net(a, depth - 1, shut) - besides);
      }
      for (const a of usable) {
        // a status that makes an action better is worth the difference; one that makes it free, the cost too
        const variant = a.when.find((v) => v.status === index && !v.keep);
        if (variant) {
          // (each of its hits: Refulgent Arrow under Barrage)
          const better = dealt(a, (variant.positional ?? variant.potency ?? alone(a)) * (variant.hits ?? 1), a.critical || !!variant.critical, a.direct || !!variant.direct);
          // (what it saves, but never more than the action gives when it is free: a stack of Magicked
          // Swordplay is worth no more than an Enchanted Riposte for nothing, with its Mana Stack)
          const saved = variant.free ? costsOf(job, a).reduce((sum, c) => sum + c.amount * resource[c.resource], 0) : 0;
          const free = variant.free ? Math.min(saved, Math.max(0, better + net(a, depth - 1, shut) - own(a) + saved)) : 0;
          // an action that could not be used without the status (it needs another one) is worth all
          // of it; not one whose other status will not come while this one lasts: the status is
          // only worth what it adds when that one does come
          const all = a.requires.some((r) => !r.not) && !comesLate(a, index);
          best = Math.max(best, better - Math.max(0, own(a)) * (all ? 0 : 1) + free);
        }
        // a status that pays a cost is worth what it saves
        for (const c of costsOf(job, a)) {
          if (c.freeWith === index) {
            best = Math.max(best, c.amount * resource[c.resource]);
          }
        }
      }
      for (const g of def.onGcdGain) {
        best += g.amount * resource[g.resource];
      }
      // the weaponskill a stack is spent on gets the potency the status adds (Overheated)
      best += def.weaponskillPotency || 0;
      if (def.swift) {
        // A stack that makes a spell instant (Swiftcast) is worth what the best spell it applies to
        // deals over the filler: only one whose cast takes its whole global cooldown, which the
        // stack frees for nothing else. Never less than nothing, and never more than using it gives.
        for (const a of usable) {
          if (a.gcd && a.kind === "spell" && a.cast > 0 && usualCast(a) >= a.global && (def.swift === true || def.swift.includes(a.id))) {
            best = Math.max(best, own(a));
          }
        }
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
    // stacks that say how strong it is (a Dancer's steps): one use, of that strength
    if (def.strength) {
      return one(stacks);
    }
    let total = 0;
    for (let at = 1; at <= stacks; at++) {
      total += one(at);
    }
    return total;
  };
  /** The action needs this status not to be up. */
  const shutOut = (a: RotationAction, status: number) => status >= 0 && a.requires.some((r) => r.not && r.statuses.includes(status));
  /** The other statuses an action needs and spends besides `index`: Subtractive Palette for Thunder in Magenta. */
  const coSpent = (a: RotationAction, index: number) =>
    a.consume.filter((c) => c !== index && a.requires.some((r) => !r.not && r.statuses.includes(c)));
  /**
   * The actions that need and spend `index` at its `at`-th stack, but those `shut` shuts out; of
   * them the ones that spend nothing else, when there are any (`single`).
   */
  const spenders = (index: number, at: number, shut: number) => {
    const all = usable.filter((a) => {
      const need = a.requires.find((r) => r.statuses.includes(index) && !r.not);
      return need && (!need.stacks || need.stacks === at) && a.consume.includes(index) && !shutOut(a, shut);
    });
    const single = all.filter((a) => !coSpent(a, index).length);
    return { list: single.length ? single : all, single: single.length > 0 };
  };
  /**
   * What the seconds of global cooldown an action takes over an ordinary one are worth: at the rate
   * a search counts time at, the job's whole damage a second, the filler's and what abilities add
   * to it (weaponskills are about 60% of a job's damage). The Cyan line's 3.3 s and Comet in Black's.
   */
  const timeOver = (a: RotationAction) =>
    a.gcd && a.global > 2.5 ? ((scaledTime(cfg, a.global) - scaledTime(cfg, 2.5)) * filler) / scaledTime(cfg, 2.5) / 0.6 : 0;
  const positives = (a: RotationAction, index: number) =>
    a.requires.filter((r) => !r.not && !r.statuses.includes(index)).map((r) => `${r.statuses.join(",")}:${r.stacks}`).sort().join(";");
  const grantsOf = (a: RotationAction) => a.grant.map((g) => g.status).sort().join(",");
  /**
   * What the action `a`, which needs and spends `index` and takes a longer global cooldown, is
   * shown in place of while `index` is up: an action with potency and a shorter global cooldown
   * that needs `index` not to be up, needs the same besides, grants the same and spends nothing `a`
   * does not (Blizzard in Cyan, 3.3 s under Subtractive Palette, in the place of Fire in Red; Comet
   * in Black, under Monochrome Tones, in the place of Holy in White). Holding `index` is worth only
   * what `a` adds over that one, less the time it takes over it: else holding it is worth more than
   * using it gives. This returns what to take off `net(a)`, null for none.
   */
  const inPlaceOf = (a: RotationAction, index: number, depth: number, shut: number): number | null => {
    const others = usable.filter(
      (b) =>
        b !== a && b.gcd === a.gcd && alone(b) > 0 && timeOver(a) > timeOver(b) && !shutOut(b, shut) &&
        b.requires.some((r) => r.not && r.statuses.includes(index)) && positives(b, index) === positives(a, index) &&
        grantsOf(b) === grantsOf(a) && b.consume.every((c) => a.consume.includes(c))
    );
    if (!others.length) {
      return null;
    }
    return Math.max(...others.map((b) => net(b, depth, shut) + timeOver(a) - timeOver(b)));
  };
  /** What using an action adds beyond the weaponskill it takes the place of: damage, gauge, statuses, less its cost. */
  const net = (a: RotationAction, depth: number, shut = -1): number => {
    let value = own(a);
    for (const g of a.gain) {
      // what comes only under a status, or on a critical hit, is not counted on; by chance, at its chance
      // (nor what goes to a gauge others fill as well, Esprit: a search counts only part of it as
      // held, so what holding the action is worth would be more than using it gives)
      const shared = job.resources[g.resource].heldUpTo !== undefined;
      // (nor what goes by the stacks of a status: the MP of an ice spell, which comes under Umbral Ice only)
      value += g.when.length || g.onCritical || shared || g.byStacks ? 0 : g.amount * resource[g.resource] * (g.proc >= 0 ? g.chance : 1);
    }
    for (const g of a.grant) {
      if (!g.extend && !g.addStack) {
        value += statusWorth(g.status, (g.stacks ?? job.statuses[g.status].stacks) || 0, depth, shut) * (g.proc >= 0 ? g.chance : 1);
      }
    }
    for (const c of costsOf(job, a)) {
      value -= c.amount * resource[c.resource];
    }
    // the recast it takes off an attack (Blazing Shot off Double Check): that share of a use of it
    for (const r of a.reduce) {
      const other = job.actions.find((o) => o.cd === r.cd && !o.gcd && o.potency > 0);
      value += other ? (r.seconds / other.recast) * other.potency * targetFactor(other.targets, enemies) : 0;
    }
    return value;
  };
  /**
   * What the steps that can only follow `a` in its combo add, the best of them each time, when they
   * cost nothing a search counts: Scorch and Resolution after Verflare. The gauge `a` takes pays for them too.
   */
  const follow = (a: RotationAction, depth = 4): number => {
    const next = usable.filter((n) => n.gcd && n.comboFrom && n.comboFrom === a.comboAs && n.mustCombo && !costsOf(job, n).length);
    return depth > 0 && next.length ? Math.max(0, ...next.map((n) => dealt(n, inCombo(n), n.critical, n.direct) + follow(n, depth - 1))) : 0;
  };
  // a gauge whose worth the job says (`ResourceDef.worth`: a Black Mage's MP and Umbral Hearts) is taken at its word
  job.resources.forEach((r, index) => {
    if (r.worth !== undefined) {
      resource[index] = r.worth;
    }
  });
  for (let pass = 0; pass < 2; pass++) {
    job.resources.forEach((r, index) => {
      // a gauge a refill ability fills (MP) is worth nothing to a search: see `costsOf`
      if (refilled(job, index) || r.worth !== undefined) {
        return;
      }
      const paid = (a: RotationAction) => costsOf(job, a).filter((c) => !c.bonus);
      const granted = (a: RotationAction) =>
        a.grant.reduce((sum, g) => sum + (g.extend || g.addStack ? 0 : statusWorth(g.status, (g.stacks ?? job.statuses[g.status].stacks) || 0, 2) * (g.proc >= 0 ? g.chance : 1)), 0);
      // A gauge that only holds something under a status (Lemure Shroud and Enshrouded): needing
      // that status is no obstacle, and the action that ends it (Communio) is not what a unit of
      // the gauge is worth; that one counts for the status. So for one that belongs to a status (a
      // song's Repertoire): Pitch Perfect needs the Wanderer's Minuet.
      const under = r.needsStatus;
      const belongs = (q: { statuses: number[] }) => r.underStatuses.some((u) => q.statuses.includes(u.status));
      const all = usable.filter(
        (a) => paid(a).some((c) => c.resource === index) && !a.requires.some((q) => !q.not && q.status !== under && !belongs(q)) && !(under >= 0 && a.consume.includes(under))
      );
      // an action that takes one gauge says what that gauge is worth
      const spenders = all.filter((a) => paid(a).length === 1);
      // always there to spend it: a weaponskill, or an ability whose recast is a moment
      const always = spenders.filter((a) => a.cd < 0 || (!a.gcd && a.recast <= 2.5));
      let best = 0;
      for (const a of always.length ? always : spenders) {
        const cost = paid(a)[0];
        // A gauge that is lost when its status ends (`needs`), spent by one that takes longer than
        // the usual global cooldown (Ruby Rite's 3 s, for Fire Attunement): the search counts the
        // time over at its going rate, about `pps` a second, so a point is worth that much less.
        // Else holding it is worth more than spending it, and the search holds it until it is gone.
        const longer = under >= 0 && a.gcd && a.global > 2.5 ? (a.global - 2.5) * pps : 0;
        // (with the steps that can only follow it in its combo: Scorch and Resolution for a Mana Stack)
        let point = (own(a) + granted(a) - longer + follow(a)) / cost.amount;
        if (!a.gcd && a.recast <= 2.5 && !alone(a)) {
          // An ability that deals nothing and is always there to spend it, for the statuses it grants
          // (Subtractive Palette): a point is worth a little less than what it makes of it, as held
          // statuses are, so the search spends the gauge when it can rather than hold it to the cap.
          point *= HELD;
        }
        if (cost.growHits) {
          // A gauge taken whole that makes a pet's hits grow (the Queen's Battery): a point over
          // the least it takes adds what the line of growth gives. A point is worth the smaller of
          // the two, so holding it is never worth more than spending it.
          point = Math.min(point, ((cost.growHits - 1) * own(a)) / Math.max(1, r.max - cost.amount));
        }
        if (cost.growTo) {
          // A gauge taken whole that makes the action's own potency grow (Apex Arrow's Soul Voice):
          // a point is worth the smaller of what the line of growth adds for it and its share of
          // spending a full gauge, so holding it is never worth more than spending it.
          const full = dealt(a, cost.growTo, a.critical, a.direct) + granted(a);
          point = Math.min(full / r.max, (cost.growTo - alone(a)) / Math.max(1, r.max - cost.amount));
        }
        if (cost.byAmount) {
          // taken whole for the potency of a table (Pitch Perfect): a point is worth its share of the
          // table's last row, which is what the gauge full gives
          point = cost.byAmount[cost.byAmount.length - 1] / cost.byAmount.length;
        }
        best = Math.max(best, point);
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
      // A combo each step of which costs the same gauges (a Red Mage's enchanted sword: Black and
      // White Mana): a point of them is worth what the whole combo deals over the filler in the time
      // it takes, with what it fills (Mana Stacks, for the finishers), shared over every point the
      // combo costs. Never more than that: a step of it alone is worth less.
      const gauges = (a: RotationAction) => paid(a).map((c) => c.resource).sort().join(",");
      for (const starter of usable) {
        if (!starter.gcd || starter.comboFrom || !starter.comboStarter || paid(starter).length < 2 || !paid(starter).some((c) => c.resource === index)) {
          continue;
        }
        let value = 0;
        let points = 0;
        for (let step = starter, n = 0; step && n < 6; n++) {
          // (over the filler of one global cooldown each, as a combo in progress is counted: a search
          // counts the time a step takes itself, as lines go by what they deal over the going rate)
          value += dealt(step, step === starter ? alone(step) : inCombo(step), step.critical, step.direct);
          value += step.gain.filter((g) => !g.when.length && !g.onCritical && g.proc < 0).reduce((sum, g) => sum + g.amount * resource[g.resource], 0);
          points += paid(step).reduce((sum, c) => sum + c.amount, 0);
          const from = step;
          step = usable.filter((x) => x.gcd && x.comboFrom && x.comboFrom === from.comboAs && gauges(x) === gauges(starter)).sort((x, y) => inCombo(y) - inCombo(x))[0];
        }
        best = Math.max(best, value / points);
      }
      // A gauge an action can do without, but deals more with (a Monk's Fury, Kazematoi): what
      // it adds, less what the action gives up against the best other weaponskill in its place.
      const place = (a: RotationAction) => `${a.gcd}|${a.comboFrom}|${a.requires.filter((r) => !r.not).map((r) => r.statuses.join(",")).join(";")}`;
      for (const a of usable) {
        const cost = costsOf(job, a).find((c) => c.resource === index && c.bonus && !c.all);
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
      const sets = usable.filter((a) => a.spend?.exactly && a.spend.of.includes(index) && !a.requires.some((q) => !q.not) && !costsOf(job, a).some((c) => !c.bonus));
      const largest = sets.sort((x, y) => y.spend.exactly - x.spend.exactly)[0];
      if (largest) {
        const follow = usable.filter((a) => a.comboFrom === largest.comboAs).reduce((most, a) => Math.max(most, dealt(a, inCombo(a), a.critical, a.direct)), 0);
        best = Math.max(best, (own(largest) + follow) / largest.spend.exactly);
      }
      resource[index] = Math.max(0, best);
    });
  }

  const tableOf = (index: number, shut: number) => {
    const byStacks = [Math.max(0, statusWorth(index, 0, 4, shut))];
    for (let stacks = 1; stacks <= (job.statuses[index].stacks || 0); stacks++) {
      byStacks.push(Math.max(0, statusWorth(index, stacks, 4, shut)));
    }
    return byStacks;
  };
  const status = job.statuses.map((_, index) => tableOf(index, -1));
  // The statuses that shut out some of the actions that spend a status, not all of them (Subtractive
  // Palette shuts out Water in Blue, not Thunder in Magenta): what holding it is worth while each is up.
  const under = job.statuses.map((_, index) => {
    const spending = usable.filter((a) => a.consume.includes(index) && a.requires.some((r) => !r.not && r.statuses.includes(index)));
    const named = [...new Set(spending.flatMap((a) => a.requires.filter((r) => r.not).flatMap((r) => r.statuses)))];
    return named.filter((s) => s !== index && spending.some((a) => !shutOut(a, s))).map((shut) => ({ shut, byStacks: tableOf(index, shut) }));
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
    return job.resources.filter((r) => r.needsStatus === index && users.some((a) => costsOf(job, a).some((c) => c.resource === r.index))).map((r) => r.index);
  });

  // standing in a combo is worth what its next steps add over ordinary weaponskills: which of
  // them, and how much of what they fill still fits in the gauges, depends on the moment (held)
  const comboNext = new Map<number, ComboOption[]>();
  for (const next of usable) {
    // (a step that spends a status it needs is not counted here: the stacks it spends carry what it
    // gives, and counting it twice would make it worth more to hold than to use; the hammers of Hammer Time)
    if (!next.comboFrom || next.consume.some((c) => next.requires.some((r) => !r.not && r.statuses.includes(c)))) {
      continue;
    }
    let fixed = dealt(next, inCombo(next), next.critical, next.direct);
    for (const g of [...next.grant, ...next.comboGrant]) {
      if (!g.extend && !g.addStack) {
        fixed += statusWorth(g.status, (g.stacks ?? job.statuses[g.status].stacks) || 0, 3);
      }
    }
    for (const c of costsOf(job, next)) {
      fixed -= c.bonus ? 0 : c.amount * resource[c.resource];
    }
    const option: ComboOption = {
      as: next.comboAs,
      fixed,
      gains: [...next.gain, ...next.comboGain].filter((g) => !g.when.length && !g.onCritical).map((g) => ({ resource: g.resource, amount: g.amount })),
      dot: next.dot ? next.id : 0,
      costs: costsOf(job, next).filter((c) => !c.bonus).map((c) => ({ resource: c.resource, amount: c.amount })),
      free: next.when.filter((v) => v.free).map((v) => v.status),
    };
    comboNext.set(next.comboFrom, [...(comboNext.get(next.comboFrom) || []), option]);
  }
  // weaponskills are about 60% of a job's damage; abilities and auto-attacks the rest
  const regrant = job.statuses.map((_, index) =>
    // (not one without a recast of its own, used as soon as its cost is there: no timer says when it is back)
    job.onRecast.map((id) => job.byId.get(id)).filter((a) => a.cd >= 0 && a.grant.some((g) => g.status === index && !g.extend && !g.addStack)).map((a) => a.cd)
  );
  // A follow-up several actions share (a Coil's two Bites, either one of which may take the last use
  // left) is worth what the least of them adds: what Twinfang Bite adds counts the venom it grants
  // Twinblood Bite, and with one use left after it that is more than the Twinblood Bite it leaves gives.
  // Not what one of them grants only under a status (`Grant.whenStatus`): a Bite grants the other
  // venom only after its own Coil, so the Bite left after the other one grants nothing, and spends
  // the venom held for it. Counted, the use left and that venom would be worth more held than the
  // Bite deals, and the search would leave it.
  const unsure = (a: RotationAction) =>
    a.grant
      .filter((g) => g.whenStatus >= 0 && !g.extend && !g.addStack)
      .reduce((sum, g) => sum + statusWorth(g.status, (g.stacks ?? job.statuses[g.status].stacks) || 0, 3) * (g.proc >= 0 ? g.chance : 1), 0);
  const ready = job.ready.map((_, index) => {
    const nets = usable.filter((a) => a.needsReady === index).map((a) => net(a, 3) - unsure(a));
    return nets.length ? Math.max(0, Math.min(...nets)) : 0;
  });
  const spendable = job.statuses.map((def, index) => {
    const users = usable.filter((a) => a.consume.includes(index) && a.requires.some((r) => r.statuses.includes(index) && !r.not));
    return def.stacks && def.weaponskillPotency && users.length && users.every((a) => a.gcd) ? Math.min(...users.map((a) => a.global)) : 0;
  });
  const detonate = job.statuses
    .filter((def) => def.detonate)
    .map((def) => ({
      status: def.index,
      potency: def.detonate.potency,
      max: def.detonate.max,
      duration: def.duration,
      granters: job.actions.filter((a) => a.cd >= 0 && a.grant.some((g) => g.status === def.index)).map((a) => ({ cd: a.cd, back: (a.charges - 1) * a.recast })),
    }));
  // what the effect of each hidden counter is worth: a status granted, a gauge filled, a tick of a status
  const procs = job.procs.map(() => [] as { status: number; value: number }[]);
  for (const a of job.actions) {
    for (const g of [...a.grant, ...a.comboGrant]) {
      if (g.proc >= 0) {
        procs[g.proc].push({ status: -1, value: status[g.status][Math.min((g.stacks ?? job.statuses[g.status].stacks) || 0, status[g.status].length - 1)] });
      }
    }
    for (const g of [...a.gain, ...a.comboGain]) {
      if (g.proc >= 0) {
        procs[g.proc].push({ status: -1, value: g.amount * resource[g.resource] });
      }
    }
  }
  for (const def of job.statuses) {
    if (def.tickProc >= 0) {
      let value = def.tickGain.reduce((sum, g) => sum + g.amount * resource[g.resource], 0);
      for (const r of def.tickReduce) {
        // the recast it takes off an attack: that share of a use of it
        const other = job.actions.find((o) => o.cd === r.cd && !o.gcd && o.potency > 0);
        value += other ? (r.seconds / other.recast) * other.potency * targetFactor(other.targets, enemies) : 0;
      }
      procs[def.tickProc].push({ status: def.index, value });
    }
  }
  // (and the ones the job keeps up by casting them again: else ticks to come count as dealt, and a
  // search casts Dia again with most of it left)
  const kept = new Set([...job.actions.flatMap((a) => a.refresh), ...job.actions.filter((a) => a.dot?.kept).map((a) => a.id)]);
  // the gauges paid together, the same of each, by every action that pays either
  const pairs: [number, number][] = [];
  const amountIn = (a: RotationAction, r: number) => costsOf(job, a).filter((c) => c.resource === r && !c.bonus).reduce((sum, c) => sum + c.amount, 0);
  job.resources.forEach((_, x) => {
    job.resources.forEach((__, y) => {
      const payers = usable.filter((a) => amountIn(a, x) > 0 || amountIn(a, y) > 0);
      if (x < y && !refilled(job, x) && payers.length && payers.every((a) => amountIn(a, x) === amountIn(a, y))) {
        pairs.push([x, y]);
      }
    });
  });
  return { resource, status, under, gate, fuel, regrant, ready, comboNext, spendable, detonate, pps, procs, kept, pairs };
}

/** How much more a hit at `at` deals than a plain one, from the party's buffs. */
function partyGain(cfg: SimConfig, at: number): number {
  const buffs = buffsAt(cfg.buffs, at);
  return (buffs.damage * expectedHitFactor(cfg.scale, buffs.critical, buffs.directHit)) / cfg.baseHit;
}

/** What is held loses a little against what is dealt, so nothing is held without a reason. */
const HELD = 0.97;
/** What a point one gauge of a pair holds over the other is worth, of a point's worth (`Worth.pairs`). */
const PAIR_OVER = 0.5;
/** Seconds ahead a buff is worth holding for. */
const HOLD_AHEAD = 12;
/**
 * Seconds ahead the ticks of damage over time an action starts over (a Bard's bites, by Iron
 * Jaws) are counted whole; after that, only what their buffs add over a plain hit. Kept up all
 * the time, they tick as often whenever they are started over: what having them is worth is
 * not having to put them on again soon, and the buffs they were put on with.
 */
const KEPT_AHEAD = 15;

function held(sim: Sim, worth: Worth): number {
  const cfg = sim.cfg;
  const s = sim.state;
  const at = Math.max(0, s.gcdAt);
  let potency = 0;
  for (let i = 0; i < s.res.length; i++) {
    // (a gauge that only holds something under a status is empty once the status is over, and so
    // is one that belongs to a status)
    const resource = cfg.job.resources[i];
    const under = resource.needsStatus;
    if ((under < 0 || s.until[under] > at) && (!resource.underStatuses.length || resource.underStatuses.some((u) => s.until[u.status] > at))) {
      // (of a gauge others fill as well, only what leaves room for them: Esprit from the party)
      potency += Math.min(s.res[i], resource.heldUpTo ?? Infinity) * worth.resource[i];
    }
  }
  // gauges paid together: what one holds over the other is worth less (Black and White Mana)
  for (const [x, y] of worth.pairs) {
    const over = Math.abs(s.res[x] - s.res[y]);
    potency -= over * (1 - PAIR_OVER) * worth.resource[s.res[x] > s.res[y] ? x : y];
  }
  for (let i = 0; i < s.until.length; i++) {
    const gate = worth.gate[i];
    // (a second to spare: the ability is woven, not used the moment it is back)
    const fuel = worth.fuel[i];
    // (nor one the next weaponskill grants again: a Dancer's Last Dance Ready before a finish)
    const lost = worth.regrant[i].some((cd) => s.cdEnd[cd] <= at + EPS);
    if (s.until[i] > at && !lost && (!gate || gate.some((g) => s.cdEnd[g.cd] - g.back <= s.until[i] - 1)) && (!fuel.length || fuel.some((r) => s.res[r] > 0))) {
      // stacks only weaponskills spend: those that do not start before it ends are lost
      const step = worth.spendable[i] ? scaledTime(cfg, worth.spendable[i]) : 0;
      const stacks = step ? Math.min(s.stacks[i], Math.ceil((s.until[i] - at) / step - EPS)) : s.stacks[i];
      // (what it is worth while a status that shuts out some of its spenders is up: Aetherhues II under Subtractive Palette)
      const table = worth.under[i].find((u) => s.until[u.shut] > at)?.byStacks ?? worth.status[i];
      potency += table[Math.min(stacks, table.length - 1)];
    }
  }
  for (let i = 0; i < s.ready.length; i++) {
    potency += s.ready[i] * worth.ready[i];
  }
  // a hidden counter of what comes by chance: its fraction of what its effect is worth
  for (let i = 0; i < s.procs.length; i++) {
    if (s.procs[i] > 0) {
      const values = worth.procs[i].filter((p) => p.status < 0 || s.until[p.status] > at).map((p) => p.value);
      potency += s.procs[i] * Math.max(0, ...values);
    }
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
      // (by its stacks, for one that goes by them: Radiant Finale)
      const gain = status.gains ? (s.stacks[status.index] >= 1 ? status.gains[Math.min(s.stacks[status.index], status.gains.length) - 1] : 1) : status.gain;
      potency += left * worth.pps * (gain - 1);
    }
  }
  // and so is the potion, for the time it has left
  if (cfg.potionStatus >= 0 && s.until[cfg.potionStatus] > at) {
    potency += Math.min(30, s.until[cfg.potionStatus] - at) * worth.pps * (cfg.scale.action[1] / cfg.scale.action[0] - 1);
  }
  // holding pays when a buff is about to start and none is up
  const soon = Math.max(partyGain(cfg, at + HOLD_AHEAD / 2), partyGain(cfg, at + HOLD_AHEAD));
  const rate = partyGain(cfg, at) > 1 + EPS ? HELD : Math.max(HELD, soon * 0.99);
  // A damage status of the job's that never ends (Enochian, no duration): it is up for good, so every
  // hit of the job's own to come has it. Else the ticks of High Thunder count for less than they deal,
  // and holding Thunderhead looks better than casting it.
  let forever = 1;
  for (const status of cfg.damageStatuses) {
    if (!cfg.job.statuses[status.index].duration && !status.byStacks && s.until[status.index] > at) {
      forever *= status.damage;
    }
  }
  // hits on their way (a pet's, damage over time) are as good as dealt
  let coming = 0;
  for (const p of s.pending) {
    if (p.grant < 0 && !p.gain && p.detonate === undefined && p.tick === undefined && p.expire === undefined && p.at < cfg.fight) {
      const plain = p.potency * cfg.scale[p.kind][0] * cfg.baseHit * (p.own ? forever : 1);
      if (worth.kept.has(p.dotOf)) {
        // damage over time that is started over: whole for a while, then what its buffs add
        const real = p.factor >= 0 ? p.potency * cfg.scale[p.kind][Math.max(0, p.potion)] * p.factor : plain;
        coming += p.at - at <= KEPT_AHEAD ? real : Math.max(0, real - plain);
      } else {
        coming += plain;
      }
    }
  }
  // A status on the target that counts weaponskills (Wildfire), worth what it deals at the
  // least, never a critical nor a direct hit: the stacks it has are as good as dealt, and while it
  // lasts the weaponskills still to come in it are held (the Blazing Shots Overheated has left,
  // then ordinary ones). Ready to be used, it is held as what ordinary weaponskills put in it, less
  // than they do. Used with a Hypercharge window it is worth more at once: that decides where it goes.
  const gcd = scaledTime(cfg, 2.5);
  for (const d of worth.detonate) {
    const each = d.potency * cfg.scale.dot[0];
    const ends = s.until[d.status];
    if (ends > at - EPS || s.pending.some((p) => p.detonate === d.status)) {
      if (ends < cfg.fight) {
        const fits = ends >= at - EPS ? weaponskillsUntil(sim, worth, at, ends) : 0;
        coming += s.stacks[d.status] * each + Math.min(d.max - s.stacks[d.status], fits) * each * rate;
      }
    } else if (at + d.duration < cfg.fight && d.granters.some((g) => s.cdEnd[g.cd] - g.back <= at + EPS)) {
      coming += Math.min(d.max, Math.floor(d.duration / gcd + EPS)) * each * rate;
    }
  }
  return potency * cfg.perPotency * rate + coming;
}

/**
 * How many weaponskills start from `at` until `ends`, the moment itself included: first the ones
 * the stacks of a status pay for in their shorter time (Blazing Shot under Overheated), then
 * ordinary ones.
 */
function weaponskillsUntil(sim: Sim, worth: Worth, at: number, ends: number): number {
  const s = sim.state;
  let count = 0;
  let next = at;
  worth.spendable.forEach((step, index) => {
    if (step > 0 && s.stacks[index] > 0 && s.until[index] > at) {
      const time = scaledTime(sim.cfg, step);
      const fast = Math.min(s.stacks[index], Math.ceil((s.until[index] - at) / time - EPS), Math.floor((ends - next) / time + EPS) + 1);
      count += Math.max(0, fast);
      next += Math.max(0, fast) * time;
    }
  });
  return next <= ends + EPS ? count + Math.floor((ends - next) / scaledTime(sim.cfg, 2.5) + EPS) + 1 : count;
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
  const at = Math.max(0, s.gcdAt);
  let best = 0;
  for (const option of options) {
    if (!option.free.some((status) => s.until[status] > at) && option.costs.some((c) => s.res[c.resource] < c.amount - EPS)) {
      // the gauges cannot pay for it (as they are now: what comes before it may still fill them)
      continue;
    }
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
    s.procs.map((v) => v.toFixed(3)).join(","),
  ].join("|");
}

/**
 * Adds steps to the opener or the loop of `doc` until the part is `length` seconds long.
 * What is there stays as it is. The potion is never added: when to drink it is the user's call.
 */
export function fill(job: RotationJob, given: RotationDoc, options: FillOptions): FillResult {
  // a rotation with nothing yet starts with the cast the job starts a fight with (`JobDef.precast`)
  const doc = job.def.precast?.length && !(given.prepull || []).length && !given.steps.length ? { ...given, prepull: job.def.precast.map((s) => ({ ...s })) } : given;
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
    return { doc: given, added: 0 };
  }

  // A loop may come out a few weaponskills shorter or longer than asked for: a Dragoon's ten
  // weaponskills do not go into two minutes a whole number of times, and a loop that ends in
  // the middle of a combo cannot start again. So the search runs a little past the length, and
  // every place it can be cut near it is a loop to judge.
  const gcd = scaledTime(cfg, 2.5);
  const slack = newLoop && target < cfg.fight - EPS ? LOOP_SLACK * gcd : 0;
  const length = target - from;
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
  const withAdded = (c: { before: RotationStep[]; added: RotationStep[] }): RotationDoc =>
    opener
      ? withSteps(doc, [...doc.steps.slice(0, loopStart), ...c.added, ...doc.steps.slice(loopStart)], loopStart + c.added.length)
      : hasLoop
        ? withSteps(doc, [...doc.steps, ...c.added], loopStart)
        : withSteps(doc, [...doc.steps, ...c.before, ...c.added], doc.steps.length + c.before.length);
  /** The best of the lines found, put right if none works as it is. `level`: a new loop is searched to give back the gauge it takes. */
  const choose = (level: boolean): Made | undefined => {
    const lines = search(job, world, start, target + slack, beam, level ? target - slack : Infinity);
    // each candidate: what joins the opener, what joins the part that is filled, and how many
    // weaponskills it is off the length asked for
    const candidates: { before: RotationStep[]; added: RotationStep[]; cut: number }[] = [];
    lines.slice(0, newLoop ? 3 : lines.length).forEach((line) => cuts(start, line, target, slack, gcd).forEach((c) => candidates.push({ before: [], ...c })));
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
        const next = search(job, world, again, goal + slack - EPS, beam, level ? goal - slack : Infinity);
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
      // (for a job whose loop goes by a long recast, the first six: its procs at their average rate drift a
      // little from pass to pass, so few of its loops repeat as they are)
      const near = [...new Set([...made.filter((m) => !m.before).slice(0, 2), ...made.slice(0, paced(job) ? 6 : 1)])];
      pick = near
        .map((m) => {
          const fixed = repaired(job, world, m.doc, first);
          return { ...m, doc: fixed, score: evaluate(fixed, world) as Score };
        })
        // (for a job whose loop goes by a long recast, the one that deals most: a loop from the opener's end
        // put right can lose more than a shorter opener is worth, a Bard's bites for one)
        .sort(paced(job) ? (x, y) => x.score.errors - y.score.errors || y.score.damage - x.score.damage : order)[0];
    }
    return pick;
  };
  let pick = choose(false);
  if (newLoop && pick?.score.errors) {
    // Still not right after that: the loop takes more gauge than it gives back, so a later pass
    // runs out (a Machinist's Heat in four minutes). It is searched again to end each pass with
    // the gauge it began with, and taken if it does better.
    const level = choose(true);
    if (level && order(level, pick) < 0) {
      pick = level;
    }
  }
  let best: RotationDoc | null = pick ? pick.doc : null;
  let bestScore: Score | null = pick ? pick.score : null;
  if (best) {
    bestScore = evaluate(best, cfg);
  }
  if (best && !opener) {
    best = withLoopPotion(job, cfg, best, bestScore);
  }
  return best ? { doc: best, added: best.steps.length - doc.steps.length } : { doc: given, added: 0 };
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
  // a job whose loop goes by a long recast: the loop is as long as asked or one weaponskill longer,
  // since that action comes round only then (a Bard's Minuet, a Dancer's Technical Step)
  const [low, high] = paced(job) ? [goal, goal + gcd] : [goal - slack, goal + slack];
  const add = (count: number) => {
    const time = Math.max(0, sim.state.gcdAt);
    if (count > 0 && time >= low - EPS && time <= high + EPS) {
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
      steps.splice(to, 0, withoutHold(now.steps[i]));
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
 * The rotation with the potion in its loop where it adds most over the fight, each place tried by
 * playing the whole fight; the rotation as it is when no place adds more. Where the loop starts,
 * the potion of the opener is still on its recast, so the search above mostly leaves it out. When
 * it puts one in (found in a later pass, where the potion is ready again), its place is only as good
 * as what the search takes the potion to be worth while it is up, which is a guess (see `search`):
 * that one is tried at every other place of the loop too, and stays where it is when none adds
 * more. An Astrologian's then comes just before Lightspeed, not half a minute into the pass. A loop
 * with more than one potion is left as it is.
 */
function withLoopPotion(job: RotationJob, cfg: SimConfig, doc: RotationDoc, score: Score): RotationDoc {
  const placed = doc.steps.map((s, i) => (i >= doc.loopStart && s.a === POTION ? i : -1)).filter((i) => i >= 0);
  if (!job.byId.has(POTION) || placed.length > 1) {
    return doc;
  }
  // (the loop without the one the search placed, if it did)
  const without = placed.length ? withSteps(doc, doc.steps.filter((_, i) => i !== placed[0]), doc.loopStart) : doc;
  let best = doc;
  let bestScore = score;
  for (let i = without.loopStart + 1; i <= without.steps.length; i++) {
    if (i === placed[0]) {
      continue;
    }
    const steps = without.steps.slice();
    steps.splice(i, 0, { a: POTION });
    const candidate = withSteps(without, steps, without.loopStart);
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
 * `target`, best first. A line past `loopEnds` (where a new loop can be cut) is judged as a loop
 * too: by how far its gauges are from what they were at `start`.
 */
function search(job: RotationJob, cfg: SimConfig, start: Sim, target: number, width: number, loopEnds = Infinity): RotationStep[][] {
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
  // the actions that take turns (a Bard's songs): one in its turn comes in the first ability
  // slot at or after it, the first of the weave or, when its turn falls between the two, the second
  // (or the first, when it waits there for its recast to end at its turn: the Minuet)
  const turnWeaves = new Map<number, { first: RotationAction[][]; second: RotationAction[][] }>(
    job.order.map((o) => {
      const action = job.byId.get(o.action);
      return [o.action, { first: [[action], ...abilities.map((second) => [action, second])], second: abilities.map((first) => [first, action]) }];
    })
  );
  // the refill abilities (`JobDef.refill`: Lucid Dreaming) are in no ordinary weave: the first that is
  // due goes first, alone, or before an ordinary ability or the next refill ability that is due
  const refillWeaves = (due: RotationAction[]) => [[due[0]], ...abilities.map((second) => [due[0], second]), ...(due.length > 1 ? [[due[0], due[1]]] : [])];
  /** Every weave that fits after `sim` without making the next weaponskill late. */
  const woven = (sim: Sim, steps: RotationStep[], seen: Set<string>): Line[] => {
    const turn = nextTurn(sim);
    const slot = Math.max(0, sim.state.free);
    if (turn && turn.at <= Math.max(0, sim.state.gcdAt) + EPS) {
      const weaves = turnWeaves.get(turn.action);
      const list = turn.at <= slot + EPS ? weaves.first : [...weaves.first, ...weaves.second];
      const inTurn = tryWeaves(sim, steps, seen, list, turn);
      // (one that cannot be used yet waits for the next weave)
      if (inTurn.usable) {
        return inTurn.lines;
      }
    }
    // the abilities kept for the start of a round of turns that are ready, once it has begun: as
    // many of them as fit in this weave, the way a player uses a burst. Before a refill ability: one
    // that took a slot of the burst would push the rest of it later, and with an ability on a long
    // recast (Divination) every burst after it
    const due = burstDue(sim);
    if (due.length) {
      const both = Math.min(due.length, 2);
      // (the first of them in the order they are listed: a Bard's Battle Voice and Radiant Finale, then Raging Strikes)
      const first = due.slice(0, both);
      const inBurst = tryWeaves(sim, steps, seen, weaves.filter((w) => w.length >= both && first.every((id) => w.slice(0, both).some((a) => a.id === id))));
      if (inBurst.usable) {
        return inBurst.lines;
      }
    }
    // the refill abilities due while their gauge is low: the first of them in the first slot of this
    // weave, waiting there for its recast when it comes ready within the gap
    const refills = job.refill.length ? refillsDue(sim) : [];
    if (refills.length) {
      const refilledLines = tryWeaves(sim, steps, seen, refillWeaves(refills));
      if (refilledLines.usable) {
        return refilledLines.lines;
      }
    }
    return tryWeaves(sim, steps, seen, weaves).lines;
  };
  /**
   * The lines of the weaves of `list` that fit; `usable`: one did, whether or not another line had
   * come to the same. `turn`: the action whose turn it is is not used before it.
   */
  const tryWeaves = (sim: Sim, steps: RotationStep[], seen: Set<string>, list: RotationAction[][], turn?: { action: number; at: number }): { lines: Line[]; usable: boolean } => {
    const result: Line[] = [];
    let usable = false;
    for (const weave of list) {
      const after = weave.length ? fork(sim) : sim;
      let ok = true;
      for (const ability of weave) {
        // (a form of a button that would be played as another one is not tried: that one is)
        const report: UseReport = {};
        ok = ok && burstOpen(after, ability) && !overwrites(after, ability) && use(after, ability, { a: ability.id }, undefined, undefined, report) === USED && report.played === ability;
        // (not before its turn)
        ok = ok && !(turn?.action === ability.id && after.state.cdEnd[ability.cd] - ability.recast < turn.at - EPS);
      }
      if (!ok || (weave.length && after.state.free > Math.max(0, after.state.gcdAt) + EPS)) {
        continue;
      }
      usable = true;
      const key = stateKey(after.state);
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      // judged at the same moment as the others: what has landed by the next weaponskill
      const judged = fork(after);
      advance(judged, Math.max(0, judged.state.gcdAt));
      const at = Math.max(0, judged.state.gcdAt);
      result.push({
        sim: after,
        steps: [...steps, ...weave.map((a) => ({ a: a.id }))],
        value: judged.state.damage + held(judged, worth) - (at >= loopEnds - EPS ? unbalanced(start, judged, worth) : 0),
        at,
      });
    }
    return { lines: result, usable };
  };

  // the damage over time the job keeps up by casting it again (`DotDef.kept`), in the job's order
  const keptDots = weaponskills.filter((a) => a.dot?.kept);
  // what is tried by its own rule only, never by its worth: the damage over time the job keeps up
  // (cast when it would lapse, never earlier) and the feeders (cast between bursts, a gauge kept back)
  const byRuleOnly = new Set([...keptDots.map((a) => a.id), ...job.feeders.map((f) => f.action)]);
  /**
   * The weaponskills to try after `sim`: damage over time the job keeps up that is due (`keptDue`),
   * alone; else of those used as soon as they can be (`JobDef.onRecast`), the first that can be used
   * now, alone; else a feeder that is due (`feederDue`), alone; else all that can come next, but
   * those two kinds, which are tried by their rules only.
   */
  const toTry = (sim: Sim): RotationAction[] => {
    for (const action of keptDots) {
      if (keptDue(sim, action) && use(fork(sim), action, { a: action.id }) === USED) {
        return [action];
      }
    }
    const usable = usableWeaponskills(sim, weaponskills);
    for (const id of job.onRecast) {
      const action = usable.find((a) => a.id === id);
      if (action && use(fork(sim), action, { a: id }) === USED) {
        return [action];
      }
    }
    for (const feeder of job.feeders) {
      const action = usable.find((a) => a.id === feeder.action);
      if (action && feederDue(sim, action, feeder.keep)) {
        return [action];
      }
    }
    return byRuleOnly.size ? usable.filter((a) => !byRuleOnly.has(a.id)) : usable;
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
      for (const weaponskill of toTry(line.sim)) {
        // (nor one that takes all of a gauge while what is over buys another spell: Despair at 8,000 MP)
        if (burns(line.sim, weaponskill)) {
          continue;
        }
        const afterGcd = fork(line.sim);
        const step: RotationStep = { a: weaponskill.id };
        // (each form of a button is tried as itself: not one that would be played as another form now)
        const report: UseReport = {};
        // (nor a spell whose cast outlasts its global cooldown: the next one would start late, a Verthunder III without Dualcast)
        if (
          use(afterGcd, weaponskill, step, undefined, undefined, report) !== USED || report.played !== weaponskill || leavesStacks(line.sim, afterGcd, worth) ||
          afterGcd.state.free > afterGcd.state.gcdAt + EPS
        ) {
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
  // What the potion is worth while it is up (`held`) is a guess, and by it a line that drinks it a
  // global cooldown later always looks a little better than one that drank it already: the best
  // eight can all drink it late, after an Astrologian's burst, while the one that drank it in the
  // burst deals more. So of the lines after them, the best for each place of the potion goes along
  // too, and the whole part played decides where it is drunk.
  const place = (line: Line) => line.steps.findIndex((s) => s.a === POTION);
  const picked = lines.slice(0, 8);
  const places = new Set(picked.map(place));
  for (const line of lines.slice(8)) {
    if (!places.has(place(line))) {
      places.add(place(line));
      picked.push(line);
    }
  }
  return picked.map((line) => line.steps).filter((steps) => steps.length);
}

/**
 * Whether the damage over time of `action`, one the job keeps up by casting it again (`DotDef.kept`:
 * Dia), would be over before a cast of it one global cooldown later than the next could land: then it
 * is cast at the next, and only then. That global cooldown is the one a 2.5 s spell starts at the next
 * one with the haste that is up then (Presence of Mind: 2 s), else it is cast a hasted spell early.
 * Not up at all, it is due at once (a fill from nothing starts with it). Damage over time and its
 * status are put on the target as the action is pressed, also by one of fixed time whose hit lands
 * later (`ActionSpec.fixed`: a Sage's Eukrasian Dosis III, a Ninja's Doton): the seconds before it
 * lands are not added.
 */
function keptDue(sim: Sim, action: RotationAction): boolean {
  const s = sim.state;
  const at = Math.max(0, s.gcdAt);
  return s.until[action.dotStatus] < at + scaledTime(sim.cfg, 2.5, hasteAt(sim, at, action.id)) - EPS;
}

/**
 * Whether Fill casts `action`, a feeder (`JobDef.feeders`: Afflatus Rapture), in place of a filler
 * at the next global cooldown of `sim`: it can be used; every gauge it pays with holds its cost and
 * `keep` more; all it gains still fits in its gauge (with the Blood Lily in bloom, no Rapture); and
 * nothing raises damage then (the potion, the party's buffs, the job's own damage statuses), when the
 * fillers it would take the place of are worth more.
 */
function feederDue(sim: Sim, action: RotationAction, keep: number): boolean {
  const cfg = sim.cfg;
  const at = Math.max(0, sim.state.gcdAt);
  // the gauges as they are at that moment: a Lily that comes before it counts
  const then = fork(sim);
  advance(then, at);
  const s = then.state;
  if (cfg.potionStatus >= 0 && s.until[cfg.potionStatus] > at) {
    return false;
  }
  if (cfg.damageStatuses.some((status) => s.until[status.index] > at) || partyGain(cfg, at) > 1 + EPS) {
    return false;
  }
  if (action.cost.some((c) => !c.bonus && s.res[c.resource] < c.amount + keep - EPS)) {
    return false;
  }
  const gains = action.gain.filter((g) => !g.when.length || g.when.some((w) => s.until[w] > at));
  if (gains.some((g) => s.res[g.resource] + g.amount > maxOf(then, g.resource, at) + EPS)) {
    return false;
  }
  return use(then, action, { a: action.id }) === USED;
}

/**
 * An action that takes all of a gauge (`Cost.takesAll`) while the gauge holds more than twice the
 * least it needs: a search does not try it. What is over buys another spell first (Despair and Flare
 * above 1,600 MP; xivgear.app's Black Mage casts Despair at 1,600 MP or less). Without this, Manafont
 * right after makes the burn look free for one step, and the line that casts four Fire IV first falls
 * out of the beam before it pays. Placed by hand it plays at any MP, and Improve may swap one in.
 */
function burns(sim: Sim, action: RotationAction): boolean {
  return action.cost.some((c) => c.takesAll && sim.state.res[c.resource] > 2 * c.amount + EPS);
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

/**
 * The action whose turn is next (`JobDef.order`), and from when: the first one at once, else the
 * one after the one used last, once that one has been used its `after` seconds ago. Counted from
 * the first of the order when it began the turns since (the Minuet for the Ballad and Paeon), so
 * that a song sung a little late in its weave does not make the next ones later too. Null for a
 * job whose actions take no turns.
 */
function nextTurn(sim: Sim): { action: number; at: number } | null {
  const job = sim.cfg.job;
  const order = job.order;
  if (!order.length) {
    return null;
  }
  // when each was used last: its recast is over that long after
  const used = order.map((o) => {
    const action = job.byId.get(o.action);
    return sim.state.cdEnd[action.cd] - action.recast;
  });
  let last = -1;
  used.forEach((at, i) => (at > (last < 0 ? -Infinity : used[last]) ? (last = i) : undefined));
  if (last < 0) {
    return { action: order[0].action, at: -Infinity };
  }
  const next = (last + 1) % order.length;
  // the seconds from the first of the order to each one's turn, and to the first one's again
  const offset = (i: number) => order.slice(0, i).reduce((sum, o) => sum + o.after, 0);
  const cycle = offset(order.length);
  const first = used[0];
  const inCycle = first > -Infinity && (last === 0 || (used.slice(1, last + 1).every((at) => at >= first) && used[last] < first + cycle));
  return { action: order[next].action, at: inCycle ? first + (next === 0 ? cycle : offset(next)) : used[last] + order[last].after };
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
  once.steps.forEach((step, i) => {
    const action = job.byId.get(step.a);
    if (action) {
      // the next step, as `run` hands it on: a late weave plays as it does there
      sim.state.nextGcd = nextGcdOf(job, once.steps[i + 1]);
      use(sim, action, step);
      sim.state.nextGcd = null;
    }
  });
}

/** When the loop of `doc` starts, or would start if it had steps. */
function loopStartTime(cfg: SimConfig, doc: RotationDoc, loopStart: number): number {
  const sim = newSim(cfg, false);
  playOnce(sim, { ...doc, steps: doc.steps.slice(0, loopStart) });
  return Math.max(0, sim.state.gcdAt, sim.state.free);
}

/**
 * What a loop that ends at `end` gets wrong for being played again from `start`: gauge it ends
 * with over what it started with is lost in the end, pass after pass, and gauge it ends without
 * is missing the next time round (the step that spends it fails). Held gauge counts it at its
 * worth; this takes the first back and counts the second once more.
 */
function unbalanced(start: Sim, end: Sim, worth: Worth): number {
  const cfg = end.cfg;
  let potency = 0;
  cfg.job.resources.forEach((resource, i) => {
    if (resource.needsStatus < 0 && !resource.regen) {
      const over = end.state.res[i] - start.state.res[i];
      potency += Math.abs(over) * worth.resource[i];
    }
  });
  return potency * cfg.perPotency;
}

/**
 * A weaponskill used while a status has stacks that only weaponskills spend, and that does not
 * spend one: a Drill under Overheated. The window is for Blazing Shot alone. One that fits in the
 * first pass of a loop can push the last Blazing Shot out of the window in the next, where the
 * weaponskills before it come half a second later.
 */
function leavesStacks(before: Sim, after: Sim, worth: Worth): boolean {
  const at = Math.max(0, before.state.gcdAt);
  return worth.spendable.some(
    (step, index) => step > 0 && before.state.stacks[index] > 0 && before.state.until[index] > at && after.state.stacks[index] >= before.state.stacks[index]
  );
}

/** The weaponskills worth trying next: one that continues a combo in progress, not one that breaks it. */
function usableWeaponskills(sim: Sim, weaponskills: RotationAction[]): RotationAction[] {
  const s = sim.state;
  const keeps = sim.cfg.job.chainKeeps;
  const at = Math.max(0, s.gcdAt);
  // a combo is in progress when an action could continue it: one the gauges can pay for (a Red
  // Mage's enchanted sword), or a status pays for instead
  const job = sim.cfg.job;
  const paid = (a: RotationAction) =>
    a.when.some((v) => v.free && s.until[v.status] > at) || costsOf(job, a).every((c) => c.bonus || s.res[c.resource] >= c.amount - EPS);
  const open = (chain: number) => !!s.combo[chain] && weaponskills.some((a) => a.chain === chain && a.comboFrom === s.combo[chain] && paid(a));
  const ordinaryOpen = s.combo.some((_, chain) => !keeps[chain] && open(chain));
  // under Meikyo Shisui any step of a combo can come next
  const anyCombo = sim.cfg.job.statuses.some((status) => status.anyCombo && s.until[status.index] > at);
  /**
   * A combo whose steps cost gauge is started only when the gauges hold enough for all of it, with
   * what its own steps fill, or a status pays for it: a player does not start the enchanted sword
   * with mana for one weaponskill.
   */
  const whole = (starter: RotationAction): boolean => {
    if (starter.when.some((v) => v.free && s.until[v.status] > at)) {
      return true;
    }
    const left = s.res.slice();
    for (let step = starter, n = 0; step && n < 6; n++) {
      for (const c of costsOf(job, step)) {
        if (!c.bonus && !(c.freeWith >= 0 && s.until[c.freeWith] > at)) {
          left[c.resource] -= c.amount;
          if (left[c.resource] < -EPS) {
            return false;
          }
        }
      }
      for (const g of step.gain.filter((g) => !g.when.length && !g.onCritical && g.proc < 0)) {
        left[g.resource] += g.amount;
      }
      const from = step;
      step = weaponskills.filter((x) => x.comboFrom && x.comboFrom === from.comboAs).sort((x, y) => inCombo(y) - inCombo(x))[0];
    }
    return true;
  };
  return weaponskills.filter((a) => {
    if (a.comboFrom) {
      return anyCombo || a.comboFrom === s.combo[a.chain];
    }
    if (a.comboStarter) {
      // not while its own combo is under way, nor (unless it leaves combos alone) another one
      return !open(a.chain) && (a.preservesCombo || !ordinaryOpen) && whole(a);
    }
    // a plain weaponskill that would break the combo in progress
    return a.preservesCombo || !ordinaryOpen;
  });
}
