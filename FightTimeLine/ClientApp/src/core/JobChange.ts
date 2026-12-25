import { followUpProblems, isLevelInRange, usagesInsideRecast, usagesWithoutCharge } from "./Defensives/functions";
import { calculateDuration } from "./Durations/functions";
import type { Holders } from "./Holders";
import { AbilitiesMapHolder } from "./Holders/AbilitiesMapHolder";
import { AbilityUsageHolder } from "./Holders/AbilityUsageHolder";
import type { AbilityMap, AbilityUsageMap } from "./Maps";
import { AbilityType, EffectInfo, IAbility, IJob, ISettingData, Role, SettingsEnum } from "./Models";
import { startOffsetConst } from "./Utils";

/*
 * Change job: a player's job becomes another one, and each use is carried to the ability of the
 * new job that stands for the old one, its counterpart, at the same time. What is a counterpart is
 * a suggestion the user can change; what fits the new recasts is judged here, once, for the
 * dialog's counts and for the change itself.
 */

// ---- the jobs a job can be changed to

const DPS: readonly Role[] = [Role.Melee, Role.Range, Role.Caster];

/** A tank changes to a tank, a healer to a healer, and any DPS to any DPS; not to the job it is. */
export function canChangeTo(from: Pick<IJob, "name" | "role">, to: Pick<IJob, "name" | "role">): boolean {
  return from.name !== to.name && (from.role === to.role || (DPS.includes(from.role) && DPS.includes(to.role)));
}

/** The abilities the job has at the fight level. */
export function abilitiesAt(job: IJob, level: number): IAbility[] {
  return Object.values(job.abilities).filter((a) => isLevelInRange([a.levelAcquired, a.levelRemoved], level));
}

// ---- counterparts

/** What made an ability the counterpart: the same name, a named group, or the numbers of the two. */
export type CounterpartRule = "same" | "group" | "data" | "none";

export interface Counterpart {
  /** The new job's ability; null for none. */
  ability: IAbility | null;
  rule: CounterpartRule;
  /** For "data": how alike the two are, 0 to 1. */
  score?: number;
}

/** Less alike than this, two abilities do not stand for each other. */
const MIN_SCORE = 0.6;

const DEFENSIVE =
  AbilityType.SelfDefense | AbilityType.PartyDefense | AbilityType.SelfShield | AbilityType.PartyShield | AbilityType.TargetDefense;
const HEAL = AbilityType.Healing | AbilityType.PartyHealing;
const HEALING_BUFF = AbilityType.HealingBuff | AbilityType.PartyHealingBuff;
const PARTY =
  AbilityType.PartyDefense |
  AbilityType.PartyShield |
  AbilityType.PartyHealing |
  AbilityType.PartyHealingBuff |
  AbilityType.PartyDamageBuff;

const isDefensive = (a: IAbility) => (a.abilityType & DEFENSIVE) !== 0;
const isHeal = (a: IAbility) => (a.abilityType & HEAL) !== 0;
/** It makes heals stronger and heals nothing itself: Recitation is not pressed where Tetragrammaton was. */
const isHealingBuff = (a: IAbility) => (a.abilityType & HEALING_BUFF) !== 0 && !isHeal(a);

const effectsOf = (a: IAbility): EffectInfo[] =>
  (a.statuses || []).flatMap((s) => (s.effects || []).map((e) => e.describe?.()).filter((e) => !!e));

const groupsOf = (a: IAbility): readonly string[] =>
  !a.counterpart ? [] : typeof a.counterpart === "string" ? [a.counterpart] : a.counterpart;

const forParty = (a: IAbility) => (a.abilityType & PARTY) !== 0 || effectsOf(a).some((e) => e.target === "party");

type Family = "mitigation" | "shield" | "hpIncrease" | EffectInfo["kind"] | undefined;
const PROTECTIVE: readonly Family[] = ["mitigation", "shield", "hpIncrease"];

/** What it does above all: it protects in one of three ways, or else what its first effect is. */
function familyOf(a: IAbility): Family {
  const kinds = effectsOf(a).map((e): Family => (e.kind === "shieldFromHeal" ? "shield" : e.kind));
  return PROTECTIVE.find((p) => kinds.includes(p)) ?? kinds[0];
}

const mitigationOf = (a: IAbility) => Math.max(0, ...effectsOf(a).filter((e) => e.kind === "mitigation").map((e) => e.value));

/** The smaller of the two over the larger; 1 when both are 0. */
const ratio = (x: number, y: number) => (Math.max(x, y) === 0 ? 1 : Math.min(x, y) / Math.max(x, y));

/** Whether the two can stand for each other at all: the same kind, for as many players. */
function comparable(a: IAbility, b: IAbility): boolean {
  return (
    !!a.invuln === !!b.invuln &&
    // Cover makes another player invulnerable, Holmgang its user: nobody presses one for the other
    (!a.invuln || (a.abilityType & AbilityType.TargetDefense) === (b.abilityType & AbilityType.TargetDefense)) &&
    !!a.gcd === !!b.gcd &&
    !!a.followUp === !!b.followUp &&
    ((isDefensive(a) && isDefensive(b)) || (isHeal(a) && isHeal(b)) || (isHealingBuff(a) && isHealingBuff(b))) &&
    forParty(a) === forParty(b)
  );
}

/** How alike two comparable abilities are, 0 to 1: their recast above all, then what they do, how much and how long. */
function similarity(a: IAbility, b: IAbility): number {
  const [fa, fb] = [familyOf(a), familyOf(b)];
  const effect = fa === fb ? 1 : PROTECTIVE.includes(fa) && PROTECTIVE.includes(fb) ? 0.5 : 0.3;
  const value =
    fa === "mitigation" && fb === "mitigation" ? Math.max(0, 1 - Math.abs(mitigationOf(a) - mitigationOf(b)) / 30) : 0.7;
  const score =
    0.15 +
    0.45 * ratio(a.cooldown, b.cooldown) +
    0.2 * effect +
    0.1 * value +
    0.1 * ratio(calculateDuration(a), calculateDuration(b));
  // sums of decimals: equal scores are to be equal
  return Math.round(score * 1e6) / 1e6;
}

/**
 * The counterpart of every ability the old job has at the level, by the old ability's name: the
 * one with the same name, else the one of its named group, else, for a defensive, a heal or a
 * healing buff, the most alike of its kind among the abilities that stand for nothing yet. Damage
 * is matched by name only: the user can still choose a counterpart for it.
 */
export function counterpartsOf(from: IJob, to: IJob, level: number): Map<string, Counterpart> {
  const old = abilitiesAt(from, level);
  const offered = abilitiesAt(to, level);
  const result = new Map<string, Counterpart>();

  for (const a of old) {
    const same = offered.find((b) => b.name === a.name);
    if (same) {
      result.set(a.name, { ability: same, rule: "same" });
      continue;
    }
    const grouped = groupsOf(a)
      .map((group) => offered.find((b) => groupsOf(b).includes(group)))
      .find((b) => !!b);
    if (grouped) {
      result.set(a.name, { ability: grouped, rule: "group" });
    }
  }

  const taken = new Set([...result.values()].map((c) => c.ability.name));
  const pairUp = (left: IAbility[], allowed: (a: IAbility, b: IAbility) => boolean) => {
    const pairs = left.flatMap((a) =>
      offered
        .filter((b) => !taken.has(b.name) && comparable(a, b) && allowed(a, b))
        .map((b) => ({ a, b, score: similarity(a, b) }))
        .filter((p) => p.score >= MIN_SCORE)
    );
    pairs.sort((x, y) => y.score - x.score || compareNames(x.a, y.a) || compareNames(x.b, y.b));
    for (const { a, b, score } of pairs) {
      if (!result.has(a.name) && !taken.has(b.name)) {
        result.set(a.name, { ability: b, rule: "data", score });
        taken.add(b.name);
      }
    }
  };
  const left = old.filter((a) => !result.has(a.name) && (isDefensive(a) || isHeal(a) || isHealingBuff(a)));
  pairUp(left.filter((a) => !a.followUp), () => true);
  // a follow-up goes with its parent, which has its counterpart by now
  pairUp(left.filter((a) => !!a.followUp), (a, b) => result.get(a.followUp.of)?.ability?.name === b.followUp.of);

  for (const a of old) {
    if (!result.has(a.name)) {
      result.set(a.name, { ability: null, rule: "none" });
    }
  }
  return result;
}

const compareNames = (a: IAbility, b: IAbility) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

// ---- the uses that are carried

/** The new job's ability for each ability of the old job, by name; null, or no entry, for none. */
export type CounterpartChoices = Readonly<Record<string, string | null>>;

/** A use as the new job has it. */
export interface CarriedUse {
  use: AbilityUsageMap;
  /** The new job's ability. */
  ability: string;
  settings: ISettingData[] | null;
}

export interface CarriedUses {
  /** In time order. */
  carried: CarriedUse[];
  leftOut: { use: AbilityUsageMap; reason: "noCounterpart" | "doesNotFit" }[];
}

/** Rows that are not drawn: the plan a change is tried on is only calculated with. */
const NOT_DRAWN = { add: () => undefined, remove: () => undefined, update: () => undefined } as never;

/**
 * The new job alone, to try its uses on: only a job's own uses decide what its recasts allow. It has
 * of a row and a use only what that asks for, so nothing is drawn or counted for it.
 */
class TrialJob {
  private readonly holders: Holders;
  private count = 0;

  /** @param phases the plan's phases, whose checkpoints give recasts back */
  constructor(job: IJob, phases?: Holders["bossDownTime"]) {
    const abilities = new AbilitiesMapHolder(NOT_DRAWN);
    Object.values(job.abilities).forEach((ability) =>
      abilities.add({ id: ability.name, job: { id: "job" }, ability, isStance: false } as unknown as AbilityMap)
    );
    this.holders = { abilities, itemUsages: new AbilityUsageHolder(NOT_DRAWN), bossDownTime: phases } as Holders;
  }

  /**
   * Places a use of the ability at the time, after those placed already; false, and not placed,
   * where the plan would refuse it (its overlap strategy, as AddAbilityCommand asks it) or warn about
   * it: no charge left, inside the recast of an ability it shares it with, a follow-up without its parent.
   */
  place(name: string, start: Date): boolean {
    const { holders } = this;
    const row = holders.abilities.get(name);
    if (!row || (row.ability.requiresBossTarget && start.valueOf() < startOffsetConst)) {
      return false;
    }
    const { ability } = row;
    const id = `trial-${++this.count}`;
    // as long as the use would be drawn
    const end = new Date(start.valueOf() + Math.max(ability.cooldown, calculateDuration(ability)) * 1000);
    if (ability.overlapStrategy?.check({ ability, holders, itemUsageId: id, jobAbilityId: row.id, start, end, selectionRegistry: null })) {
      return false;
    }
    holders.itemUsages.add({ id, ability: row, start, end, startAsNumber: start.valueOf() } as unknown as AbilityUsageMap);
    // nothing was wrong before this use: whatever is wrong now is because of it
    const fits =
      !usagesWithoutCharge(holders).length && !usagesInsideRecast(holders).length && !followUpProblems(holders).length;
    if (!fits) {
      holders.itemUsages.remove([id]);
    }
    return fits;
  }
}

/**
 * The uses of a player as the new job has them: in time order, each on the counterpart of its
 * ability where it fits after those carried before it. The dialog counts with this and the change
 * places with it, so the two never differ.
 * @param phases the plan's phases, whose checkpoints give recasts back
 */
export function carryUses(
  uses: readonly AbilityUsageMap[],
  to: IJob,
  choices: CounterpartChoices,
  phases?: Holders["bossDownTime"]
): CarriedUses {
  const trial = new TrialJob(to, phases);
  const result: CarriedUses = { carried: [], leftOut: [] };
  const wanted = uses.map((use) => ({ use, ability: to.abilities[choices[use.ability.ability.name] ?? ""] }));
  // of two at the same time the parent goes first: its follow-up can be used from then on
  wanted.sort((x, y) => x.use.startAsNumber - y.use.startAsNumber || Number(!!x.ability?.followUp) - Number(!!y.ability?.followUp));
  for (const { use, ability } of wanted) {
    if (!ability) {
      result.leftOut.push({ use, reason: "noCounterpart" });
    } else if (!trial.place(ability.name, use.start)) {
      result.leftOut.push({ use, reason: "doesNotFit" });
    } else {
      result.carried.push({ use, ability: ability.name, settings: carriedSettings(use.settings, ability) });
    }
  }
  return result;
}

/**
 * The settings of a use that go with it: its note, and each other one the counterpart has too. A
 * target too: the calculation puts an ability on the target its use names, so on one that only
 * protects its user (Bloodwhetting) it would protect somebody else, with no setting to see it by.
 */
function carriedSettings(settings: readonly ISettingData[] | null | undefined, ability: IAbility): ISettingData[] | null {
  const kept = (settings || []).filter(
    (s) => s.name === SettingsEnum.Note || !!ability.settings?.some((own) => own.name === s.name)
  );
  return kept.length ? kept.map((s) => ({ ...s })) : null;
}
