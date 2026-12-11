import { Holders } from "../Holders";
import { AbilityMap, AbilityUsageMap, BossAttackMap } from "../Maps";
import { IAbilityUsageMapData } from "../Maps/AbilityUsageMap";
import { ISettingData, SettingsEnum } from "../Models";
import { startOffsetConst } from "../Utils";
import { calculateDuration } from "../Durations/functions";
import {
  abilityLevelValid,
  attacksInOrder,
  calculateAvailDefsForAttack,
  calculateDefsForAttack,
  calculateMitigationForAttack,
  getTimeGoodAbilityToUse,
  HealthTracker,
  isAbilityAvailableForAttack,
  ShieldTracker,
} from "../Defensives/functions";
import { MitigationsResult } from "../Defensives/types";
import { planWith, planWithOnly, planWithout } from "./WhatIf";
import { abilityAllowed, abilityKey, AutoPlanRun, AutoPlanScope, AutoPlanSettings } from "./AutoPlanSettings";

/*
 * Auto-plan: adds mitigation to a plan until every hit leaves each player above a floor of HP.
 * It does not look for the most mitigation, only for enough: for each hit below the floor it
 * adds the abilities that are free there (the side panel's Available, at the time Add picks),
 * one at a time, in the order the settings prefer, then takes back any the floor does not need.
 *
 * It is greedy, one hit at a time, so it is not the best plan possible: an estimate on top of
 * an estimate, as hits vary by a few percent [VERIFY].
 */

/** The usage setting that marks a use auto-plan added. Editing the use's settings drops it: the use is then the user's. */
export const AUTO_PLAN_SETTING = "autoPlan";

/** A use auto-plan adds. */
export interface AutoPlanUse {
  /** The ability (its AbilityMap id). */
  abilityId: string;
  at: Date;
  /** The player it is used on, for an ability used on another player. */
  target?: string;
  /** The attack it was added for. */
  attackId: string;
}

/**
 * Why a hit is still below the floor: it has no damage to plan for, nothing helps there, what
 * helps would go over the mitigation cap, or all that helps is not enough.
 */
export type UncoveredReason = "noDamage" | "nothingFree" | "cap" | "notEnough";

export interface UncoveredAttack {
  attackId: string;
  reason: UncoveredReason;
  /** The HP the hit leaves the lowest player with, in percent of max HP, margin included; missing for noDamage. */
  lowestPercent?: number;
}

export interface AutoPlanResult {
  /** The uses taken out first (replace auto uses, or plan from empty): usage ids. */
  remove: string[];
  add: AutoPlanUse[];
  /** The attacks in scope it could not get above the floor, in time order. */
  uncovered: UncoveredAttack[];
  /** How many attacks were in scope. */
  attacks: number;
}

/** At most this many uses for one hit: a stop for a hit nothing will get above the floor. */
const MAX_USES_PER_ATTACK = 12;
/**
 * A use can count at a hit only if it starts this many seconds before it, or less: the longest
 * status lasts 45 s, and a healing buff on before a shield was cast makes the shield bigger.
 * Trying uses on a plan of only these is the same calculation, many times faster.
 */
const LOOKBACK_SECONDS = 120;
const EPSILON = 1e-6;

/** The settings of the usage for an ability used on the player, marked as auto-planned. */
export function autoUseSettings(target?: string): ISettingData[] {
  const list: ISettingData[] = [];
  if (target) {
    list.push({ name: SettingsEnum.Target, value: target });
  }
  list.push({ name: AUTO_PLAN_SETTING, value: true });
  return list;
}

/** Whether auto-plan added the use (and the user did not take it over since). */
export function isAutoUse(use: AbilityUsageMap): boolean {
  return !!use.getSettingData(AUTO_PLAN_SETTING)?.value;
}

/** The attacks the run plans, in time order. */
export function attacksInScope(holders: Holders, scope: AutoPlanScope): BossAttackMap[] {
  const all = attacksInOrder(holders);
  switch (scope.kind) {
    case "range":
      return all.filter((a) => {
        const s = (a.startAsNumber - startOffsetConst) / 1000;
        return s >= scope.from && s <= scope.to;
      });
    case "selected": {
      const ids = new Set(scope.attackIds);
      return all.filter((a) => ids.has(a.id));
    }
    default:
      return all;
  }
}

/** How far a hit is below the floor, summed over the players, in shares of max HP; and what it leaves. */
interface Shortfall {
  short: number;
  /** The lowest HP left, in shares of max HP, margin included; Infinity with nobody hit. */
  lowest: number;
  /** The most mitigation a hit player has. */
  maxMitigation: number;
  /** Players below the floor. */
  below: string[];
  /** The attack has damage, and a player with HP it hits. */
  hasDamage: boolean;
}

function floorOf(attack: BossAttackMap, settings: AutoPlanSettings): number {
  return (attack.hit.pattern === "raidwide" ? settings.raidwideFloor : settings.targetedFloor) / 100;
}

function shortfallOf(attack: BossAttackMap, result: MitigationsResult, settings: AutoPlanSettings): Shortfall {
  const floor = floorOf(attack, settings);
  const margin = settings.margin / 100;
  const s: Shortfall = { short: 0, lowest: Infinity, maxMitigation: 0, below: [], hasDamage: false };
  if (!attack.damageValue) {
    return s;
  }
  for (const m of result.mitigations) {
    if (m.hpLeft === undefined || !m.maxHp) {
      continue;
    }
    // fully mitigated (an invulnerability) is still a hit with damage
    s.hasDamage = true;
    const left = (m.hpLeft - (m.damage || 0) * margin) / m.maxHp;
    s.lowest = Math.min(s.lowest, left);
    s.maxMitigation = Math.max(s.maxMitigation, m.mitigation || 0);
    if (left < floor - EPSILON) {
      s.short += floor - left;
      s.below.push(m.id);
    }
  }
  return s;
}

/** What the hits before an attack leave: shields and HP, when they carry over. */
interface Before {
  shields?: ShieldTracker;
  health: HealthTracker;
}

function carriesOver(holders: Holders): boolean {
  return holders.shieldsCarryOver || holders.bossAttacks.getAll().some((a) => !!a.attack.notHealed?.length);
}

function stateBefore(holders: Holders, attack: BossAttackMap): Before {
  const before: Before = {
    shields: holders.shieldsCarryOver ? new ShieldTracker() : undefined,
    health: new HealthTracker(),
  };
  if (!carriesOver(holders)) {
    return before;
  }
  for (const a of attacksInOrder(holders)) {
    if (a.id === attack.id) {
      break;
    }
    calculateMitigationForAttack(holders, calculateDefsForAttack(holders, a.id), before.shields, before.health);
  }
  return before;
}

function evaluate(holders: Holders, attack: BossAttackMap, before: Before): MitigationsResult {
  return calculateMitigationForAttack(
    holders,
    calculateDefsForAttack(holders, attack.id),
    before.shields?.clone(),
    before.health.clone()
  );
}

/**
 * Lower first: the order the preference tries abilities in. "Short cooldowns first" fits the
 * hit: party mitigation for a raidwide, personal (and on-target) for any other hit.
 */
function rank(ability: AbilityMap, settings: AutoPlanSettings, raidwide: boolean): number {
  const partyFirst = settings.preference === "party" || (settings.preference === "shortCooldown" && raidwide);
  return ability.isPartyDef === partyFirst ? 0 : 1;
}

function compareByPreference(a: AbilityMap, b: AbilityMap, settings: AutoPlanSettings, raidwide: boolean): number {
  return (
    rank(a, settings, raidwide) - rank(b, settings, raidwide) ||
    a.ability.cooldown - b.ability.cooldown ||
    a.ability.name.localeCompare(b.ability.name) ||
    a.job.id.localeCompare(b.job.id)
  );
}

interface Tried {
  ability: AbilityMap;
  use: AbilityUsageMap;
  target?: string;
  after: Shortfall;
}

let triedId = 0;

function makeUse(ability: AbilityMap, at: Date, target?: string): AbilityUsageMap {
  return new AbilityUsageMap(ability.presenter, `auto-plan-${++triedId}`, ability, autoUseSettings(target), {
    start: at,
  } as IAbilityUsageMapData);
}

/** The abilities the run may add at the attack. */
function candidatesAt(holders: Holders, attack: BossAttackMap, run: AutoPlanRun): AbilityMap[] {
  const level = holders.level || 100;
  const excluded = new Set(run.excludedPlayers);
  return calculateAvailDefsForAttack(holders, attack.id)
    .defs.flatMap((d) => d.abilities)
    .map((d) => holders.abilities.get(d.id))
    .filter(
      (a) =>
        !!a &&
        !excluded.has(a.job.id) &&
        abilityLevelValid([a.ability.levelAcquired, a.ability.levelRemoved], level) &&
        abilityAllowed(run.settings, abilityKey(a.job.job.name, a.ability.name), !!a.ability.invuln) &&
        (run.settings.gcdShields || !a.ability.gcd) &&
        // a follow-up (Divine Caress) needs its ability first: placing that adds it, as the setting says
        !a.ability.followUp &&
        !(a.ability.bossDebuff && attack.attack.untargetable)
    );
}

/** Whether a use of the ability at the time fits the plan, as Add checks it. */
function fits(holders: Holders, ability: AbilityMap, at: Date): boolean {
  if (ability.ability.requiresBossTarget && at.valueOf() < startOffsetConst) {
    return false;
  }
  const overlap = ability.ability.overlapStrategy?.check({
    ability: ability.ability,
    globalStart: new Date(startOffsetConst),
    holders,
    jobAbilityId: ability.id,
    itemUsageId: null,
    start: at,
    end: new Date(at.valueOf() + ability.ability.cooldown * 1000),
  });
  return !overlap;
}

interface Placed {
  ability: AbilityMap;
  at: Date;
}

/** When Add would place the ability for the attack, if it may; null when it can't be placed. */
function placed(holders: Holders, ability: AbilityMap, attack: BossAttackMap, recheck = false): Placed | null {
  if (recheck && !isAbilityAvailableForAttack(holders, ability, attack)) {
    return null;
  }
  const at = getTimeGoodAbilityToUse(holders, ability, attack);
  return at && fits(holders, ability, at) ? { ability, at } : null;
}

interface AttackOutcome {
  holders: Holders;
  added: Tried[];
  cappedOut: boolean;
  helpedAtAll: boolean;
}

/** Plans one attack on the plan given; returns the plan with the uses added. */
function planAttack(holders: Holders, attack: BossAttackMap, run: AutoPlanRun): AttackOutcome {
  const settings = run.settings;
  const cap = settings.cap === null ? Infinity : settings.cap / 100;
  const raidwide = attack.hit.pattern === "raidwide";
  const before = stateBefore(holders, attack);
  let current = holders;
  // the same plan with only the uses that can count at the hit: where uses are tried out
  const from = attack.startAsNumber - LOOKBACK_SECONDS * 1000;
  let near = planWithOnly(holders, (u) => u.startAsNumber >= from && u.startAsNumber <= attack.startAsNumber);
  let base = shortfallOf(attack, evaluate(near, attack, before), settings);
  const added: Tried[] = [];
  let cappedOut = false;
  let helpedAtAll = false;

  // what is free at the attack, and when Add would place it: a use only takes from its own job
  let free = candidatesAt(current, attack, run)
    .map((ability) => placed(current, ability, attack))
    .filter(Boolean);

  while (base.short > EPSILON && added.length < MAX_USES_PER_ATTACK) {
    const tried: Tried[] = [];
    for (const { ability, at } of free) {
      const targeted = !!ability.ability.settings?.some((s) => s.name === SettingsEnum.Target);
      // a personal one helps only its own player: skip it when that player is above the floor
      if (!targeted && !ability.isPartyDef && !base.below.includes(ability.job.id)) {
        continue;
      }
      const targets: (string | undefined)[] = targeted
        ? base.below.filter((j) => !(ability.ability.cantUseOnSelf && j === ability.job.id))
        : [undefined];
      for (const target of targets) {
        const use = makeUse(ability, at, target);
        const after = shortfallOf(attack, evaluate(planWith(near, use), attack, before), settings);
        if (after.short >= base.short - EPSILON) {
          continue;
        }
        if (after.maxMitigation > cap + EPSILON && after.maxMitigation > base.maxMitigation + EPSILON) {
          cappedOut = true;
          continue;
        }
        tried.push({ ability, use, target, after });
      }
    }
    if (!tried.length) {
      break;
    }
    helpedAtAll = true;
    const meeting = tried.filter((t) => t.after.short <= EPSILON);
    const pick = meeting.length
      ? // enough alone: the preferred one, then the one that leaves the least to spare
        meeting.sort(
          (a, b) => compareByPreference(a.ability, b.ability, settings, raidwide) || a.after.lowest - b.after.lowest
        )[0]
      : // not enough alone: the preferred one, then the one that helps most
        tried.sort(
          (a, b) => compareByPreference(a.ability, b.ability, settings, raidwide) || a.after.short - b.after.short
        )[0];
    added.push(pick);
    current = planWith(current, pick.use);
    near = planWith(near, pick.use);
    base = pick.after;
    // the use may leave its job's abilities (its own charges, a shared cooldown) no longer free
    const job = pick.ability.job.id;
    free = free
      .map((f) => (f.ability.job.id === job ? placed(current, f.ability, attack, true) : f))
      .filter(Boolean);
  }

  // take back what the floor does not need, the longest cooldown first: those are kept for harder hits
  if (base.short <= EPSILON && added.length > 1) {
    const order = [...added].sort((a, b) => compareByPreference(b.ability, a.ability, settings, raidwide));
    for (const t of order) {
      const nearWithout = planWithout(near, t.use.id);
      if (shortfallOf(attack, evaluate(nearWithout, attack, before), settings).short <= EPSILON) {
        current = planWithout(current, t.use.id);
        near = nearWithout;
        added.splice(added.indexOf(t), 1);
      }
    }
  }
  return { holders: current, added, cappedOut, helpedAtAll };
}

/** Whether a use is one the run may take out first, as the settings ask. */
function removable(use: AbilityUsageMap, run: AutoPlanRun, inScope: BossAttackMap[]): boolean {
  if (run.excludedPlayers.includes(use.ability.job.id) || !use.ability.isDef) {
    return false;
  }
  if (run.settings.existing === "replaceAuto" ? !isAutoUse(use) : run.settings.existing !== "empty") {
    return false;
  }
  if (run.scope.kind === "all") {
    return true;
  }
  const from = use.startAsNumber;
  const to = from + calculateDuration(use.ability.ability) * 1000;
  if (inScope.some((a) => a.startAsNumber >= from && a.startAsNumber <= to)) {
    return true;
  }
  if (run.scope.kind === "range") {
    const s = (from - startOffsetConst) / 1000;
    return s >= run.scope.from && s <= run.scope.to;
  }
  return false;
}

/**
 * Plans the run on the plan, leaving the plan as it is: the uses to take out and to add, and
 * the hits it could not get above the floor.
 */
export function autoPlan(holders: Holders, run: AutoPlanRun): AutoPlanResult {
  const inScope = attacksInScope(holders, run.scope);
  const remove = holders.itemUsages
    .filter((u) => removable(u, run, inScope))
    .map((u) => u.id);
  let working = holders;
  for (const id of remove) {
    working = planWithout(working, id);
  }

  let order = inScope;
  if (run.settings.order === "hardest") {
    const short = new Map(
      inScope.map((a) => [a.id, shortfallOf(a, evaluate(working, a, stateBefore(working, a)), run.settings).short])
    );
    order = [...inScope].sort((a, b) => short.get(b.id) - short.get(a.id) || a.startAsNumber - b.startAsNumber);
  }

  const add: AutoPlanUse[] = [];
  const outcomes = new Map<string, AttackOutcome>();
  for (const attack of order) {
    const outcome = planAttack(working, attack, run);
    outcomes.set(attack.id, outcome);
    working = outcome.holders;
    for (const t of outcome.added) {
      add.push({ abilityId: t.ability.id, at: t.use.start, target: t.target, attackId: attack.id });
    }
  }

  // with every use in, which hits are still below the floor, and why
  const uncovered: UncoveredAttack[] = [];
  for (const attack of inScope) {
    const s = shortfallOf(attack, evaluate(working, attack, stateBefore(working, attack)), run.settings);
    if (!s.hasDamage) {
      uncovered.push({ attackId: attack.id, reason: "noDamage" });
      continue;
    }
    if (s.short <= EPSILON) {
      continue;
    }
    const o = outcomes.get(attack.id);
    const reason: UncoveredReason = o?.helpedAtAll ? (o.cappedOut ? "cap" : "notEnough") : o?.cappedOut ? "cap" : "nothingFree";
    uncovered.push({ attackId: attack.id, reason, lowestPercent: Math.floor(s.lowest * 100) });
  }
  add.sort((a, b) => a.at.valueOf() - b.at.valueOf() || a.abilityId.localeCompare(b.abilityId));
  return { remove, add, uncovered, attacks: inScope.length };
}
