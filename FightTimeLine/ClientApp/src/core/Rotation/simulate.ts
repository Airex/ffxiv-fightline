import { DamageScale, damageScale, expectedHitFactor, gcdTime, hitFactor } from "./formulas";
import {
  CompiledGrant,
  POTION,
  PrepullStep,
  RotationAction,
  RotationDoc,
  RotationJob,
  RotationSettings,
  RotationStep,
} from "./model";
import { BuffTimeline, buffsAt, buildBuffTimeline } from "./partyBuffs";

/*
  Plays a rotation: the actions in the order given, each as early as the game allows.

  A weaponskill or spell starts when the global cooldown lets it, and nothing may make it late:
  an ability is woven only if its animation is over by then. So two abilities fit between two
  weaponskills at the usual speed (a potion and one more), and a third is an error: it is left
  out, as is an action whose recast, status or gauge is missing. An ability may wait for its
  recast while it still fits. Nothing is random: critical and direct hits count at their average.

  The potion is the one action a loop may hold without being able to use it every time: its
  recast is longer than any loop. In a pass where it is not ready it is passed over, without an
  error, so a potion placed in a two-minute loop is drunk every third pass.
*/

const EPS = 1e-6;
/** Before the pull an action placed too early for its recast moves this far at most. */
export const MAX_WAIT = 10;
/** Abilities between two weaponskills, whatever the animation lock is set to. */
export const MAX_WEAVES = 2;
const COMBO_TIME = 30;
/** Seconds between the ticks of damage over time. */
const TICK = 3;
/** What a cast adds before the next action can start. */
const CASTER_TAX = 0.1;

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
  /** The statuses that raise the job's own damage, and the potion's. */
  damageStatuses: { index: number; damage: number }[];
  potionStatus: number;
  autoDelay: number;
  autoPotency: number;
  /** Recast and cast times with the job's speed, by their base time. */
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
    buffs: buildBuffTimeline(settings.party || [], fight, job.def.melee),
    downtime,
    damageStatuses: job.statuses.filter((s) => s.damage).map((s) => ({ index: s.index, damage: s.damage })),
    potionStatus: job.statuses.find((s) => s.potion)?.index ?? -1,
    autoDelay: job.def.autoAttack.delay,
    autoPotency: job.def.autoAttack.potency,
    times: new Map(),
  };
}

/** `base` seconds of recast or cast on the global cooldown, at the job's speed. */
export function scaledTime(cfg: SimConfig, base: number): number {
  let time = cfg.times.get(base);
  if (time === undefined) {
    time = gcdTime(base, cfg.speed);
    cfg.times.set(base, time);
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
  /** The placed step it belongs to, -1 for none. */
  src: number;
  /** The action whose damage over time it is a tick of. */
  dotOf: number;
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
}

export type StepError =
  | { code: "notReady"; wait: number }
  /** An ability that would make the next weaponskill late. */
  | { code: "noRoom" }
  /** A status it needs is missing, or (`not`) one that shuts it out is up. */
  | { code: "status"; status: number; stacks: number; not?: boolean }
  /** An action that only exists as the next step of its combo, used without the step before. */
  | { code: "combo"; from: number }
  | { code: "resource"; resource: number; amount: number; has: number }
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
  /** Seconds a weaponskill started late because what was placed before the pull was not over. */
  clip: number;
  /** Seconds it waited: an ability for its recast (it still fit), anything for the boss to come back. */
  wait: number;
  wasted: { resource: number; amount: number }[];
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
    until: job.statuses.map(() => -Infinity),
    stacks: job.statuses.map(() => 0),
    cdEnd: new Array(job.groups).fill(-Infinity),
    combo: job.chainKeeps.map(() => 0),
    comboUntil: job.chainKeeps.map(() => -Infinity),
    pending: [],
    regenAt: job.resources.map((r) => (r.regen ? 0 : Infinity)),
    autoAt: 0,
    damage: 0,
    potency: 0,
    idle: 0,
    wasted: job.resources.map(() => 0),
    wastedRegen: job.resources.map(() => 0),
  };
  return {
    cfg,
    state,
    log: log
      ? {
          placed: [],
          events: [],
          spans: [],
          open: job.statuses.map(() => -1),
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
    pending: s.pending.slice(),
    regenAt: s.regenAt.slice(),
    wasted: s.wasted.slice(),
    wastedRegen: s.wastedRegen.slice(),
  };
}

/** A copy to try actions on; it keeps no log. */
export function fork(sim: Sim): Sim {
  return { cfg: sim.cfg, state: cloneState(sim.state), log: null };
}

// ---------------------------------------------------------------- pieces

/** What a gauge holds at `at`: more while the status that widens it is up. */
function maxOf(sim: Sim, index: number, at: number): number {
  const resource = sim.cfg.job.resources[index];
  return resource.maxStatus >= 0 && sim.state.until[resource.maxStatus] > at ? resource.maxWith.max : resource.max;
}

function addResource(sim: Sim, index: number, amount: number, at: number, placed: PlacedStep | null, regen = false) {
  const s = sim.state;
  const max = maxOf(sim, index, at);
  const value = s.res[index] + amount;
  if (value > max) {
    if (regen) {
      // before the pull a full gauge loses nothing worth telling
      s.wastedRegen[index] += at > 0 ? value - max : 0;
    } else {
      s.wasted[index] += value - max;
      placed?.wasted.push({ resource: index, amount: value - max });
    }
  }
  s.res[index] = Math.max(0, Math.min(max, value));
  sim.log?.series[index].push([Math.max(0, at), s.res[index]]);
}

function grantStatus(sim: Sim, index: number, at: number, grant?: CompiledGrant) {
  const s = sim.state;
  const def = sim.cfg.job.statuses[index];
  const duration = def.duration || Infinity;
  const active = s.until[index] > at;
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
    s.stacks[index] = def.stacks || 0;
  }
  const log = sim.log;
  if (log) {
    if (active && log.open[index] >= 0) {
      log.spans[log.open[index]].to = s.until[index];
    } else {
      log.open[index] = log.spans.push({ status: index, from: at, to: s.until[index] }) - 1;
    }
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

/** Spends a stack of a status, and the status with its last one. */
function spendStack(sim: Sim, index: number, at: number) {
  if (sim.state.stacks[index] > 1) {
    sim.state.stacks[index]--;
  } else {
    removeStatus(sim, index, at);
  }
}

/** What the job's own statuses multiply its damage by at `at`. */
function ownFactor(sim: Sim, at: number): number {
  let factor = 1;
  for (const status of sim.cfg.damageStatuses) {
    if (sim.state.until[status.index] > at) {
      factor *= status.damage;
    }
  }
  return factor;
}

/**
 * What the party's buffs make of a hit at `at`, critical and direct hits averaged in.
 * `sure`: the hit is always critical (1), always direct (2), or both (3).
 */
function partyFactor(cfg: SimConfig, at: number, sure = 0): number {
  const buffs = buffsAt(cfg.buffs, at);
  return buffs.damage * hitFactor(cfg.scale, buffs.critical, buffs.directHit, (sure & 1) > 0, (sure & 2) > 0);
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
      if (p.grant >= 0) {
        grantStatus(sim, p.grant, Math.max(0, p.at));
      } else {
        const factor = p.factor >= 0 ? p.factor : partyFactor(cfg, p.at, p.sure) * (p.own ? ownFactor(sim, p.at) : 1);
        deal(sim, p.at, p.kind, p.potency, p.potion >= 0 ? p.potion : potionUp(sim, p.at), factor, p.src);
      }
    } else if (what === 1) {
      deal(sim, at, "auto", cfg.autoPotency, potionUp(sim, at), partyFactor(cfg, at) * ownFactor(sim, at), -1);
      s.autoAt = at + cfg.autoDelay;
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

/**
 * Uses `action` as soon as it can be: at `fixedAt` before the pull, else after the pull.
 * An action that cannot be used changes nothing but the clock.
 */
export function use(sim: Sim, action: RotationAction, step: RotationStep, ref?: StepRef, fixedAt?: number): number {
  const cfg = sim.cfg;
  const s = sim.state;
  const prepull = fixedAt !== undefined;
  const floor = prepull ? fixedAt : 0;
  const ideal = Math.max(floor, action.gcd ? s.gcdAt : s.free);
  // when it is pressed; it may start later, waiting for its recast or for the boss
  const pressed = Math.max(ideal, s.free);
  let start = pressed;
  // only what was placed before the pull, at a time of its own, can make a weaponskill late
  const clip = start - ideal;
  let wait = 0;
  let error: StepError | undefined;

  // a weaponskill's own recast gets shorter with speed, as the global cooldown does
  const recast = action.cd >= 0 ? (action.gcd ? scaledTime(cfg, action.recast) : action.recast) : 0;
  const ready = action.cd >= 0 ? s.cdEnd[action.cd] - (action.charges - 1) * recast : -Infinity;
  if (ready > start + EPS) {
    // a weaponskill does not wait for a recast of its own; an ability may, while it fits (below)
    if ((action.gcd && !prepull) || (prepull && ready - start > MAX_WAIT)) {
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
  if (!error && !action.gcd && !prepull) {
    // an ability must be over when the next weaponskill can start: that one is never made late
    const gcdOpen = downtimeEnd(cfg, Math.max(0, s.gcdAt));
    const rolling = gcdOpen <= Math.max(0, s.gcdAt) + EPS;
    if (start + (action.lock || cfg.lock) > gcdOpen + EPS) {
      error = ready > ideal + EPS ? { code: "notReady", wait: ready - ideal } : { code: "noRoom" };
    } else if (rolling && s.weaves >= MAX_WEAVES) {
      error = { code: "noRoom" };
    }
  }
  // an action that cannot be used stays where it was pressed
  if (error) {
    start = pressed;
  }
  if (!prepull && start >= cfg.fight - EPS) {
    return ENDED;
  }
  advance(sim, start);

  const up = (status: number) => s.until[status] > start;
  // what the action is under the statuses that are up: the first that applies
  const variant = action.when.find((v) => up(v.status));
  const comboed = !!action.comboFrom && s.combo[action.chain] === action.comboFrom && s.comboUntil[action.chain] >= start;
  if (!error) {
    for (const r of action.requires) {
      if (r.not ? up(r.status) : !up(r.status) || (r.stacks && s.stacks[r.status] !== r.stacks)) {
        error = { code: "status", status: r.status, stacks: r.stacks, ...(r.not ? { not: true } : {}) };
        break;
      }
    }
  }
  if (!error && action.mustCombo && !comboed) {
    error = { code: "combo", from: action.comboFrom };
  }
  if (!error && !variant?.free) {
    for (const c of action.cost) {
      // a gauge that held more for a while has lost what was over
      s.res[c.resource] = Math.min(s.res[c.resource], maxOf(sim, c.resource, start));
      if (!(c.freeWith >= 0 && up(c.freeWith)) && s.res[c.resource] < c.amount) {
        error = { code: "resource", resource: c.resource, amount: c.amount, has: s.res[c.resource] };
        break;
      }
    }
  }

  // the potion of a loop waits for the pass in which it is ready
  const skipped = error?.code === "notReady" && action.id === POTION && ref?.part === "loop";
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
      ...(skipped ? { skipped } : {}),
      comboed: false,
      comboMissed: false,
      potency: 0,
      damage: 0,
      factor: 1,
      clip: error ? 0 : clip,
      wait: error ? 0 : wait,
      wasted: [],
    };
    src = log.placed.push(placed) - 1;
  }
  if (error) {
    return skipped ? SKIPPED : FAILED;
  }

  // which of its grants count is decided by what was up before it changed anything
  const counts = (g: CompiledGrant) => (g.whenStatus < 0 || up(g.whenStatus)) && (!g.option || optionOn(action, step, g.option));
  const granted = [...action.grant, ...(comboed ? action.comboGrant : [])].filter(counts);

  if (!variant?.free) {
    for (const c of action.cost) {
      if (c.freeWith >= 0 && up(c.freeWith)) {
        spendStack(sim, c.freeWith, start);
      } else {
        addResource(sim, c.resource, -c.amount, start, placed);
      }
    }
  }
  if (action.cd >= 0) {
    s.cdEnd[action.cd] = Math.max(s.cdEnd[action.cd], start) + recast;
  }
  for (const r of action.reduce) {
    s.cdEnd[r.cd] -= r.seconds;
  }

  s.weaves = action.gcd ? 0 : s.weaves + 1;
  if (action.gcd) {
    if (action.chain >= 0) {
      s.combo[action.chain] = comboed || !action.comboFrom ? action.id : 0;
      s.comboUntil[action.chain] = start + COMBO_TIME;
    }
    if (!action.preservesCombo) {
      // an ordinary weaponskill ends the other combos, but for those that run beside everything
      for (let chain = 0; chain < s.combo.length; chain++) {
        if (chain !== action.chain && !cfg.job.chainKeeps[chain]) {
          s.combo[chain] = 0;
        }
      }
    }
    // what only lasts until the next weaponskill ends here, before this one grants its own
    for (const status of cfg.job.statuses) {
      if (status.endsOnGcd && up(status.index)) {
        removeStatus(sim, status.index, start);
      }
    }
    s.idle += Math.max(0, late);
  }

  const cast = action.cast > 0 && !variant?.instant ? scaledTime(cfg, action.cast) : 0;
  s.last = start;
  s.free = start + (cast > 0 ? cast + CASTER_TAX : action.lock || cfg.lock);
  if (action.gcd) {
    s.gcdAt = start + Math.max(scaledTime(cfg, action.global), cast);
  }
  if (placed) {
    placed.end = s.free;
    placed.cast = cast;
    placed.comboed = comboed;
    placed.comboMissed = !!action.comboFrom && !comboed;
  }

  const enemies = cfg.targets;
  const base = variant?.potency ?? (comboed ? action.comboPotency : action.potency);
  const sure = (action.critical || variant?.critical ? 1 : 0) + (action.direct || variant?.direct ? 2 : 0);
  if (base > 0) {
    const potency = base * targetFactor(action.targets, enemies);
    if (cast > 0) {
      // a cast lands when it ends, with the buffs of that moment
      addPending(sim, { at: start + cast, grant: -1, kind: "action", potency, potion: -1, factor: -1, sure, own: true, src, dotOf: 0 });
    } else {
      const at = Math.max(0, start);
      const factor = partyFactor(cfg, at, sure) * ownFactor(sim, start);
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
  for (const status of action.consume) {
    spendStack(sim, status, start);
  }
  for (const g of granted) {
    if (g.delay > 0) {
      // before the pull nothing hits the player: what waits for a hit comes after it
      const at = Math.max(start, 0) + g.delay;
      addPending(sim, { at, grant: g.status, kind: "action", potency: 0, potion: 0, factor: 0, sure: 0, own: false, src: -1, dotOf: 0 });
    } else {
      grantStatus(sim, g.status, start, g);
    }
  }
  // gains come after the grants: a status that widens a gauge (Bloodfest) is up when it is filled
  for (const g of action.gain) {
    addResource(sim, g.resource, g.amount, start, placed);
  }
  if (comboed) {
    for (const g of action.comboGain) {
      addResource(sim, g.resource, g.amount, start, placed);
    }
  }
  if (action.gcd && base > 0) {
    for (const status of cfg.job.statuses) {
      if (status.onGcdGain.length && s.until[status.index] > start && s.stacks[status.index] > 0) {
        for (const g of status.onGcdGain) {
          addResource(sim, g.resource, g.amount, start, placed);
        }
        spendStack(sim, status.index, start);
      }
    }
  }

  if (action.dot) {
    const dot = action.dot;
    // using it again replaces what is left of it
    s.pending = s.pending.filter((p) => p.dotOf !== action.id);
    const potency = dot.potency * targetFactor(action.targets, enemies);
    const factor = dot.ground ? -1 : partyFactor(cfg, Math.max(0, start)) * ownFactor(sim, start);
    const potion = dot.ground ? -1 : potionUp(sim, start);
    for (let tick = 0; tick < Math.floor(dot.duration / TICK); tick++) {
      // the server's ticks are not in step with the use: on average the first comes half a tick in
      addPending(sim, { at: Math.max(0, start) + (tick + 0.5) * TICK, grant: -1, kind: "dot", potency, potion, factor, sure: 0, own: true, src, dotOf: action.id });
    }
  }
  if (action.hits.length) {
    // a pet copies the stats of the moment it is called, the potion with them
    const potion = action.pet ? potionUp(sim, start) : -1;
    for (const hit of action.hits) {
      addPending(sim, {
        at: Math.max(0, start) + hit.delay,
        grant: -1,
        kind: action.pet ? "pet" : "action",
        potency: hit.potency * targetFactor(hit.targets, enemies),
        potion,
        factor: -1,
        sure: 0,
        own: !action.pet,
        src,
        dotOf: 0,
      });
    }
  }
  return USED;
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
    const result = use(sim, action, steps[index], ref);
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
  const spans = log.spans.map((span) => ({ ...span, to: Math.min(span.to, end) })).filter((span) => span.to > span.from);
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
