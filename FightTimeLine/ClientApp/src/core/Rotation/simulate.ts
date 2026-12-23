import { DamageScale, damageScale, expectedHitFactor, gcdTime, hitFactor } from "./formulas";
import {
  CompiledGain,
  CompiledGrant,
  LATE_WEAVE,
  POSITIONAL,
  POTION,
  PrepullStep,
  RotationAction,
  RotationDoc,
  RotationJob,
  RotationSettings,
  RotationStep,
} from "./model";
import { BuffTimeline, buffsAt, buildBuffTimeline, withoutOwnBuffs } from "./partyBuffs";

/*
  Plays a rotation: the actions in the order given, each as early as the game allows.

  A weaponskill or spell starts when the global cooldown lets it, and nothing may make it late:
  an ability is woven only if its animation is over by then. So two abilities fit between two
  weaponskills at the usual speed (a potion and one more), and a third is an error: it is left
  out, as is an action whose recast, status or gauge is missing. An ability may wait for its
  recast while it still fits. Nothing is random: critical and direct hits count at their average.
  The last ability before a weaponskill, alone or the second of two, whose step says "Late weave"
  (`LATE_WEAVE`) is used as late as that weaponskill allows instead, over just as it can start;
  the ability before it in the gap is used early.

  The potion is the one action a loop may hold without being able to use it every time: its
  recast is longer than any loop. In a pass where it is not ready it is passed over, without an
  error, so a potion placed in a two-minute loop is drunk every third pass.

  A step imported from an FFLogs log has a hold (`RotationStep.t`): it is not pressed before the
  time the log has it at. A weaponskill held so is late without an error, and the time counts as
  idle; an ability held so is used even when it makes the next weaponskill late, as one placed
  before the pull is. A rotation without holds plays as above.

  A step that is the log's (`RotationStep.log`) is used as the player used it: the log always
  wins. Where the model says it cannot be used (a proc it counts at its average rate, a recast, a
  gauge, MP, a combo, a status), it is used all the same, at the time it is pressed, and the placed
  step keeps what the model said (`PlacedStep.overruled`), which is no error. It spends what it
  would and finds there, never below nothing, and grants what it grants. After a step of the log,
  it is pressed at its hold whatever the animation or the cast before it left (a logged cast ends
  sooner than the model's), but never before that step. One that comes a hair before its recast is
  over (`LOG_PRECISION`) is ready: a log's times are no finer. A status it needs that ended a hair
  before it is still up for it (`LOG_STATUS_SLACK`). A rotation without such steps plays as above.
*/

const EPS = 1e-6;
/** Before the pull an action placed too early for its recast moves this far at most. */
export const MAX_WAIT = 10;
/**
 * The precision of a log's times: a step of the log (`RotationStep.log`) used this many seconds or
 * less before its recast is over is ready, and its recast starts from that use. The log's
 * timestamps are not the game's (seen: 0.01 to 0.03 s early on Dark Knight, Ninja and Black Mage
 * pulls). A step that is not the log's waits or fails as before.
 */
export const LOG_PRECISION = 0.05;
/**
 * The moment of slack a step of the log (`RotationStep.log`) has on a status it needs: one that
 * ended this many seconds or less before the step counts as still up for it, and the step spends it
 * as usual. Logs show a status outlasting its tooltip's duration by a hair: a Monk's Fire's Reply
 * 20.10 and 20.11 s after Riddle of Fire, whose Fire's Rumination lasts 20 s (2 of 5 kills of The
 * Tyrant, 2026). The model's durations stay the tooltips'; a step that is not the log's has none.
 */
export const LOG_STATUS_SLACK = 0.15;
/** Abilities between two weaponskills, whatever the animation lock is set to. */
export const MAX_WEAVES = 2;
const COMBO_TIME = 30;
/** Seconds between the ticks of damage over time. */
const TICK = 3;
/** What a cast adds before the next action can start. */
const CASTER_TAX = 0.1;
/**
 * How long after its end a status that counts weaponskills (Wildfire) goes off: a weaponskill
 * that lands at the moment it ends still counts.
 */
const DETONATE_AFTER = 2 * EPS;
/**
 * How long before its moment a status's tick that may not come (a song's Repertoire) happens: the
 * one due as the status ends still comes, while it is up and before what its end brings.
 */
const TICK_EARLY = 2 * EPS;

// ---------------------------------------------------------------- configuration

export interface SimConfig {
  job: RotationJob;
  fight: number;
  lock: number;
  targets: number;
  speed: number;
  scale: DamageScale;
  /** The average of critical and direct hits without buffs. */
  baseHit: number;
  /** Damage of one point of potency of a plain hit: what "potency" in the results is counted in. */
  perPotency: number;
  buffs: BuffTimeline;
  downtime: [number, number][];
  /**
   * The statuses that raise the job's own damage: by a factor, or through the rates of critical
   * and direct hits. `gain` is all of it as one factor on an ordinary hit.
   */
  damageStatuses: {
    index: number; damage: number; critical: number; directHit: number; gain: number; ahead: number;
    /** For one whose damage goes by its stacks (Radiant Finale): the damage, and the gain, of each count from one. */
    byStacks?: number[]; gains?: number[];
    /** It does not raise the hits of an action marked physical (`StatusDef.magicOnly`: Embolden). */
    magicOnly: boolean;
  }[];
  potionStatus: number;
  autoDelay: number;
  autoPotency: number;
  /** Percent the job's trait shortens the global cooldown by, and the statuses that add to it. */
  haste: number;
  /** `for`: the actions it shortens, and nothing else (`StatusDef.hasteFor`); absent for all of them and the auto-attacks. */
  hasteStatuses: { index: number; haste: number; byStacks?: number[]; gauge?: { resource: number; haste: number }; for?: number[] }[];
  /** A status's haste goes by a gauge (Army's Paeon): it is looked at once what came before the use has happened. */
  hasteByGauge: boolean;
  /** The gauges that belong to whichever of some statuses is up (`ResourceDef.under`). */
  underGauges: number[];
  /** The statuses that shorten the delay of auto-attacks only. */
  autoStatuses: { index: number; haste: number }[];
  /** The statuses that add potency to the job's weaponskills that hit one enemy: Overheated. */
  potencyStatuses: { index: number; potency: number }[];
  /**
   * The statuses that make the next spell instant (`StatusDef.swift`), in the job's order: the
   * spells each applies to, null for every spell.
   */
  swiftStatuses: { index: number; actions: number[] | null }[];
  /** The statuses a spell that took a cast time grants (`StatusDef.afterCast`: Dualcast). */
  afterCast: number[];
  /** The statuses that take seconds off the cast of spells (`StatusDef.castLess`: Lightspeed). */
  castLess: { index: number; seconds: number }[];
  /** The statuses that change the actions of an aspect (`StatusDef.aspects`: Astral Fire, Umbral Ice). */
  aspectStatuses: number[];
  /** Recast and cast times with the job's speed, by their base time and the haste. */
  times: Map<number, number>;
}

export function buildConfig(job: RotationJob, settings: RotationSettings): SimConfig {
  const potion = job.potions.find((p) => p.id === settings.potion) ?? job.potions[0];
  const scale = damageScale(job.def, settings.stats, settings.partyBonus, potion);
  const baseHit = expectedHitFactor(scale);
  const fight = Math.max(1, settings.fight || 0);
  const downtime = (settings.downtime || [])
    .map(([from, to]) => [Math.max(0, from), Math.min(fight, to)] as [number, number])
    .filter(([from, to]) => to > from)
    .sort((a, b) => a[0] - b[0]);
  return {
    job,
    fight,
    lock: Math.max(0.1, settings.lock || 0),
    targets: Math.max(1, Math.round(settings.targets || 1)),
    speed: settings.stats.speed,
    scale,
    baseHit,
    perPotency: scale.action[0] * baseHit,
    // a buff the job gives itself is one of its statuses: the party's copy of it does not count
    buffs: buildBuffTimeline(withoutOwnBuffs(job, settings.party || []), fight, job.def.melee),
    downtime,
    damageStatuses: job.statuses
      .filter((s) => s.damage || s.critical || s.directHit || s.damageByStacks)
      .map((s) => ({
        index: s.index,
        damage: s.damage || 1,
        critical: s.critical || 0,
        directHit: s.directHit || 0,
        gain: ((s.damage || 1) * expectedHitFactor(scale, s.critical || 0, s.directHit || 0)) / baseHit,
        // Seconds of it a search counts as held. One the job keeps up all the time is granted again
        // before it ends anyway, so only half of the longest it lasts counts: granting it earlier adds nothing.
        ahead: s.upkeep ? Math.min(30, (s.maxDuration || s.duration) / 2) : 30,
        magicOnly: !!s.magicOnly,
        ...(s.damageByStacks
          ? {
              byStacks: s.damageByStacks,
              gains: s.damageByStacks.map((d) => (d * expectedHitFactor(scale, s.critical || 0, s.directHit || 0)) / baseHit),
            }
          : {}),
      })),
    potionStatus: job.statuses.find((s) => s.potion)?.index ?? -1,
    autoDelay: job.def.autoAttack.delay,
    autoPotency: job.def.autoAttack.potency,
    haste: job.def.haste || 0,
    hasteStatuses: job.statuses
      .filter((s) => s.haste || s.hasteByStacks || s.hasteGauge)
      .map((s) => ({
        index: s.index,
        haste: s.haste || 0,
        ...(s.hasteByStacks ? { byStacks: s.hasteByStacks } : {}),
        ...(s.hasteGauge ? { gauge: s.hasteGauge } : {}),
        ...(s.hasteFor ? { for: s.hasteFor } : {}),
      })),
    hasteByGauge: job.statuses.some((s) => s.hasteGauge),
    underGauges: job.resources.filter((r) => r.underStatuses.length).map((r) => r.index),
    autoStatuses: job.statuses.filter((s) => s.autoHaste).map((s) => ({ index: s.index, haste: s.autoHaste })),
    potencyStatuses: job.statuses.filter((s) => s.weaponskillPotency).map((s) => ({ index: s.index, potency: s.weaponskillPotency })),
    swiftStatuses: job.statuses.filter((s) => s.swift).map((s) => ({ index: s.index, actions: s.swift === true ? null : s.swift })),
    afterCast: job.statuses.filter((s) => s.afterCast).map((s) => s.index),
    castLess: job.statuses.filter((s) => s.castLess).map((s) => ({ index: s.index, seconds: s.castLess })),
    aspectStatuses: job.statuses.filter((s) => s.aspectRules).map((s) => s.index),
    times: new Map(),
  };
}

/**
 * `base` seconds of recast or cast on the global cooldown, at the job's speed and with `haste`
 * percent off: the job's own when none is given.
 */
export function scaledTime(cfg: SimConfig, base: number, haste = cfg.haste): number {
  const key = Math.round(base * 1000) * 100 + haste;
  let time = cfg.times.get(key);
  if (time === undefined) {
    time = gcdTime(base, cfg.speed, haste);
    cfg.times.set(key, time);
  }
  return time;
}

/** How many enemies' worth of its potency an action deals. */
export function targetFactor(targets: "all" | number | undefined, enemies: number): number {
  if (targets === undefined || enemies <= 1) {
    return 1;
  }
  return targets === "all" ? enemies : 1 + (enemies - 1) * (1 - targets / 100);
}

function downtimeEnd(cfg: SimConfig, time: number): number {
  for (const [from, to] of cfg.downtime) {
    if (time >= from - EPS && time < to - EPS) {
      return to;
    }
  }
  return time;
}

// ---------------------------------------------------------------- state

type HitKind = "action" | "dot" | "auto" | "pet";

interface Pending {
  at: number;
  /** A status to grant, or -1 for a hit. */
  grant: number;
  kind: HitKind;
  potency: number;
  /** 1 when the potion counts for it, whatever is up when it lands. -1: as it lands. */
  potion: number;
  /** The buffs it took when it was applied, or -1 to take those of the moment it lands. */
  factor: number;
  /** Always a critical hit (1), a direct hit (2), or both (3). */
  sure: number;
  /** The job's own damage statuses count. */
  own: boolean;
  /** A physical hit: the statuses that raise only magic damage do not count (`ActionSpec.physical`). */
  physical?: boolean;
  /** The placed step it belongs to, -1 for none. */
  src: number;
  /** The action whose damage over time it is a tick of. */
  dotOf: number;
  /** A gauge it fills instead of hitting: what a status gives by the second. */
  gain?: { resource: number; amount: number };
  /** What multiplies it besides the buffs of the moment it lands: a ninjutsu under Kassatsu. */
  scale?: number;
  /**
   * A pet's hit, or one that can be cut short (`DelayedHit.cut`): the action it is from, and what
   * cutting it short does with it.
   */
  from?: number;
  cut?: "drop" | "finish";
  /**
   * The status on the target whose stacks it deals when it ends (Wildfire): `potency` is counted
   * then, with the buffs and the potion of that moment.
   */
  detonate?: number;
  /** A tick of this status that may not come (`StatusDef.tick` with a chance): it comes only while the status is up. */
  tick?: number;
  /** This status runs out now, unless something ended it or granted it again: what it leaves (`StatusDef.leaves`). */
  expire?: number;
}

export interface SimState {
  /** Everything before this time has happened. */
  now: number;
  /** When the animation of the last action ends. */
  free: number;
  /** When the global cooldown ends. */
  gcdAt: number;
  /** When the action used last started. */
  last: number;
  /** Abilities used since the last weaponskill or spell. */
  weaves: number;
  res: number[];
  /** When each status ends; not above `now` when it is not up. */
  until: number[];
  stacks: number[];
  /** When every charge of each recast group is back. */
  cdEnd: number[];
  /** For each combo of the job: the action it stands at (0 for none), and until when. */
  combo: number[];
  comboUntil: number[];
  /** For each follow-up of the job: the uses left of it since an action readied it (1, or 2 for a Coil's Bites), 0 for none. */
  ready: number[];
  pending: Pending[];
  regenAt: number[];
  autoAt: number;
  /** Expected damage and tooltip potency dealt so far. */
  damage: number;
  potency: number;
  /** Seconds weaponskills and spells started late. */
  idle: number;
  /** What each gauge lost to its cap: from actions, and from its own regeneration. */
  wasted: number[];
  wastedRegen: number[];
  /** The hidden counter of each effect that comes by chance: it happens when its counter reaches 1. */
  procs: number[];
  /** When the action a burst starts after (`JobDef.burst`) was used last: for one without a recast of its own. */
  burstAt: number;
  /** The action used last was the log's (`RotationStep.log`): the next step of the log follows the log's times. */
  lastLog: boolean;
  /**
   * The weaponskill or spell used last was used after the pull: an ability now comes after one, with
   * any abilities between, and not among those between the pull and the first.
   */
  gcdAfterPull: boolean;
  /**
   * The step to be played after the one being played, when it is a weaponskill or spell: what a
   * late weave (`LATE_WEAVE`) needs to know. `run` sets it before each step and clears it after;
   * null elsewhere, so an ability is used early.
   */
  nextGcd: NextGcd | null;
}

/** The weaponskill or spell of the next step (`SimState.nextGcd`). */
export interface NextGcd {
  action: RotationAction;
  step: RotationStep;
}

/** The next step as `SimState.nextGcd`: its action when that is a weaponskill or spell, else null. */
export function nextGcdOf(job: RotationJob, step: RotationStep | undefined): NextGcd | null {
  const action = step ? job.byId.get(step.a) : undefined;
  return action?.gcd ? { action, step } : null;
}

export type StepError =
  | { code: "notReady"; wait: number }
  /** An ability that would make the next weaponskill late. */
  | { code: "noRoom" }
  /** A status it needs is missing, or (`not`) one that shuts it out is up. */
  | { code: "status"; status: number; stacks: number; not?: boolean }
  /** A gauge shuts it out: it holds something, or (`full`) it is full with the others the action names. */
  | { code: "gauge"; resource: number; full?: boolean }
  /** An action that only exists as the next step of its combo, used without the step before. */
  | { code: "combo"; from: number }
  | { code: "resource"; resource: number; amount: number; has: number }
  /** An action that can only be used once the fight has started, placed before the pull. */
  | { code: "combat" }
  | { code: "unknown" };

/** Where a placed step comes from in the rotation. */
export interface StepRef {
  part: "prepull" | "opener" | "loop";
  /** Index in the rotation's `prepull` or `steps`. */
  index: number;
  /** 0 the first time; from 1 a repeat of the loop. */
  pass: number;
}

export interface PlacedStep extends StepRef {
  action: RotationAction;
  at: number;
  /** When the next action may start. */
  end: number;
  cast: number;
  ok: boolean;
  error?: StepError;
  /**
   * A step of the log (`RotationStep.log`) used where the model says it cannot be: what the model
   * would have said. It is used all the same, and it is no error.
   */
  overruled?: StepError;
  /** A potion of the loop that is not ready in this pass: passed over, which is no error. */
  skipped?: boolean;
  /** It continued its combo; `comboMissed` when it could have and did not. */
  comboed: boolean;
  comboMissed: boolean;
  /** Tooltip potency of all its hits, and their expected damage. */
  potency: number;
  damage: number;
  /** What buffs made of its own hit: 1.1 is 10% more than plain. */
  factor: number;
  /**
   * Seconds a weaponskill started late because what was placed before the pull, or an ability held
   * to its time in a log, was not over.
   */
  clip: number;
  /** Seconds it waited: an ability for its recast (it still fit), anything for the boss to come back. */
  wait: number;
  wasted: { resource: number; amount: number }[];
  /**
   * An ability its step asks to weave late (`LATE_WEAVE`) that was used late in this pass, the last
   * before the next weaponskill: as late as that one allowed. Absent when it was used early, the
   * option off or passed over.
   */
  late?: boolean;
}

export interface DamageEvent {
  at: number;
  kind: HitKind;
  potency: number;
  damage: number;
  /** Index of its step in `placed`, -1 for an auto-attack. */
  src: number;
}

export interface StatusSpan {
  status: number;
  from: number;
  to: number;
  /**
   * For a status that has a count: when it was granted, and each time its count changed after that,
   * each with the stacks it has from then on, as [time, stacks].
   */
  stacks?: [number, number][];
}

interface SimLog {
  placed: PlacedStep[];
  events: DamageEvent[];
  spans: StatusSpan[];
  /** The open span of each status, -1 for none. */
  open: number[];
  series: [number, number][][];
}

export interface Sim {
  cfg: SimConfig;
  state: SimState;
  log: SimLog | null;
}

export function newSim(cfg: SimConfig, log = false): Sim {
  const job = cfg.job;
  const state: SimState = {
    now: -Infinity,
    free: -Infinity,
    gcdAt: -Infinity,
    last: -Infinity,
    weaves: 0,
    res: job.resources.map((r) => r.start),
    // (a status that is up when the fight starts: an Astrologian's hand)
    until: job.statuses.map((s) => (s.start ? s.duration || Infinity : -Infinity)),
    stacks: job.statuses.map((s) => (s.start ? s.stacks || 0 : 0)),
    cdEnd: new Array(job.groups).fill(-Infinity),
    combo: job.chainKeeps.map(() => 0),
    comboUntil: job.chainKeeps.map(() => -Infinity),
    ready: job.ready.map(() => 0),
    pending: [],
    regenAt: job.resources.map((r) => (r.regen ? 0 : Infinity)),
    // a job whose auto-attack has no potency makes none (a caster)
    autoAt: cfg.autoPotency > 0 ? 0 : Infinity,
    damage: 0,
    potency: 0,
    idle: 0,
    wasted: job.resources.map(() => 0),
    wastedRegen: job.resources.map(() => 0),
    procs: job.procs.map(() => 0),
    burstAt: -Infinity,
    lastLog: false,
    gcdAfterPull: false,
    nextGcd: null,
  };
  // what is up when the fight starts is drawn from the pull
  const spans: StatusSpan[] = [];
  const open = job.statuses.map((s, index) => (s.start ? spans.push({ status: index, from: 0, to: state.until[index], ...(log && s.stacks ? { stacks: [[0, s.stacks]] } : {}) }) - 1 : -1));
  return {
    cfg,
    state,
    log: log
      ? {
          placed: [],
          events: [],
          spans,
          open,
          series: job.resources.map((r) => [[0, r.start] as [number, number]]),
        }
      : null,
  };
}

export function cloneState(s: SimState): SimState {
  return {
    ...s,
    res: s.res.slice(),
    until: s.until.slice(),
    stacks: s.stacks.slice(),
    cdEnd: s.cdEnd.slice(),
    combo: s.combo.slice(),
    comboUntil: s.comboUntil.slice(),
    ready: s.ready.slice(),
    pending: s.pending.slice(),
    regenAt: s.regenAt.slice(),
    wasted: s.wasted.slice(),
    wastedRegen: s.wastedRegen.slice(),
    procs: s.procs.slice(),
  };
}

/** A copy to try actions on; it keeps no log. */
export function fork(sim: Sim): Sim {
  return { cfg: sim.cfg, state: cloneState(sim.state), log: null };
}

// ---------------------------------------------------------------- pieces

/** What a gauge holds at `at`: more while the status that widens it is up; under a status it belongs to, that one's. */
export function maxOf(sim: Sim, index: number, at: number): number {
  const resource = sim.cfg.job.resources[index];
  if (resource.underStatuses.length) {
    return resource.underStatuses.find((u) => sim.state.until[u.status] > at)?.max ?? 0;
  }
  return resource.maxStatus >= 0 && sim.state.until[resource.maxStatus] > at ? resource.maxWith.max : resource.max;
}

/** The value of a table by a count from one: a status's stacks, a gauge's points. Nothing below one. */
function byCount(table: number[], count: number, none: number): number {
  return count >= 1 ? table[Math.min(Math.floor(count), table.length) - 1] : none;
}

/** What the status that is up makes of an action of an aspect (`StatusDef.aspects`), by its stacks now. */
interface AspectNow {
  damage: number;
  cast: number;
  cost?: { resource: number; factor: number; spare: number };
}

/**
 * What the statuses up at `at` make of an action of the aspect `name`: Astral Fire of a fire spell.
 * The first status of the job's list that is up and has a rule for it counts; null for none.
 */
function aspectAt(sim: Sim, name: string, at: number): AspectNow | null {
  for (const index of sim.cfg.aspectStatuses) {
    const rule = sim.cfg.job.statuses[index].aspectRules[name];
    if (rule && sim.state.until[index] > at) {
      const stacks = Math.max(1, sim.state.stacks[index]);
      return {
        damage: rule.damage ? byCount(rule.damage, stacks, 1) : 1,
        cast: rule.cast ? byCount(rule.cast, stacks, 1) : 1,
        ...(rule.cost ? { cost: { resource: rule.cost.resource, factor: byCount(rule.cost.factor, stacks, 1), spare: rule.cost.spare } } : {}),
      };
    }
  }
  return null;
}

/**
 * What a cost that takes all the gauge has (`Cost.takesAll`) leaves of `has` with a `share` of it
 * (`Cost.leaves`): `mp - 2 * floor(mp / 3)` for a third, xivgear.app's rule for Flare with Umbral Hearts.
 */
function leftOf(has: number, share: number): number {
  const part = Math.floor(has * share + 1e-9);
  return has - Math.round((part * (1 - share)) / share);
}

/**
 * Adds a try to the hidden counter of an effect that comes by chance: true when the counter
 * reaches 1, and the effect happens (1 is taken off).
 */
function roll(sim: Sim, proc: number, chance: number): boolean {
  const s = sim.state;
  s.procs[proc] += chance;
  if (s.procs[proc] >= 1 - 1e-9) {
    s.procs[proc] = Math.max(0, s.procs[proc] - 1);
    return true;
  }
  return false;
}

/**
 * The effect of a tick of a status (`StatusDef.tick`) with a chance at `at`: when its counter
 * reaches 1, or for sure (`sure`: an action that brings it about, Empyreal Arrow).
 */
function tickEffect(sim: Sim, index: number, at: number, sure: boolean, placed: PlacedStep | null) {
  const s = sim.state;
  const def = sim.cfg.job.statuses[index];
  if (!sure && def.tickProc >= 0 && !roll(sim, def.tickProc, def.tick.chance)) {
    return;
  }
  for (const g of def.tickGain) {
    if (!g.when.length || g.when.some((w) => s.until[w] > at)) {
      addResource(sim, g.resource, g.amount, at, placed);
    }
  }
  for (const r of def.tickReduce) {
    s.cdEnd[r.cd] -= r.seconds;
  }
}

/** Empties the gauges that belong to `index` and the statuses with it (`ResourceDef.under`): one of them is granted, or ended. */
function emptyUnder(sim: Sim, index: number, at: number) {
  const s = sim.state;
  for (const r of sim.cfg.underGauges) {
    if (s.res[r] > 0 && sim.cfg.job.resources[r].underStatuses.some((u) => u.status === index)) {
      s.res[r] = 0;
      sim.log?.series[r].push([Math.max(0, at), 0]);
    }
  }
}

/** A status runs out at `at`: what it leaves with what its gauge holds (Army's Paeon: Army's Ethos). */
function expire(sim: Sim, index: number, at: number) {
  const s = sim.state;
  const leaves = sim.cfg.job.statuses[index].leavesTo;
  // not when something ended it, or granted it again
  if (!leaves || Math.abs(s.until[index] - at) > 1e-9) {
    return;
  }
  const count = s.res[leaves.resource];
  if (count > 0) {
    grantStatus(sim, leaves.status, at, undefined, -1, count);
  }
}

function addResource(sim: Sim, index: number, amount: number, at: number, placed: PlacedStep | null, regen = false) {
  const s = sim.state;
  const resource = sim.cfg.job.resources[index];
  const max = maxOf(sim, index, at);
  const value = s.res[index] + amount;
  if (value > max) {
    if (regen) {
      // before the pull a full gauge loses nothing worth telling
      s.wastedRegen[index] += at > 0 ? value - max : 0;
    } else if (!resource.noWaste) {
      s.wasted[index] += value - max;
      placed?.wasted.push({ resource: index, amount: value - max });
    }
  }
  s.res[index] = Math.max(0, Math.min(max, value));
  sim.log?.series[index].push([Math.max(0, at), s.res[index]]);
}

/** Grants a status; `stacks`: with that many, for one whose stacks are a count (`StatusDef.strength`). */
function grantStatus(sim: Sim, index: number, at: number, grant?: CompiledGrant, src = -1, stacks?: number) {
  const s = sim.state;
  const def = sim.cfg.job.statuses[index];
  const duration = def.duration || Infinity;
  const active = s.until[index] > at;
  // statuses of one group shut each other out
  for (const other of def.others) {
    if (s.until[other] > at) {
      removeStatus(sim, other, at);
      if (sim.cfg.underGauges.length) {
        emptyUnder(sim, other, at);
      }
    }
  }
  // a gauge that belongs to a song starts again with each song
  if (sim.cfg.underGauges.length) {
    emptyUnder(sim, index, at);
  }
  if (grant?.extend) {
    // only makes a status that is up last longer
    if (!active) {
      return;
    }
    s.until[index] = Math.min(s.until[index] + grant.extend, at + (def.maxDuration || Infinity));
  } else if (grant?.addStack) {
    const stacks = (active ? s.stacks[index] : 0) + 1;
    if (def.fullIndex >= 0 && stacks >= (def.stacks || 1)) {
      // with its last stack it turns into another status
      removeStatus(sim, index, at);
      grantStatus(sim, def.fullIndex, at);
      return;
    }
    s.until[index] = at + duration;
    s.stacks[index] = Math.min(stacks, def.stacks || stacks);
  } else {
    s.until[index] = def.maxDuration && active ? Math.min(s.until[index] + duration, at + def.maxDuration) : at + duration;
    s.stacks[index] = stacks ?? (def.stacks || 0);
    if (def.detonate) {
      // it goes off when it ends: just after, so that a weaponskill landing then still counts
      s.pending = s.pending.filter((p) => p.detonate !== index);
      addPending(sim, {
        at: s.until[index] + DETONATE_AFTER, grant: -1, kind: "dot", potency: 0, potion: -1, factor: -1, sure: 0,
        own: true, src, dotOf: 0, detonate: index,
      });
    }
    if (def.leavesTo) {
      // what it leaves when it runs out
      s.pending = s.pending.filter((p) => p.expire !== index);
      addPending(sim, { at: s.until[index], grant: -1, kind: "action", potency: 0, potion: 0, factor: 0, sure: 0, own: false, src: -1, dotOf: 0, expire: index });
    }
    if (def.tick && (def.tickProc >= 0 || def.tickReduce.length)) {
      // ticks that may not come, and stop with the status: each is checked as it comes
      s.pending = s.pending.filter((p) => p.tick !== index);
      for (let k = 1; k <= Math.floor(duration / def.tick.every + EPS); k++) {
        addPending(sim, {
          at: at + k * def.tick.every - TICK_EARLY, grant: -1, kind: "action", potency: 0, potion: 0, factor: 0, sure: 0, own: false, src: -1, dotOf: 0,
          tick: index,
        });
      }
    }
    // what it gives by the second while it lasts
    for (let k = 1; def.tick && def.tickProc < 0 && !def.tickReduce.length && k <= Math.floor(duration / def.tick.every); k++) {
      for (const gain of def.tickGain) {
        addPending(sim, {
          at: at + k * def.tick.every, grant: -1, kind: "action", potency: 0, potion: 0, factor: 0, sure: 0, own: false, src: -1, dotOf: 0,
          gain: { resource: gain.resource, amount: gain.amount },
        });
      }
    }
  }
  const log = sim.log;
  if (log) {
    if (active && log.open[index] >= 0) {
      log.spans[log.open[index]].to = s.until[index];
    } else {
      log.open[index] = log.spans.push({ status: index, from: at, to: s.until[index] }) - 1;
    }
    logStacks(sim, index, at);
  }
}

/** Writes the count a status has now to its span, when it changed (`StatusSpan.stacks`): only where there is a log. */
function logStacks(sim: Sim, index: number, at: number) {
  const span = sim.log?.spans[sim.log.open[index]];
  const count = sim.state.stacks[index];
  // (one that counts weaponskills starts at none)
  if (!span || !(count || span.stacks || sim.cfg.job.statuses[index].detonate)) {
    return;
  }
  const points = (span.stacks ??= []);
  // the last of several changes at one moment is what there is from then on
  if (points.length && at - points[points.length - 1][0] < EPS) {
    points.pop();
  }
  if (!points.length || points[points.length - 1][1] !== count) {
    points.push([at, count]);
  }
}

/**
 * Draws a status that is not in the state (`DotDef.shows`), from `from` to `to`: only where there
 * is a log. One still up is drawn longer, as a status granted again.
 */
function drawStatus(sim: Sim, index: number, from: number, to: number) {
  const log = sim.log;
  if (!log) {
    return;
  }
  const last = log.spans[log.open[index]];
  if (last && last.to > from) {
    last.to = to;
  } else {
    log.open[index] = log.spans.push({ status: index, from, to }) - 1;
  }
}

function removeStatus(sim: Sim, index: number, at: number) {
  sim.state.until[index] = -Infinity;
  sim.state.stacks[index] = 0;
  const log = sim.log;
  if (log && log.open[index] >= 0) {
    log.spans[log.open[index]].to = Math.min(log.spans[log.open[index]].to, at);
    log.open[index] = -1;
  }
}

/** Ends a status earlier than it would: the span drawn for it ends then too. */
function endStatusAt(sim: Sim, index: number, to: number) {
  sim.state.until[index] = to;
  const log = sim.log;
  if (log && log.open[index] >= 0) {
    log.spans[log.open[index]].to = to;
  }
}

/**
 * What multiplies a hit that is never a critical nor a direct hit, at `at`: the damage the party's
 * buffs and the job's own statuses add, and nothing from the rates of critical and direct hits.
 */
function damageOnly(sim: Sim, at: number): number {
  let damage = buffsAt(sim.cfg.buffs, Math.max(0, at)).damage;
  for (const status of sim.cfg.damageStatuses) {
    if (sim.state.until[status.index] > at) {
      damage *= damageOf(sim, status);
    }
  }
  return damage;
}

/** What a status that raises damage multiplies it by now: by its stacks for one that goes by them (Radiant Finale). */
function damageOf(sim: Sim, status: SimConfig["damageStatuses"][number]): number {
  return status.byStacks ? byCount(status.byStacks, sim.state.stacks[status.index], 1) : status.damage;
}

/**
 * A status that counts weaponskills (Wildfire) ends at `at`: it deals its potency for each stack
 * it has, with the buffs and the potion of that moment. As xivgear.app counts it, the hit is never
 * a critical nor a direct hit, and skill speed adds to it as to damage over time.
 */
function detonate(sim: Sim, p: Pending, at: number) {
  const index = p.detonate;
  const potency = sim.state.stacks[index] * sim.cfg.job.statuses[index].detonate.potency;
  if (potency > 0) {
    deal(sim, at, "dot", potency, potionUp(sim, at), damageOnly(sim, at), p.src);
  }
  removeStatus(sim, index, at);
}

/** Spends a stack of a status, and the status with its last one. */
function spendStack(sim: Sim, index: number, at: number) {
  const def = sim.cfg.job.statuses[index];
  // (stacks that are a count, not uses, go all at once)
  if (sim.state.stacks[index] > 1 && !def.strength) {
    sim.state.stacks[index]--;
    logStacks(sim, index, at);
  } else {
    // its last stack spent grants what it leaves then (Hyperphantasia: Rainbow Bright); not when it was not up
    const emptied = def.emptiedIndex >= 0 && def.stacks > 0 && sim.state.stacks[index] === 1 && sim.state.until[index] > at;
    removeStatus(sim, index, at);
    if (emptied) {
      grantStatus(sim, def.emptiedIndex, at);
    }
  }
}

/**
 * The moment whose statuses an action used at `at` sees: a status that runs out at the pull is
 * still up for an action used at the pull, and so is a gauge that belongs to it, as players time
 * them (Reassembled from 5 seconds before the pull for the weaponskill at the pull, a dance from 15
 * seconds before it finished then). In the fight a status that runs out as the action is used is
 * over: a search would hold what a status readies to its last moment.
 */
function seenAt(at: number): number {
  return Math.abs(at) < EPS ? -EPS : at;
}

/** Empties the gauges that only hold anything under a status that is over. */
function settle(sim: Sim, at: number) {
  const s = sim.state;
  for (const resource of sim.cfg.job.resources) {
    if (resource.needsStatus >= 0 && s.res[resource.index] > 0 && !(s.until[resource.needsStatus] > at)) {
      s.res[resource.index] = 0;
      const ended = s.until[resource.needsStatus];
      sim.log?.series[resource.index].push([Math.max(0, ended > -Infinity ? Math.min(ended, at) : at), 0]);
    }
  }
  // a gauge that belongs to a status that ran out (a song's Repertoire)
  for (const index of sim.cfg.underGauges) {
    const under = sim.cfg.job.resources[index].underStatuses;
    if (s.res[index] > 0 && !under.some((u) => s.until[u.status] > at)) {
      s.res[index] = 0;
      const ended = Math.max(...under.map((u) => s.until[u.status]));
      sim.log?.series[index].push([Math.max(0, ended > -Infinity ? Math.min(ended, at) : at), 0]);
    }
  }
}

/**
 * Percent off the global cooldown and the auto-attack delay at `at`: the job's trait and its
 * statuses. `action`: the action used, for the statuses that haste only some (Inspiration); none
 * for the auto-attacks, which those leave alone.
 */
export function hasteAt(sim: Sim, at: number, action?: number): number {
  let haste = sim.cfg.haste;
  for (const status of sim.cfg.hasteStatuses) {
    if (sim.state.until[status.index] > at && (!status.for || (action !== undefined && status.for.includes(action)))) {
      haste += status.haste;
      // by its stacks (Army's Muse), by a gauge (Army's Paeon and its Repertoire)
      if (status.byStacks) {
        haste += byCount(status.byStacks, sim.state.stacks[status.index], 0);
      }
      if (status.gauge) {
        haste += status.gauge.haste * sim.state.res[status.gauge.resource];
      }
    }
  }
  return haste;
}

/**
 * What buffs make of a hit at `at`, critical and direct hits averaged in: the party's, and with
 * `own` the job's own statuses. `sure`: the hit is always critical (1), always direct (2), or both (3).
 * `physical`: the hit of an action marked physical, which the statuses that raise only magic damage leave alone.
 */
function buffFactor(sim: Sim, at: number, sure: number, own: boolean, physical = false): number {
  const cfg = sim.cfg;
  // a hit before the pull lands with the pull
  const buffs = buffsAt(cfg.buffs, Math.max(0, at));
  let damage = buffs.damage;
  let critical = buffs.critical;
  let directHit = buffs.directHit;
  if (own) {
    for (const status of cfg.damageStatuses) {
      if (sim.state.until[status.index] > at && !(physical && status.magicOnly)) {
        damage *= damageOf(sim, status);
        critical += status.critical;
        directHit += status.directHit;
      }
    }
  }
  return damage * hitFactor(cfg.scale, critical, directHit, (sure & 1) > 0, (sure & 2) > 0);
}

/** The chance of a critical hit at `at`, with every buff of its rate. */
function criticalChance(sim: Sim, at: number): number {
  const cfg = sim.cfg;
  let rate = cfg.scale.criticalRate + buffsAt(cfg.buffs, Math.max(0, at)).critical;
  for (const status of cfg.damageStatuses) {
    if (sim.state.until[status.index] > at) {
      rate += status.critical;
    }
  }
  return Math.min(1, rate);
}

function potionUp(sim: Sim, at: number): number {
  return sim.cfg.potionStatus >= 0 && sim.state.until[sim.cfg.potionStatus] > at ? 1 : 0;
}

/** Deals a hit of `potency` at `at`; `factor` is every buff on it. Returns its damage. */
function deal(sim: Sim, at: number, kind: HitKind, potency: number, potion: number, factor: number, src: number): number {
  const cfg = sim.cfg;
  // a hit before the pull lands with the pull
  const time = Math.max(0, at);
  if (time >= cfg.fight - EPS || downtimeEnd(cfg, time) !== time) {
    return 0;
  }
  const damage = potency * cfg.scale[kind][potion] * factor;
  sim.state.damage += damage;
  sim.state.potency += potency;
  const log = sim.log;
  if (log) {
    log.events.push({ at: time, kind, potency, damage, src });
    if (src >= 0) {
      log.placed[src].potency += potency;
      log.placed[src].damage += damage;
    }
  }
  return damage;
}

function addPending(sim: Sim, pending: Pending) {
  const list = sim.state.pending;
  let i = list.length;
  while (i > 0 && list[i - 1].at > pending.at) {
    i--;
  }
  list.splice(i, 0, pending);
}

/** Lets time pass up to `to`: regeneration, auto-attacks, and the hits and statuses that were due. */
export function advance(sim: Sim, to: number) {
  const s = sim.state;
  const cfg = sim.cfg;
  for (;;) {
    let at = s.pending.length ? s.pending[0].at : Infinity;
    let what = 0;
    if (s.autoAt < at) {
      at = s.autoAt;
      what = 1;
    }
    for (let i = 0; i < s.regenAt.length; i++) {
      if (s.regenAt[i] < at) {
        at = s.regenAt[i];
        what = 2 + i;
      }
    }
    if (at > to + EPS) {
      break;
    }
    if (what === 0) {
      const p = s.pending.shift();
      if (p.gain) {
        addResource(sim, p.gain.resource, p.gain.amount, p.at, null, true);
      } else if (p.detonate !== undefined) {
        detonate(sim, p, p.at - DETONATE_AFTER);
      } else if (p.tick !== undefined) {
        if (s.until[p.tick] > p.at) {
          tickEffect(sim, p.tick, p.at, false, null);
        }
      } else if (p.expire !== undefined) {
        expire(sim, p.expire, p.at);
      } else if (p.grant >= 0) {
        grantStatus(sim, p.grant, Math.max(0, p.at));
      } else {
        const factor = (p.factor >= 0 ? p.factor : buffFactor(sim, p.at, p.sure, p.own, p.physical)) * (p.scale ?? 1);
        const potion = p.potion >= 0 ? p.potion : potionUp(sim, p.at);
        deal(sim, p.at, p.kind, p.potency, potion, factor, p.src);
        if (sim.log && p.src >= 0 && p.kind === "action") {
          // a cast: what buffs made of it is known as it lands
          sim.log.placed[p.src].factor = (factor * cfg.scale.action[potion]) / cfg.perPotency;
        }
      }
    } else if (what === 1) {
      deal(sim, at, "auto", cfg.autoPotency, potionUp(sim, at), buffFactor(sim, at, 0, true), -1);
      // haste shortens the delay of auto-attacks as it does the global cooldown
      let delay = (cfg.autoDelay * (100 - hasteAt(sim, at))) / 100;
      for (const status of cfg.autoStatuses) {
        if (s.until[status.index] > at) {
          delay *= (100 - status.haste) / 100;
        }
      }
      s.autoAt = at + delay;
    } else {
      const resource = cfg.job.resources[what - 2];
      addResource(sim, what - 2, at <= 0 ? resource.regen.before : resource.regen.amount, at, null, true);
      s.regenAt[what - 2] = at + resource.regen.every;
    }
  }
  s.now = Math.max(s.now, to);
}

function optionOn(action: RotationAction, step: RotationStep, key: string): boolean {
  return step.o?.[key] ?? action.options.find((o) => o.key === key)?.default ?? false;
}

// ---------------------------------------------------------------- one action

export const USED = 0;
export const FAILED = 1;
/** The fight was over before the action could start. */
export const ENDED = 2;
/** A potion of the loop that is not ready in this pass: passed over. */
export const SKIPPED = 3;

/** What a use tells besides its result: the form of a button that was played (`ActionSpec.button`). */
export interface UseReport {
  played?: RotationAction;
}

/**
 * Uses `action` as soon as it can be: at `fixedAt` before the pull, else after the pull.
 * An action that cannot be used changes nothing but the clock. A form of a button is played as
 * the form that can be used (`formOf`); `report` says which.
 */
export function use(sim: Sim, action: RotationAction, step: RotationStep, ref?: StepRef, fixedAt?: number, report?: UseReport): number {
  const played = formOf(sim, action, step, fixedAt);
  if (report) {
    report.played = played;
  }
  return useAs(sim, played, step, ref, fixedAt);
}

/** The errors for which a step that names a form of a button plays another form: what the form needs is missing, not its time. */
const SWAPPED_FOR = new Set<StepError["code"]>(["status", "gauge", "combo", "resource"]);

/**
 * The form of its button that a step naming `action` plays now (`ActionSpec.button`): the action
 * itself when it can be used, or when it cannot for its recast or for want of room; else the first
 * other form of the model's list that can be used; the action itself when none can (its error
 * stands). An action that is no form of a button is itself.
 */
export function formOf(sim: Sim, action: RotationAction, step: RotationStep, fixedAt?: number): RotationAction {
  const others = sim.cfg.job.forms?.get(action.id);
  // (the log's step is the form the player pressed)
  if (!others?.length || step.log) {
    return action;
  }
  const why = errorOf(sim, action, step, fixedAt);
  if (!why || !SWAPPED_FOR.has(why.code)) {
    return action;
  }
  return others.find((other) => !errorOf(sim, other, step, fixedAt)) ?? action;
}

/**
 * Why `action` cannot be used next in `sim`, tried on a copy; null when it can (or the fight is over).
 * For a step of the log it is what the model says, though the step is used all the same.
 */
export function errorOf(sim: Sim, action: RotationAction, step: RotationStep, fixedAt?: number): StepError | null {
  const tried: { error?: StepError } = {};
  return useAs(fork(sim), action, step, undefined, fixedAt, tried) === FAILED ? tried.error ?? null : null;
}

/**
 * Whether `action`, its step asking for a late weave, may be used late in `sim`: it can be used
 * then, and the next weaponskill (`SimState.nextGcd`) has no error it would not have after an
 * early use (a status granted a moment after the ability, which the weaponskill needs).
 */
function lateFits(sim: Sim, action: RotationAction, step: RotationStep): boolean {
  const late = fork(sim);
  if (useAs(late, action, step, undefined, undefined, undefined, true) !== USED) {
    return false;
  }
  const next = sim.state.nextGcd;
  const early = fork(sim);
  useAs(early, action, step, undefined, undefined, undefined, false);
  const nextError = (tried: Sim) => errorOf(tried, formOf(tried, next.action, next.step), next.step);
  return !nextError(late) || !!nextError(early);
}

/**
 * `use` for the action itself, whatever button it is a form of. With `dry` it only finds out
 * whether the action can be used: it stops before it does anything, and puts the error there.
 * `weaveLate` settles a late weave (`LATE_WEAVE`) where it applies, without trying it first: true
 * weaves it late, false early (see `lateFits`).
 */
function useAs(
  sim: Sim, action: RotationAction, step: RotationStep, ref?: StepRef, fixedAt?: number, dry?: { error?: StepError }, weaveLate?: boolean
): number {
  const cfg = sim.cfg;
  const s = sim.state;
  const prepull = fixedAt !== undefined;
  // the step is the log's: the model does not stop it (`RotationStep.log`)
  const logged = !!step.log;
  const floor = prepull ? fixedAt : 0;
  const ideal = Math.max(floor, action.gcd ? s.gcdAt : s.free);
  // when it would be pressed without a hold
  const natural = Math.max(ideal, s.free);
  // After a step of the log, a step of the log is pressed at its hold: what the step before left of
  // its animation or its cast does not hold it back (a logged cast ends sooner than the model's),
  // but it never comes before that step.
  const byLog = logged && !prepull && s.lastLog;
  // a step held to its time in a log (`RotationStep.t`) is not pressed before then; a hold that
  // is already past changes nothing
  const held = !prepull && (byLog || (step.t ?? 0) > natural + EPS);
  // when it is pressed; it may start later, waiting for its recast or for the boss
  const pressed = byLog ? Math.max(floor, step.t ?? 0, s.last) : held ? step.t : natural;
  let start = pressed;
  // only what was placed before the pull, at a time of its own, or an ability held to its time
  // in a log, can make a weaponskill late (the wait for its own hold is no clip, but is idle); a
  // step of the log pressed at its hold makes no clip of its own
  const clip = byLog ? 0 : natural - ideal;
  let wait = 0;
  let error: StepError | undefined;

  // what shortens the global cooldown is what is up as the action is pressed (and a gauge it goes
  // by is as the ticks before then left it)
  if (cfg.hasteByGauge) {
    advance(sim, pressed);
  }
  const haste = hasteAt(sim, pressed, action.id);
  const timed = (base: number) => (action.fixed ? base : scaledTime(cfg, base, haste));
  // a weaponskill's own recast gets shorter with speed, as the global cooldown does
  const recast = action.cd >= 0 ? (action.gcd && !action.spec.fixedRecast ? timed(action.recast) : action.recast) : 0;
  // a status that pays for the use takes no charge: it need not be ready (a ninjutsu under Kassatsu)
  const paid = action.when.some((v) => v.free && s.until[v.status] > seenAt(pressed));
  const due = action.cd >= 0 && !paid ? s.cdEnd[action.cd] - (action.charges - 1) * recast : -Infinity;
  // a step of the log after the pull that comes a hair before its recast is over came on time: the
  // log's times are no finer than that (`LOG_PRECISION`)
  const onTime = logged && !prepull && due > start + EPS && due - start <= LOG_PRECISION + EPS;
  const ready = onTime ? start : due;
  if (ready > start + EPS) {
    // a weaponskill does not wait for a recast of its own; an ability may, while it fits (below),
    // but not one of the log after the pull: the log says when it was used
    if (((action.gcd || logged) && !prepull) || (prepull && ready - start > MAX_WAIT)) {
      error = { code: "notReady", wait: ready - start };
    } else {
      wait = ready - start;
      start = ready;
    }
  }
  // time lost to the animation or the recast; waiting for the boss to come back is not
  const late = start - ideal;
  if (!error && action.needsTarget && !prepull) {
    const open = downtimeEnd(cfg, start);
    wait += open - start;
    start = open;
  }
  // An ability that waits for its hold, and for nothing after it, is used where the log has it, as
  // one placed before the pull is: when it is not over in time, the next weaponskill starts late.
  const placedByHold = held && wait === 0;
  let usedLate = false;
  if (!error && !action.gcd && !prepull && !placedByHold) {
    // an ability must be over when the next weaponskill can start: that one is never made late
    const gcdOpen = downtimeEnd(cfg, Math.max(0, s.gcdAt));
    const rolling = gcdOpen <= Math.max(0, s.gcdAt) + EPS;
    const lock = action.lock || cfg.lock;
    if (start + lock > gcdOpen + EPS) {
      error = ready > ideal + EPS ? { code: "notReady", wait: ready - ideal } : { code: "noRoom" };
    } else if (rolling && s.weaves >= MAX_WEAVES) {
      error = { code: "noRoom" };
    } else if (rolling && step.o?.[LATE_WEAVE] && !logged && !held && s.gcdAfterPull && s.nextGcd) {
      // Late weave: the last ability before a weaponskill, alone or after another, is used as late
      // as that one allows, over just as it can start; only where that leaves no error early use
      // would not
      const at = Math.max(start, gcdOpen - lock);
      const open = !action.needsTarget || downtimeEnd(cfg, at) <= at + EPS;
      if (open && at < cfg.fight - EPS && (weaveLate ?? lateFits(sim, action, step))) {
        start = at;
        usedLate = true;
      }
    }
  }
  // an action that cannot be used stays where it was pressed
  if (error) {
    start = pressed;
  }
  if (!prepull && start >= cfg.fight - EPS) {
    return ENDED;
  }
  const seen = seenAt(start);
  advance(sim, start);
  settle(sim, seen);

  const up = (status: number) => s.until[status] > seen;
  // what the action is under the statuses that are up: the first that applies
  const variant = action.when.find((v) => up(v.status));
  // what the element that is up makes of an action of an aspect (Astral Fire of a fire spell): its
  // damage, its cast and its cost, by the stacks there are now, before the action's own grants
  const aspect = action.aspect ? aspectAt(sim, action.aspect.name, seen) : null;
  const castBase = action.cast * (aspect?.cast ?? 1);
  // the seconds the statuses that are up take off a spell's cast, after speed and haste (Lightspeed's
  // 2.5): one they bring to nothing is instant, and spends nothing that makes a spell instant
  let less = 0;
  if (castBase > 0 && action.kind === "spell") {
    for (const c of cfg.castLess) {
      less += up(c.index) ? c.seconds : 0;
    }
  }
  // a spell that would take a cast time is instant under a status that makes the next spell so
  // (Swiftcast): which one, the first of the job's list that is up now, before the spell changes anything
  const casts = castBase > 0 && !variant?.instant && !(prepull && action.spec.instantBefore) && !(less > 0 && timed(castBase) - less <= EPS);
  const swiftBy = casts && action.gcd && action.kind === "spell" ? cfg.swiftStatuses.find((w) => up(w.index) && (!w.actions || w.actions.includes(action.id)))?.index ?? -1 : -1;
  // a status that lets a weaponskill of a combo count as its next step, whatever came before
  // (not the combos that run beside everything: Meikyo Shisui does not affect Iaijutsu)
  const anyCombo =
    action.chain >= 0 && !cfg.job.chainKeeps[action.chain] ? cfg.job.statuses.find((status) => status.anyCombo && up(status.index)) : undefined;
  let comboed =
    !!action.comboFrom && (!!anyCombo || (s.combo[action.chain] === action.comboFrom && s.comboUntil[action.chain] >= start));
  if (!error) {
    // (a step of the log finds a status it needs that ended a hair before it: `LOG_STATUS_SLACK`)
    // (not one it needs to be over)
    const slack = (status: number) => s.until[status] > seen - LOG_STATUS_SLACK;
    for (const r of action.requires) {
      const needed = logged && !r.not ? slack : up;
      const met = (r.all ? r.statuses.every(needed) : r.statuses.some(needed)) && (!r.stacks || s.stacks[r.status] === r.stacks);
      if (met === r.not) {
        error = { code: "status", status: r.status, stacks: r.stacks, ...(r.not ? { not: true } : {}) };
        break;
      }
    }
  }
  if (!error) {
    // a status that allows only the actions that need it, the potion and role actions included
    // (but for one that allows those: a Dancer's dances)
    const needs = (status: number) => action.requires.some((r) => !r.not && r.statuses.includes(status));
    const allowed = action.utility || action.id === POTION;
    const only = cfg.job.statuses.find((status) => status.exclusive && up(status.index) && !needs(status.index) && !(status.allowsUtility && allowed));
    if (only) {
      error = { code: "status", status: only.index, stacks: 0, not: true };
    }
  }
  if (!error && action.inCombat && prepull) {
    error = { code: "combat" };
  }
  if (!error && action.mustCombo && !comboed) {
    error = { code: "combo", from: action.comboFrom };
  }
  if (!error && action.needsReady >= 0 && !s.ready[action.needsReady]) {
    error = { code: "combo", from: cfg.job.ready[action.needsReady].by };
  }
  // What each cost takes now: an element doubles it or waives it (`StatusDef.aspects`), and a point of
  // the gauge that spares it (an Umbral Heart) is spent instead of the doubling. Not a cost that takes
  // all the gauge has, nor one whose gauge changes the potency.
  const dues = action.cost.map((c) => {
    const rule = aspect?.cost;
    if (!rule || rule.resource !== c.resource || c.takesAll || c.bonus || c.growHits || c.growTo || c.byAmount) {
      return { amount: c.amount, spare: -1 };
    }
    if (rule.factor > 1 && rule.spare >= 0 && s.res[rule.spare] >= 1 - EPS) {
      return { amount: c.amount, spare: rule.spare };
    }
    return { amount: c.amount * rule.factor, spare: -1 };
  });
  if (!error && !variant?.free) {
    for (let k = 0; k < action.cost.length; k++) {
      const c = action.cost[k];
      // a gauge that held more for a while has lost what was over
      s.res[c.resource] = Math.min(s.res[c.resource], maxOf(sim, c.resource, seen));
      if (!c.bonus && !(c.freeWith >= 0 && up(c.freeWith)) && s.res[c.resource] < dues[k].amount) {
        error = { code: "resource", resource: c.resource, amount: dues[k].amount, has: s.res[c.resource] };
        break;
      }
    }
  }
  if (!error && action.gauges) {
    const held = action.gauges.empty.find((r) => s.res[r] > 0);
    const full = action.gauges.notAllFull;
    if (held !== undefined) {
      error = { code: "gauge", resource: held };
    } else if (full.length && full.every((r) => s.res[r] >= maxOf(sim, r, seen))) {
      error = { code: "gauge", resource: full[0], full: true };
    }
  }
  // the gauges it empties together: how many hold something
  const filled = action.spend ? action.spend.of.filter((r) => s.res[r] > 0) : [];
  if (!error && action.spend && (action.spend.exactly ? filled.length !== action.spend.exactly : !filled.length)) {
    error = { code: "resource", resource: action.spend.of[0], amount: action.spend.exactly || 1, has: filled.length };
  }

  if (dry) {
    dry.error = error;
    return error ? FAILED : USED;
  }
  // The log always wins: its step is used where the model says it cannot be, as if what it needs
  // were there. What it spends is spent from what there is, never below nothing; a chance it needed
  // leaves the count of its chances alone.
  let overruled: StepError | undefined;
  if (error && logged && error.code !== "unknown") {
    overruled = error;
    error = undefined;
    // (an action that only exists in its combo was pressed in it)
    if (overruled.code === "combo") {
      comboed = !!action.comboFrom;
    }
    // a gauge that held more for a while has lost what was over, as the check of the costs has it
    if (!variant?.free) {
      for (const c of action.cost) {
        s.res[c.resource] = Math.min(s.res[c.resource], maxOf(sim, c.resource, seen));
      }
    }
  }
  // the potion of a loop waits for the pass in which it is ready
  const skipped =error?.code === "notReady" && action.id === POTION && ref?.part === "loop";
  const log = sim.log;
  let placed: PlacedStep | null = null;
  let src = -1;
  if (log && ref) {
    placed = {
      ...ref,
      action,
      at: start,
      end: start,
      cast: 0,
      ok: !error,
      error: skipped ? undefined : error,
      ...(overruled ? { overruled } : {}),
      ...(skipped ? { skipped } : {}),
      comboed: false,
      comboMissed: false,
      potency: 0,
      damage: 0,
      factor: 1,
      clip: error ? 0 : clip,
      wait: error ? 0 : wait,
      wasted: [],
      ...(usedLate && !error ? { late: true } : {}),
    };
    src = log.placed.push(placed) - 1;
  }
  if (error) {
    return skipped ? SKIPPED : FAILED;
  }

  // which of its grants and gains count is decided by what was up before it changed anything
  const counts = (g: CompiledGrant) =>
    (g.whenStatus < 0 || up(g.whenStatus)) &&
    // (with exactly so many stacks of it: the Paradox marker from Astral Fire III)
    (g.whenStacks === undefined || s.stacks[g.whenStatus] === g.whenStacks) &&
    (g.unlessStatus < 0 || !up(g.unlessStatus)) &&
    (!g.option || optionOn(action, step, g.option)) &&
    (!g.atLeast || s.res[g.atLeast.resource] >= g.atLeast.amount - EPS);
  // the stacks a grant comes with when they are a count: of a gauge or a status, or of the gauges it empties
  // (or the stacks the grant names: Transpose, one of Umbral Ice)
  const countOf = (g: CompiledGrant): number | undefined =>
    g.stacks !== undefined ? g.stacks : g.bySpend ? filled.length : g.stacksFrom ? (g.stacksFrom.resource >= 0 ? s.res[g.stacksFrom.resource] : up(g.stacksFrom.status) ? s.stacks[g.stacksFrom.status] : 0) : undefined;
  // the chance of a grant now: its own, or another while one gauge holds less than another (Verflare's
  // Verfire Ready, with the mana before what the action gains); 1 when the status that made the cast
  // instant makes it sure (Verthunder III with Acceleration)
  const chanceOf = (g: CompiledGrant): number =>
    g.sureWith >= 0 && g.sureWith === swiftBy
      ? 1
      : g.chanceWhen && s.res[g.chanceWhen.less] < s.res[g.chanceWhen.than] - EPS
        ? g.chanceWhen.chance
        : g.chance;
  const granted = [...action.grant, ...(comboed ? action.comboGrant : [])]
    .filter(counts)
    .map((g) => ({ g, stacks: countOf(g) }))
    .filter((x) => x.stacks !== 0)
    // what comes by chance comes when its counter is full; a sure one adds no try to it
    .filter((x) => !(x.g.proc >= 0) || chanceOf(x.g) >= 1 || roll(sim, x.g.proc, chanceOf(x.g)));
  const sure = (action.critical || variant?.critical ? 1 : 0) + (action.direct || variant?.direct ? 2 : 0);
  const gained = [...action.gain, ...(comboed ? action.comboGain : [])]
    .filter((g) => !g.when.length || g.when.some(up))
    // (by the stacks of a status, before the action's own grants: nothing when it is not up)
    .filter((g) => !g.byStacks || up(g.byStacks.status))
    .filter((g) => g.proc < 0 || roll(sim, g.proc, g.chance))
    .map((g) => ({
      resource: g.resource,
      amount: g.byStacks
        ? byCount(g.byStacks.amount, s.stacks[g.byStacks.status], 0)
        : g.onCritical
          ? g.amount * (sure & 1 ? 1 : criticalChance(sim, start))
          : g.amount,
    }));

  // potency a gauge adds when it has what the action would take
  let bonus = 0;
  // what a gauge taken whole makes of the pet's hits
  let grow = 1;
  if (!variant?.free) {
    for (let k = 0; k < action.cost.length; k++) {
      const c = action.cost[k];
      if (c.freeWith >= 0 && up(c.freeWith)) {
        spendStack(sim, c.freeWith, start);
      } else if (c.takesAll) {
        // all of it (Despair); or, when the other gauge holds something, that one, and a share is left (Flare and the Umbral Hearts)
        const has = s.res[c.resource];
        if (c.leaves && s.res[c.leaves.with] > 0) {
          addResource(sim, c.leaves.with, -s.res[c.leaves.with], start, placed);
          addResource(sim, c.resource, leftOf(has, c.leaves.share) - has, start, placed);
        } else {
          addResource(sim, c.resource, -has, start, placed);
        }
      } else if (c.growHits) {
        const spent = s.res[c.resource];
        const max = maxOf(sim, c.resource, seen);
        grow = 1 + ((c.growHits - 1) * Math.max(0, spent - c.amount)) / Math.max(1, max - c.amount);
        addResource(sim, c.resource, -spent, start, placed);
      } else if (c.growTo || c.byAmount) {
        // all of it: the potency grows with it (Apex Arrow), or is the table's for it (Pitch Perfect)
        const spent = s.res[c.resource];
        const max = maxOf(sim, c.resource, seen);
        bonus += c.byAmount
          ? byCount(c.byAmount, spent, 0)
          : ((c.growTo - action.potency) * Math.max(0, spent - c.amount)) / Math.max(1, max - c.amount);
        addResource(sim, c.resource, -spent, start, placed);
      } else if (!c.bonus) {
        // (what the element makes of it, or the spare point spent in place of the doubling)
        if (dues[k].spare >= 0) {
          addResource(sim, dues[k].spare, -1, start, placed);
        }
        if (dues[k].amount > 0 || !action.aspect) {
          addResource(sim, c.resource, -dues[k].amount, start, placed);
        }
      } else if (s.res[c.resource] >= c.amount) {
        const times = c.all ? Math.floor(s.res[c.resource] / c.amount) : 1;
        addResource(sim, c.resource, c.all ? -s.res[c.resource] : -c.amount, start, placed);
        bonus += c.bonus * times;
      }
    }
  }
  for (const r of filled) {
    addResource(sim, r, -s.res[r], start, placed);
    if (action.spend.gain) {
      gained.push({ resource: action.spend.gain.resource, amount: action.spend.gain.amount });
    }
  }
  // a use a status pays for takes no charge either: a ninjutsu under Kassatsu
  if (action.cd >= 0 && !variant?.free) {
    // used by the log before it was ready, or a hair before (`LOG_PRECISION`): no charge left, and its
    // recast starts over from this use
    s.cdEnd[action.cd] = overruled?.code === "notReady" || (onTime && start < due) ? start + action.charges * recast : Math.max(s.cdEnd[action.cd], start) + recast;
  }
  for (const r of action.reduce) {
    s.cdEnd[r.cd] -= r.seconds;
  }

  if (action.needsReady >= 0) {
    // (one use of it: a follow-up readied for two, a Coil's Bites, has one left)
    s.ready[action.needsReady] = Math.max(0, s.ready[action.needsReady] - 1);
  }
  if (action.gcd) {
    // the abilities the weaponskill before readied are gone with this one
    for (let i = 0; i < s.ready.length; i++) {
      if (cfg.job.ready[i].weave) {
        s.ready[i] = 0;
      }
    }
  }
  // readied anew, for as many uses as it is named (`ActionSpec.readies`)
  for (const follow of action.readies) {
    s.ready[follow] = 0;
  }
  for (const follow of action.readies) {
    s.ready[follow]++;
  }
  // (an ability of the log is placed as one before the pull is: it takes no room from the abilities after it)
  s.weaves = action.gcd ? 0 : s.weaves + (logged ? 0 : 1);
  s.lastLog = logged;
  // (what is used before the pull opens no gap: the abilities after the pull and before the first weaponskill are in none)
  if (action.gcd) {
    s.gcdAfterPull = !prepull;
  }
  if (action.id === cfg.job.burst?.anchor) {
    s.burstAt = start;
  }
  if (action.spec.endsCombos) {
    // every combo in progress ends with it: Manafication
    s.combo.fill(0);
  }
  if (action.gcd) {
    if (action.chain >= 0) {
      s.combo[action.chain] = comboed || !action.comboFrom ? action.comboAs : 0;
      s.comboUntil[action.chain] = start + COMBO_TIME;
      if (anyCombo) {
        spendStack(sim, anyCombo.index, start);
      }
    }
    if (!action.preservesCombo) {
      // an ordinary weaponskill ends the other combos, but for those that run beside everything
      for (let chain = 0; chain < s.combo.length; chain++) {
        if (chain !== action.chain && !cfg.job.chainKeeps[chain]) {
          s.combo[chain] = 0;
        }
      }
    }
    // what only lasts until the next weaponskill ends here, before this one grants its own;
    // not what this one spends a stack of itself (Executioner and its two weaponskills)
    const inCombo = action.chain >= 0 && !cfg.job.chainKeeps[action.chain];
    // (one that ends only with a weaponskill: a spell leaves Dualcast, a spell with a cast spends it as `swift`)
    const ends = (when: boolean | "combo" | "weaponskill") => when === true || (when === "combo" && inCombo) || (when === "weaponskill" && action.kind === "weaponskill");
    for (const status of cfg.job.statuses) {
      if (status.endsOnGcd && ends(status.endsOnGcd) && up(status.index) && !action.consume.includes(status.index)) {
        removeStatus(sim, status.index, start);
      }
    }
    s.idle += Math.max(0, late);
  }

  const cast = casts && swiftBy < 0 ? Math.max(0, timed(castBase) - less) : 0;
  s.last = start;
  // the mudras of a ninjutsu are no cast: the ninjutsu after them takes the time of an ability
  s.free = start + (cast > 0 ? cast + (action.fixed ? action.lock || cfg.lock : CASTER_TAX) : action.lock || cfg.lock);
  if (action.gcd) {
    // (under a status, another global cooldown: Rainbow Drip under Rainbow Bright; a Motif's, which nothing shortens)
    const global = variant?.global ?? action.global;
    s.gcdAt = start + Math.max(action.spec.fixedGlobal ? global : timed(global), cast);
  }
  if (placed) {
    placed.end = s.free;
    placed.cast = cast;
    placed.comboed = comboed;
    placed.comboMissed = !!action.comboFrom && !comboed;
  }

  const enemies = cfg.targets;
  // from the right side of the enemy, unless the step says the side was missed
  const sided = action.positional && optionOn(action, step, POSITIONAL) ? action.positional : undefined;
  // (by the stacks of a status: Radiant Encore)
  const own = action.potencyBy && up(action.potencyBy.status) ? byCount(action.potencyBy.potency, s.stacks[action.potencyBy.status], 0) : action.potency;
  const base =
    ((variant?.potency !== undefined
      ? (sided && variant.positional) || variant.potency
      : comboed
        ? sided?.combo ?? action.comboPotency
        : sided?.potency ?? own) + bonus) * (variant?.hits ?? 1);
  // a status that adds to the job's weaponskills that hit one enemy: Overheated
  let more = 0;
  if (base > 0 && action.kind === "weaponskill" && action.targets === undefined) {
    for (const status of cfg.potencyStatuses) {
      more += up(status.index) ? status.potency : 0;
    }
  }
  // (a physical attack: the statuses that raise only magic damage leave it alone, Embolden and Fleche)
  const physical = !!action.spec.physical;
  if (base > 0) {
    const potency = (base + more) * targetFactor(action.targets, enemies);
    // (and what the element made of it as it was used: it travels with a cast's hit)
    const damageUp = (variant?.damage ?? 1) * (aspect?.damage ?? 1);
    if (cast > 0) {
      // a cast lands when it ends, with the buffs of that moment
      addPending(sim, {
        at: start + cast, grant: -1, kind: "action", potency, potion: -1, factor: -1, sure, own: true, src, dotOf: 0, scale: damageUp,
        ...(physical ? { physical } : {}),
      });
    } else {
      const factor = buffFactor(sim, start, sure, true, physical) * damageUp;
      const potion = potionUp(sim, start);
      deal(sim, start, "action", potency, potion, factor, src);
      if (placed) {
        placed.factor = (factor * cfg.scale.action[potion]) / cfg.perPotency;
      }
    }
  }

  if (variant && !variant.keep) {
    spendStack(sim, variant.status, start);
  }
  // the status that made it instant is spent with it, once (not again when the variant or a consume named it)
  if (swiftBy >= 0 && !(variant && !variant.keep && variant.status === swiftBy) && !action.consume.includes(swiftBy)) {
    spendStack(sim, swiftBy, start);
  }
  for (const status of action.consume) {
    spendStack(sim, status, start);
  }
  // a spell that took a cast time grants what comes after a cast (Dualcast), now that its own cast
  // was decided: it is never made instant by what it grants
  if (cast > 0 && action.kind === "spell") {
    for (const status of cfg.afterCast) {
      grantStatus(sim, status, start, undefined, src);
    }
  }
  for (const { g, stacks } of granted) {
    if (g.delay > 0) {
      // before the pull nothing hits the player: what waits for a hit comes after it
      const at = Math.max(start, 0) + g.delay;
      addPending(sim, { at, grant: g.status, kind: "action", potency: 0, potion: 0, factor: 0, sure: 0, own: false, src: -1, dotOf: 0 });
    } else if (g.landed && cast > 0) {
      // as the cast ends, after its own hit (put in before it, at the same moment): Enochian
      addPending(sim, { at: start + cast, grant: g.status, kind: "action", potency: 0, potion: 0, factor: 0, sure: 0, own: false, src: -1, dotOf: 0 });
    } else {
      grantStatus(sim, g.status, start, g, src, stacks);
    }
  }
  // gains come after the grants: a status that widens a gauge (Bloodfest) is up when it is filled
  for (const g of gained) {
    addResource(sim, g.resource, g.amount, start, placed);
  }
  // the tick effect of a status that is up, for sure: Empyreal Arrow's Repertoire
  for (const status of action.ticks) {
    if (up(status)) {
      tickEffect(sim, status, start, true, placed);
    }
  }
  // a status on the target that counts the job's weaponskills that land (Wildfire)
  if (action.gcd && base > 0 && action.kind === "weaponskill") {
    for (const status of cfg.job.statuses) {
      // (one that lands as it ends counts: it goes off just after)
      if (status.detonate && s.until[status.index] > start - EPS) {
        s.stacks[status.index] = Math.min(status.detonate.max, s.stacks[status.index] + 1);
        logStacks(sim, status.index, start);
      }
    }
  }
  // an action that ends such a status at once (Detonator): it deals what it holds now
  if (action.detonates >= 0) {
    const due = s.pending.find((p) => p.detonate === action.detonates);
    if (due) {
      s.pending = s.pending.filter((p) => p !== due);
      detonate(sim, due, start);
    }
  }
  // a weaponskill or a spell: not a ninjutsu, which the game counts as neither
  if (action.gcd && base > 0 && (action.kind === "weaponskill" || action.kind === "spell") && !action.spec.noOnGcd) {
    for (const status of cfg.job.statuses) {
      if (status.onGcdGain.length && up(status.index) && s.stacks[status.index] > 0) {
        for (const g of status.onGcdGain) {
          addResource(sim, g.resource, g.amount, start, placed);
        }
        if (status.onGcdHit) {
          deal(sim, start, "action", status.onGcdHit, potionUp(sim, start), buffFactor(sim, start, 0, true), src);
        }
        spendStack(sim, status.index, start);
      }
    }
  }

  if (action.dot && (comboed || !action.dot.combo)) {
    applyDot(sim, action, start, src);
  }
  // damage over time started over: only what is on the target (Iron Jaws)
  for (const id of action.refresh) {
    const other = cfg.job.byId.get(id);
    if (up(other.dotStatus)) {
      applyDot(sim, other, start, src);
    }
  }
  if (action.hits.length) {
    // a pet copies the stats of the moment it is called, the potion with them
    const potion = action.pet ? potionUp(sim, start) : -1;
    for (const hit of action.hits) {
      addPending(sim, {
        // (a timer counts from the use, before the pull too, and never lands before it: an Earthly Star)
        at: hit.fromUse ? Math.max(0, start + hit.delay) : Math.max(0, start) + hit.delay,
        grant: -1,
        kind: action.pet ? "pet" : "action",
        potency: hit.potency * grow * targetFactor(hit.targets, enemies),
        potion,
        factor: -1,
        sure: 0,
        own: !action.pet,
        src,
        dotOf: 0,
        ...(physical && !action.pet ? { physical } : {}),
        // (the action it is from, for what cuts it short: a pet's, or a hit that can be cut)
        ...(action.pet || hit.cut ? { from: action.id } : {}),
        ...(hit.cut ? { cut: hit.cut } : {}),
      });
    }
  }
  if (action.cutsPet) {
    // the pet is cut short: what it would still do is dropped, or comes at once
    const of = action.cutsPet.of;
    const finish = s.pending.filter((p) => p.from === of && p.cut === "finish");
    s.pending = s.pending.filter((p) => p.from !== of || !p.cut);
    const first = finish.length ? finish[0].at : 0;
    let last = start;
    for (const p of finish) {
      const at = start + (p.at - first);
      last = Math.max(last, at);
      addPending(sim, { ...p, at });
    }
    const status = action.cutsPet.status;
    if (status >= 0 && up(status)) {
      endStatusAt(sim, status, last);
    }
  }
  return USED;
}

/** Puts the damage over time of `action` on the target at `start`, in place of what is left of it. */
function applyDot(sim: Sim, action: RotationAction, start: number, src: number) {
  const s = sim.state;
  const dot = action.dot;
  // using it again replaces what is left of it
  s.pending = s.pending.filter((p) => p.dotOf !== action.id);
  // and it takes the place of the damage over time it cannot be stacked with: their ticks to come and
  // their status end (Eukrasian Dosis III and Eukrasian Dyskrasia)
  for (const id of dot.instead || []) {
    s.pending = s.pending.filter((p) => p.dotOf !== id);
    const status = sim.cfg.job.byId.get(id)?.dotStatus ?? -1;
    if (status >= 0 && s.until[status] > Math.max(0, start)) {
      removeStatus(sim, status, Math.max(0, start));
    }
  }
  const potency = dot.potency * targetFactor(action.targets, sim.cfg.targets);
  const factor = dot.ground ? -1 : buffFactor(sim, start, 0, true, !!action.spec.physical);
  const potion = dot.ground ? -1 : potionUp(sim, start);
  // from the moment it is there, `DotDef.delay` after the use (used before the pull, that long after the
  // pull, as a grant's `delay` counts)
  const delay = dot.delay ?? 0;
  const from = Math.max(0, start) + delay;
  for (let tick = 0; tick < Math.floor(dot.duration / TICK); tick++) {
    // the server's ticks are not in step with the use: on average the first comes half a tick in
    addPending(sim, { at: from + (tick + 0.5) * TICK, grant: -1, kind: "dot", potency, potion, factor, sure: 0, own: true, src, dotOf: action.id });
  }
  if (action.dotStatus >= 0 && delay > 0) {
    addPending(sim, { at: from, grant: action.dotStatus, kind: "action", potency: 0, potion: 0, factor: 0, sure: 0, own: false, src: -1, dotOf: 0 });
  } else if (action.dotStatus >= 0) {
    grantStatus(sim, action.dotStatus, from, undefined, src);
  }
  if (action.dotShows >= 0) {
    drawStatus(sim, action.dotShows, from, from + dot.duration);
  }
}

// ---------------------------------------------------------------- a whole rotation

export interface Totals {
  from: number;
  to: number;
  damage: number;
  /** Damage counted in potency of a plain hit: tooltip potency with every buff in it. */
  potency: number;
  dps: number;
  pps: number;
}

export interface LoopInfo {
  /** When the loop starts. */
  at: number;
  /** Seconds one pass takes: from its start to the start of the next, or to its last action's end. */
  period: number;
  /** Passes started. */
  passes: number;
}

export interface SimResult {
  cfg: SimConfig;
  placed: PlacedStep[];
  events: DamageEvent[];
  spans: StatusSpan[];
  /** For each gauge, its value over time as [time, value] points. */
  series: [number, number][][];
  /** When the rotation ends: the fight's end with a loop, else its last action's. */
  end: number;
  loop?: LoopInfo;
  total: Totals;
  /** The time before the loop, and the loop. Without a loop the opener is everything. */
  opener: Totals;
  looped?: Totals;
  /** Seconds weaponskills and spells started late. */
  idle: number;
  wasted: number[];
  wastedRegen: number[];
  /** For each status the job keeps up: seconds it was down after it was first up. */
  down: { status: number; seconds: number }[];
  /** Steps that could not be used. */
  errors: number;
}

function totals(events: DamageEvent[], perPotency: number, from: number, to: number): Totals {
  let damage = 0;
  for (const e of events) {
    if (e.at >= from - EPS && e.at < to - EPS) {
      damage += e.damage;
    }
  }
  const seconds = Math.max(to - from, 0);
  const potency = damage / perPotency;
  return { from, to, damage, potency, dps: seconds > 0 ? damage / seconds : 0, pps: seconds > 0 ? potency / seconds : 0 };
}

/** The steps before the pull in the order they are used. */
export function sortedPrepull(prepull: PrepullStep[]): { step: PrepullStep; index: number }[] {
  return prepull.map((step, index) => ({ step, index })).sort((a, b) => a.step.at - b.step.at || a.index - b.index);
}

/** What playing a rotation to its end leaves, besides the state. */
export interface RunResult {
  /** When the rotation ends: the fight's end with a loop, else its last action's. */
  end: number;
  /** When each pass of the loop started. */
  passStarts: number[];
  /** When the last action used was over. */
  lastEnd: number;
  /** Steps that could not be used. */
  errors: number;
}

/**
 * Plays a rotation on `sim`: what is before the pull, the opener, then the loop until the
 * fight ends. With `maxErrors`, stops as soon as more steps than that have failed.
 */
export function run(sim: Sim, doc: RotationDoc, maxErrors = Infinity): RunResult {
  const cfg = sim.cfg;
  const job = cfg.job;
  const s = sim.state;
  const log = sim.log;
  let errors = 0;
  const unknown = (ref: StepRef, at: number) => {
    log?.placed.push({
      ...ref, action: null, at, end: at, cast: 0, ok: false, error: { code: "unknown" }, comboed: false,
      comboMissed: false, potency: 0, damage: 0, factor: 1, clip: 0, wait: 0, wasted: [],
    });
  };

  const before = sortedPrepull(doc.prepull || []);
  if (before.length) {
    // regeneration ticks on the server's clock: start it at the tick before the first action
    const first = Math.min(0, before[0].step.at);
    for (let i = 0; i < s.regenAt.length; i++) {
      const regen = job.resources[i].regen;
      if (regen) {
        s.regenAt[i] = Math.floor(first / regen.every) * regen.every;
      }
    }
  }
  for (const { step, index } of before) {
    const action = job.byId.get(step.a);
    const ref: StepRef = { part: "prepull", index, pass: 0 };
    if (!action) {
      unknown(ref, step.at);
      errors++;
    } else if (use(sim, action, step, ref, Math.min(step.at, 0)) !== USED) {
      errors++;
    }
  }

  const steps = doc.steps || [];
  const loopStart = Math.max(0, Math.min(doc.loopStart ?? steps.length, steps.length));
  let ended = false;
  const play = (index: number, part: "opener" | "loop", pass: number): boolean => {
    const action = job.byId.get(steps[index].a);
    const ref: StepRef = { part, index, pass };
    if (!action) {
      unknown(ref, Math.max(0, s.free));
      errors++;
      return false;
    }
    // what comes next, for a late weave: in the opener the next step (the loop's first after its
    // last), in the loop the next one or, after its last, its first again for the next pass
    const next = index + 1 < steps.length ? index + 1 : part === "loop" ? loopStart : -1;
    s.nextGcd = nextGcdOf(job, steps[next]);
    const result = use(sim, action, steps[index], ref);
    s.nextGcd = null;
    ended = result === ENDED;
    if (result === FAILED) {
      errors++;
    }
    return result === USED;
  };

  for (let i = 0; i < loopStart && !ended && errors <= maxErrors; i++) {
    play(i, "opener", 0);
  }

  const passStarts: number[] = [];
  if (loopStart < steps.length) {
    while (!ended && errors <= maxErrors) {
      let first = -1;
      for (let i = loopStart; i < steps.length && !ended && errors <= maxErrors; i++) {
        if (play(i, "loop", passStarts.length) && first < 0) {
          first = s.last;
        }
      }
      // a pass in which nothing could be used would repeat forever
      if (first < 0) {
        break;
      }
      passStarts.push(first);
    }
  }

  const lastEnd = Math.max(0, s.free, s.gcdAt);
  const end = passStarts.length ? cfg.fight : Math.min(cfg.fight, lastEnd);
  advance(sim, end);
  return { end, passStarts, lastEnd, errors };
}

export function simulate(job: RotationJob, doc: RotationDoc, cfg = buildConfig(job, doc.settings)): SimResult {
  const sim = newSim(cfg, true);
  const s = sim.state;
  const log = sim.log;
  const { end, passStarts, lastEnd, errors } = run(sim, doc);
  const loop: LoopInfo | undefined = passStarts.length
    ? {
        at: passStarts[0],
        period: passStarts.length > 1 ? passStarts[1] - passStarts[0] : Math.max(0, lastEnd - passStarts[0]),
        passes: passStarts.length,
      }
    : undefined;

  const events = log.events.filter((e) => e.at < end - EPS);
  const spans = log.spans
    .map((span) => {
      const to = Math.min(span.to, end);
      return { ...span, to, ...(span.stacks ? { stacks: span.stacks.filter(([at]) => at < to) } : {}) };
    })
    .filter((span) => span.to > span.from);
  const down = job.statuses
    .filter((status) => status.upkeep)
    .map((status) => {
      const own = spans.filter((span) => span.status === status.index);
      const up = own.reduce((sum, span) => sum + (span.to - Math.max(0, span.from)), 0);
      return { status: status.index, seconds: own.length ? Math.max(0, end - Math.max(0, own[0].from) - up) : end };
    });

  return {
    cfg,
    placed: log.placed,
    events,
    spans,
    series: log.series.map((points) => points.filter(([at]) => at <= end + EPS)),
    end,
    loop,
    total: totals(events, cfg.perPotency, 0, end),
    opener: totals(events, cfg.perPotency, 0, loop ? loop.at : end),
    looped: loop ? totals(events, cfg.perPotency, loop.at, end) : undefined,
    idle: s.idle,
    wasted: s.wasted,
    wastedRegen: s.wastedRegen,
    down,
    errors,
  };
}

/** The damage of a rotation over its fight, without the record `simulate` keeps: for searches. */
export function evaluate(doc: RotationDoc, cfg: SimConfig, maxErrors = Infinity): { damage: number; errors: number; end: number; idle: number } {
  const sim = newSim(cfg, false);
  const { end, errors } = run(sim, doc, maxErrors);
  return { damage: sim.state.damage, errors, end, idle: sim.state.idle };
}

export { POTION };
