import { Holders } from "../Holders";
import _ from "lodash";
import {
  AbilityMap,
  AbilityUsageMap,
  BossAttackMap,
  IAbilityAvailabilityMapData,
  JobMap,
} from "../Maps";
import {
  AbilityType,
  DamageType,
  IAbilityCharges,
  SettingsEnum,
  MitigationCalculateContext,
} from "../Models";
import { playersHit } from "../HitPattern";
import { Utils, addSeconds, startOffsetConst } from "../Utils";
import { Warnings } from "../../core/Warnings";
import {
  checkpointsOf,
  lastCheckpoint,
  nextCheckpoint,
  partsBetween,
  partStart,
  planClock,
  resetsOf,
  samePart,
} from "../Checkpoints";
import {
  DefsCalcResult,
  DefsCalcResultAbility,
  MitigationsResult,
  Warning,
  MitigationForAttack,
  Range,
  intersect,
} from "./types";
import { MitigationVisitor, ShieldPart } from "./visitors";
import { calculateDuration, getDurations } from "../Durations/functions";
import { AllowOverlapStrategy, ChargesBasedOverlapStrategy, SharedOverlapStrategy } from "../Overlap";

export type AvailabilityForAbilityResult = ReturnType<
  ReturnType<typeof getAvailabilitiesForAbility>
>;

export const getAvailabilitiesForAbility =
  (holders: Holders, usageExceptId: string | undefined = undefined) =>
  (it: AbilityMap) => {
    if (it.isStance) {
      return;
    }
    if (!it.ability.charges) {
      const deps = it.ability.overlapStrategy.getDependencies();
      return processStandardAbility(holders)(it, deps, usageExceptId);
    } else {
      return processChargesAbility(holders)(it, usageExceptId);
    }
  };

/**
 * Ranges in which the ability can be used; undefined when it can be used at any time.
 * getAvailabilitiesForAbility reports those ranges for a plain cooldown, but for an
 * ability with charges it reports the opposite: the ranges in which no charge is left.
 * For an ability with charges a time is in a range only when one more use there
 * leaves every use already placed with its charge.
 */
export const getAvailableRangesForAbility =
  (holders: Holders, usageExceptId: string | undefined = undefined) =>
  (it: AbilityMap): AvailabilityForAbilityResult => {
    const ranges = getAvailabilitiesForAbility(holders, usageExceptId)(it);
    if (!ranges || !it.ability.charges) {
      return ranges;
    }

    const checkpoints = resetsOf(checkpointsOf(holders), it.ability);
    // the uses of every ability that draws on the same charges
    const times = poolUsagesOf(holders, it, usageExceptId).map((u) => u.startAsNumber);
    if (times.length === 0) {
      return undefined;
    }

    // same window the plain cooldown ranges cover: prepull to the 30 minute mark
    const from = it.ability.requiresBossTarget
      ? startOffsetConst
      : startOffsetConst - 30 * 1000;
    const to = startOffsetConst + 30 * 60 * 1000;
    // each part of the fight has its charges for itself, and after a checkpoint all of them
    const available = joinRanges(
      partsBetween(checkpoints, from, to).map((part) => {
        const start = partStart(checkpoints, part.from);
        return getInsertableRanges(
          start === startOffsetConst ? it.ability.charges : { ...it.ability.charges, initialCount: undefined },
          times.filter((t) => partStart(checkpoints, t) === start),
          part.from,
          part.to
        );
      })
    );
    if (
      available.length === 1 &&
      available[0].start.valueOf() === from &&
      available[0].end.valueOf() === to
    ) {
      return undefined;
    }

    return available.map((r) => ({
      it,
      data: {
        start: r.start,
        end: r.end,
        available: true,
      } as IAbilityAvailabilityMapData,
    }));
  };

/**
 * The ranges of the parts of the fight one after another. One that is free up to a checkpoint and
 * from it on is one range.
 */
function joinRanges(parts: Range[][]): Range[] {
  return parts.reduce((joined, ranges) => {
    const last = joined[joined.length - 1];
    const [first, ...rest] = ranges;
    if (last && first && first.start.valueOf() - last.end.valueOf() <= 1) {
      return [...joined.slice(0, -1), { start: last.start, end: first.end }, ...rest];
    }
    return [...joined, ...ranges];
  }, [] as Range[]);
}

/**
 * Ranges within [from, to] in which one more use keeps every use with a charge,
 * as processChargesAbility counts them. Charges come back one at a time: a charge
 * starts to come back when the one spent before it is back, or when it is spent
 * if none is on the way. So a use has a charge when the charge spent `count` uses
 * before it is back, and one more use only puts off the charges spent after it.
 */
function getInsertableRanges(
  charges: { count: number; initialCount?: number; cooldown: number },
  times: number[],
  from: number,
  to: number
): Range[] {
  const count = charges.count;
  const cooldown = charges.cooldown * 1000;
  // the charges missing at the start come back one after another from the first use
  const missing = count - (charges.initialCount || count);

  // the uses that get a charge, and when the charge each of them spends is back;
  // the missing charges are spent along with the first use
  const uses: number[] = [];
  const back: number[] = [];
  const spend = (at: number) => {
    const prev = back.length ? back[back.length - 1] : -Infinity;
    uses.push(at);
    back.push(Math.max(at, prev) + cooldown);
  };
  times.forEach((at, i) => {
    if (i === 0) {
      for (let m = 0; m < missing; m++) spend(at);
    }
    // "<=": a charge that comes back at this very moment can be used
    if (uses.length < count || back[uses.length - count] <= at) {
      spend(at);
    }
  });

  // one more use at t after the first p uses (and before the others); it comes
  // with `added` spends: the use itself and, if it is the first one, the missing charges
  const insertAt = (
    after: number[],
    backs: number[],
    p: number,
    added: number
  ): Range | undefined => {
    let lo = Math.max(from, p > 0 ? after[p - 1] : -Infinity);
    let hi = Math.min(to, p < after.length ? after[p] : Infinity);

    // its own charge: the one spent `count` spends before it has to be back
    const own = p + added - 1 - count;
    if (own >= p) return undefined;
    if (own >= 0) lo = Math.max(lo, backs[own]);

    // the charges of the added spends are back at max(t, prevBack) + cooldown,
    // + 2 * cooldown, ...; the ones after them are put off up to that
    const prevBack = p > 0 ? backs[p - 1] : -Infinity;
    const chain: number[] = []; // when they are back counting the uses after t alone
    for (let j = p; j < after.length; j++) {
      chain[j] = Math.max(j > p ? chain[j - 1] : -Infinity, after[j]) + cooldown;
      // the spend, counting the added ones, whose charge this use takes
      const k = j + added - count;
      if (k < 0) continue;
      if (k < p) {
        if (backs[k] > after[j]) return undefined;
        continue;
      }
      const putOff = (k - p + 1) * cooldown;
      if (prevBack + putOff > after[j]) return undefined;
      if (k >= p + added && chain[k - added] > after[j]) return undefined;
      hi = Math.min(hi, after[j] - putOff);
    }

    return lo <= hi ? { start: new Date(lo), end: new Date(hi) } : undefined;
  };

  const ranges: Range[] = [];
  const add = (r: Range | undefined) => {
    if (!r) return;
    const last = ranges[ranges.length - 1];
    if (last && r.start <= last.end) {
      last.end = new Date(Math.max(last.end.valueOf(), r.end.valueOf()));
    } else {
      ranges.push(r);
    }
  };
  // before the first use the missing charges go with the added use
  add(insertAt(uses.slice(missing), [], 0, missing + 1));
  for (let p = missing + 1; p <= uses.length; p++) {
    add(insertAt(uses, back, p, 1));
  }
  return ranges;
}

/**
 * Walks the uses of an ability with charges in time order. A use that finds no charge
 * left is put aside and takes none; the others take one each, and charges come back one
 * at a time, `cooldown` seconds apart; at a checkpoint they are all back.
 * @returns the ranges in which no charge is left, and the uses that found none
 */
export function walkCharges<T extends { start: Date }>(
  uses: readonly T[],
  charges: IAbilityCharges,
  checkpoints: readonly number[] = []
): { empty: Range[]; withoutCharge: T[] } {
  const maxCharges = charges.count;
  let chargesCount = charges.initialCount || maxCharges;
  const cooldown = charges.cooldown;

  let nextIncreaseDate: Date = null;

  const empty: Range[] = [];
  const withoutCharge: T[] = [];
  let part = startOffsetConst;

  uses.forEach((u) => {
    const start = partStart(checkpoints, u.start);
    if (start !== part) {
      part = start;
      chargesCount = maxCharges;
      nextIncreaseDate = null;
    }

    if (chargesCount === 0 && u.start < nextIncreaseDate) {
      withoutCharge.push(u);
      return;
    }

    // "<=": a charge that comes back at this very moment can be used by this usage
    while (nextIncreaseDate && nextIncreaseDate <= u.start) {
      chargesCount++;
      if (chargesCount < maxCharges) {
        nextIncreaseDate = addSeconds(nextIncreaseDate, cooldown);
      } else {
        nextIncreaseDate = null;
      }
    }

    chargesCount--;
    if (!nextIncreaseDate) {
      nextIncreaseDate = addSeconds(u.start, cooldown);
    }

    if (chargesCount === 0) {
      const reset = nextCheckpoint(checkpoints, u.start);
      empty.push({
        start: u.start,
        end: reset !== undefined && nextIncreaseDate.valueOf() > reset ? new Date(reset) : nextIncreaseDate,
      });
    }
  });

  return { empty, withoutCharge };
}

/** The uses of the ability in time order. */
const usagesOf = (holders: Holders, it: AbilityMap, usageExceptId?: string) =>
  holders.itemUsages
    .getByAbility(it.id)
    .filter((f) => f.id !== usageExceptId)
    .sort((a, b) => a.startAsNumber - b.startAsNumber);

/**
 * The abilities of the job that draw on the same charges as this one, itself first: those its
 * charges are shared with (`IAbilityCharges.sharesWith`), as Afflatus Solace and Afflatus
 * Rapture share the Lilies. Just the ability when it shares them with none.
 */
export function chargePool(holders: Holders, it: AbilityMap): AbilityMap[] {
  const others = (it.ability.charges?.sharesWith || [])
    .map((name) => holders.abilities.getByParentAndAbility(it.job.id, name))
    .filter((other) => !!other && other !== it && !!other.ability.charges);
  return [it, ...others];
}

/** The uses of the ability and of those it shares its charges with, in time order. */
const poolUsagesOf = (holders: Holders, it: AbilityMap, usageExceptId?: string) =>
  chargePool(holders, it)
    .flatMap((member) => holders.itemUsages.getByAbility(member.id))
    .filter((f) => f.id !== usageExceptId)
    .sort((a, b) => a.startAsNumber - b.startAsNumber);

/**
 * Every use of an ability with charges that finds no charge left. A use of either of two
 * abilities that share their charges takes one from both.
 */
export function usagesWithoutCharge(holders: Holders): AbilityUsageMap[] {
  const checkpoints = checkpointsOf(holders);
  return holders.abilities
    .getAll()
    .filter((it) => !it.isStance && it.ability.charges)
    .flatMap((it) =>
      walkCharges(poolUsagesOf(holders, it), it.ability.charges, resetsOf(checkpoints, it.ability))
        // each ability lists its own: the pool is walked once for each of its abilities
        .withoutCharge.filter((u) => u.ability === it)
    );
}

/** A use that starts before the recast of an earlier use is over, and that use. */
export interface UseInsideRecast {
  usage: AbilityUsageMap;
  /** The earlier use whose recast is not over: of the same ability, or of one it shares its recast with. */
  previous: AbilityUsageMap;
}

/**
 * Every use that starts before the recast of an earlier use of the same ability, or of one it
 * shares its recast with (Upheaval and Orogeny), is over. Placing by hand refuses such a use, but
 * a plan saved before a recast was made longer opens with it. An ability with charges is left to
 * usagesWithoutCharge; one that may be used again at any time (AllowOverlapStrategy,
 * ChargesBasedOverlapStrategy) has nothing to list. A checkpoint between the two gives the recast back.
 */
export function usagesInsideRecast(holders: Holders): UseInsideRecast[] {
  const result: UseInsideRecast[] = [];
  const checkpoints = checkpointsOf(holders);
  for (const it of holders.abilities.getAll()) {
    const strategy = it.ability?.overlapStrategy;
    if (
      it.isStance ||
      it.ability.charges ||
      strategy instanceof AllowOverlapStrategy ||
      strategy instanceof ChargesBasedOverlapStrategy
    ) {
      continue;
    }
    const partners =
      strategy instanceof SharedOverlapStrategy
        ? strategy
            .getDependencies()
            .map((name) => holders.abilities.getByParentAndAbility(it.job.id, name))
            .filter((p) => !!p && p !== it)
        : [];
    const earlier = [it, ...partners].flatMap((m) => usagesOf(holders, m));
    const resets = resetsOf(checkpoints, it.ability);
    for (const usage of usagesOf(holders, it)) {
      const at = usage.startAsNumber;
      // the latest earlier use whose recast is still on at this use; a use at the same time counts
      // once, the later one by id
      const previous = earlier
        .filter(
          (p) =>
            p !== usage &&
            (p.startAsNumber < at || (p.startAsNumber === at && p.id < usage.id)) &&
            p.startAsNumber + p.ability.ability.cooldown * 1000 > at &&
            samePart(resets, p.startAsNumber, at)
        )
        .sort((a, b) => b.startAsNumber - a.startAsNumber)[0];
      if (previous) {
        result.push({ usage, previous });
      }
    }
  }
  return result;
}

/** A use of a follow-up ability that its parent does not allow, such as Divine Caress after Temperance. */
export interface FollowUpProblem {
  usage: AbilityUsageMap;
  /** The parent ability's name, as the follow-up's data gives it. */
  parent: string;
  window: number;
  /** "outside": no use of the parent in the window before; "again": the window was spent already. */
  kind: "outside" | "again";
}

/**
 * Every use of a follow-up ability (Divine Caress, Sun Sign, Consolation) with no use of its
 * parent in the window before it, and, for a follow-up usable once a window, every use after
 * the first in the same window. A window does not reach across a checkpoint: after one, the
 * follow-up needs its parent after it too.
 */
export function followUpProblems(holders: Holders): FollowUpProblem[] {
  const problems: FollowUpProblem[] = [];
  const checkpoints = checkpointsOf(holders);
  for (const it of holders.abilities.getAll()) {
    const followUp = it.ability?.followUp;
    if (!followUp || it.isStance) continue;
    const parent = holders.abilities.getByParentAndAbility(it.job.id, followUp.of);
    const parentStarts = parent ? usagesOf(holders, parent).map((u) => u.startAsNumber) : [];
    const window = followUp.window * 1000;
    const spent = new Set<number>();
    for (const usage of usagesOf(holders, it)) {
      const t = usage.startAsNumber;
      // the latest use of the parent whose window holds this use
      const opened = parentStarts
        .filter((p) => p <= t && t < p + window && samePart(checkpoints, p, t))
        .pop();
      if (opened === undefined) {
        problems.push({ usage, parent: followUp.of, window: followUp.window, kind: "outside" });
      } else if (followUp.once && spent.has(opened)) {
        problems.push({ usage, parent: followUp.of, window: followUp.window, kind: "again" });
      } else {
        spent.add(opened);
      }
    }
  }
  return problems;
}

export const processChargesAbility = (holders: Holders) => (it: AbilityMap, usageExceptId?: string) => {
  const ranges = walkCharges(
    poolUsagesOf(holders, it, usageExceptId),
    it.ability.charges,
    resetsOf(checkpointsOf(holders), it.ability)
  ).empty;

  const result = ranges.map((value) => {
    // const id = this.idgen.getNextId(M.EntryType.AbilityAvailability);
    const data = {
      start: value.start,
      end: value.end,
      available: false,
    } as IAbilityAvailabilityMapData;
    return {
      it,
      data,
    };
  });
  return result;
};

const getDependencies = (holders: Holders) => (deps: string[], job: JobMap) => {
  let depUsages: AbilityUsageMap[] = [];
  if (deps) {
    depUsages = _.flatten(
      deps.map((ab) => {
        const ability = holders.abilities.getByParentAndAbility(job.id, ab);
        if (!ability) {
          return [];
        }
        const abilityId = ability.id;
        return holders.itemUsages.getByAbility(abilityId);
      })
    );
  }
  return depUsages;
};

export const processStandardAbility =
  (holders: Holders) =>
  (it: AbilityMap, deps: string[], usageExceptId?: string) => {
    const end =
      startOffsetConst +
      30 * 60 * 1000 +
      it.ability.cooldown * 1000 +
      calculateDuration(it.ability) * 1000;
    const usages = [
      ...getDependencies(holders)(deps, it.job),
      ...holders.itemUsages
        .getByAbility(it.id)
        .filter((f) => f.id !== usageExceptId),
      {
        startAsNumber: end,
      } as AbilityUsageMap,
    ].sort((a, b) => a.startAsNumber - b.startAsNumber);

    if (usages.length - 1 === 0) {
      return;
    }

    const minus30 = new Date(startOffsetConst - 30 * 1000);

    const resets = resetsOf(checkpointsOf(holders), it.ability);
    // the free ranges of each part of the fight: a checkpoint gives the recast back
    const parts: Range[][] = [[]];
    let prev: AbilityUsageMap = null;
    for (const c of usages) {
      let start: Date =
        prev && prev.end
          ? prev.end
          : it.ability.requiresBossTarget
          ? new Date(startOffsetConst)
          : minus30;
      let reset = nextCheckpoint(resets, prev ? prev.startAsNumber : start);
      while (reset !== undefined && reset <= c.startAsNumber) {
        if (start.valueOf() < reset) {
          // up to the checkpoint: no later use of this part keeps it from being used
          parts[parts.length - 1].push({ start, end: new Date(reset - 1) });
        }
        parts.push([]);
        start = new Date(reset);
        reset = nextCheckpoint(resets, reset);
      }
      const diff = (c.startAsNumber - start.valueOf()) / 1000;
      if (diff > it.ability.cooldown) {
        parts[parts.length - 1].push({ start, end: new Date(c.startAsNumber - it.ability.cooldown * 1000) });
      }
      prev = c;
    }
    return joinRanges(parts).map((r) => ({
      it,
      data: { start: r.start, end: r.end, available: true } as IAbilityAvailabilityMapData,
    }));
  };

export function calculateDefsForAttack(
  holders: Holders,
  attackId: string
): DefsCalcResult {
  const bossAttack = holders.bossAttacks.get(attackId);

  if (!bossAttack) {
    return {
      attackId,
      defs: [],
    };
  }

  return { attackId, defs: defsAt(holders, bossAttack.start) };
}

/**
 * The defensives with an effect on at `at`, by player, the tanks first: in this order the
 * first of two same effects is the one that counts. A checkpoint after a use ends its effects.
 */
export function defsAt(holders: Holders, at: Date): DefsCalcResult["defs"] {
  const defAbilities = holders.itemUsages.filter((it) => it.ability.isDef);
  const checkpoints = checkpointsOf(holders);

  const intersected = defAbilities.filter((it) => {
    return samePart(resetsOf(checkpoints, it.ability.ability), it.start, at) && it.ability.ability.statuses?.some((st) => {
      const end = new Date(it.startAsNumber + it.durationOf(st) * 1000);
      return it.start <= at && end >= at;
    });
  });

  const values = intersected.map((it) => {
    const jobMap = it.ability.job;
    return {
      jobId: jobMap.id,
      start: it.start,
      jobName: jobMap.job.name,
      ability: it.ability.ability,
      id: it.id,
      valid: true,
    } as DefsCalcResultAbility;
  });

  const grouped = Utils.groupBy(values, (x) => x.jobId);

  return Object.keys(grouped)
    .map((value) => ({
      jobId: value,
      job: holders.jobs.get(value).job,
      abilities: grouped[value],
    }))
    .sort((a, b) => a.job.role - b.job.role);
}

/** Why a defensive on at a hit does not count for it. */
export type SkippedDef = "untargetable" | "self" | "duplicate";

/**
 * Puts the effects of these defensives that are on at `at` into the visitor, for a hit of
 * this damage type. A debuff on the boss does not land while the boss is `untargetable`, an
 * ability that cannot be used on oneself does not count when it was, and the same effect
 * twice counts once; `skipped` hears of each.
 */
export function visitDefensives(
  holders: Holders,
  abs: readonly DefsCalcResultAbility[],
  hit: { at: Date; damageType: DamageType; untargetable?: boolean },
  visitor: MitigationVisitor,
  skipped: (reason: SkippedDef, a: DefsCalcResultAbility) => void = () => {}
): void {
  const used = new Set();
  const checkpoints = checkpointsOf(holders);
  abs.forEach((a) => {
    // a checkpoint since ended it
    if (!samePart(resetsOf(checkpoints, a.ability), a.start, hit.at)) {
      return;
    }
    const use = holders.itemUsages.get(a.id);
    const targetSetting = use.getSettingData(SettingsEnum.Target)?.value;

    const target = targetSetting || a.jobId;
    const targetContext = {
      targetJobId: target,
      sourceAbilityId: a.id,
      sourceJobId: a.jobId,
      attackDamageType: hit.damageType,
      attackAt: hit.at,
      level: holders.level || 100,
      holders: holders,
    } as MitigationCalculateContext;

    // a debuff on the boss cannot land while the boss cannot be targeted
    if (a.ability.bossDebuff && hit.untargetable) {
      skipped("untargetable", a);
      return;
    }

    if (a.ability.cantUseOnSelf && target === a.jobId) {
      skipped("self", a);
      return;
    }

    // The same ability does not stack on one player. A party-wide one reaches everybody
    // whoever uses it; any other is told apart by the player it lands on, so that
    // two tanks using their own Rampart are not taken for a duplicate.
    const isPartyWide =
      (a.ability.abilityType &
        (AbilityType.PartyDefense | AbilityType.PartyShield)) !==
      0;
    // A stand-in of a role slot goes by the ability it is counted as: a Tank's and a Ranged's
    // "Party mitigation" are two abilities of the same name.
    const name = a.ability.standIn?.countedAs?.ability ?? a.ability.name;
    const usedKey = name + (isPartyWide ? "" : target);

    a.ability.statuses?.forEach((status) => {
      const end = new Date(a.start.valueOf() + use.durationOf(status) * 1000);
      const covered = a.start <= hit.at && end >= hit.at;
      if (!covered) {
        return;
      }

      if (used.has(usedKey) || used.has(status.shareGroup)) {
        skipped("duplicate", a);
        return;
      }

      status.effects?.forEach((effect) => {
        effect.visit(visitor, { ...targetContext, status, effect });
      });

      if (status?.shareGroup) {
        used.add(status?.shareGroup);
      }
    });
    used.add(usedKey);
  });
}

/** The earliest a use can be for its effect to be on at the attack: a checkpoint in between would end it. */
function earliestUseFor(holders: Holders, ability: AbilityMap, attack: BossAttackMap, duration: number): number {
  const at = attack.startAsNumber;
  return Math.max(
    at - duration * 1000,
    lastCheckpoint(resetsOf(checkpointsOf(holders), ability.ability), at) ?? -Infinity
  );
}

/**
 * Whether the ability can be used so that its effect is on at the attack: it is off
 * recast at some time between the attack less the effect's duration and the attack.
 * `usageExceptId` is a usage left out, as when it is the one being moved.
 */
export function isAbilityAvailableForAttack(
  holders: Holders,
  ability: AbilityMap,
  attack: BossAttackMap,
  usageExceptId?: string
): boolean {
  const availableRanges = getAvailableRangesForAbility(
    holders,
    usageExceptId
  )(ability);
  if (!availableRanges) return true;

  const duration = calculateDuration(ability.ability);
  const targetRange = {
    start: new Date(earliestUseFor(holders, ability, attack, duration)),
    end: new Date(attack.startAsNumber),
  } as Range;

  return availableRanges.some((r) => !!intersect(r.data as Range, targetRange));
}

/** Why an ability cannot be used for an attack, and when it is ready again. */
export type UnavailableReason =
  | { kind: "charges"; readyAt?: Date }
  | { kind: "cooldown"; readyAt?: Date }
  /** Its own uses leave it ready, but an ability it shares its cooldown with does not. */
  | { kind: "shared"; with: AbilityMap[]; readyAt?: Date };

/**
 * Why the ability cannot be used so that it covers the attack; null when it can.
 * `readyAt` is the first moment after the attack's window when it can be used again,
 * missing when it cannot be used again in the fight.
 */
export function unavailableReason(
  holders: Holders,
  ability: AbilityMap,
  attack: BossAttackMap,
  usageExceptId?: string
): UnavailableReason | null {
  if (ability.isStance || isAbilityAvailableForAttack(holders, ability, attack, usageExceptId)) {
    return null;
  }
  const ranges = getAvailableRangesForAbility(holders, usageExceptId)(ability) || [];
  const from = earliestUseFor(holders, ability, attack, calculateDuration(ability.ability));
  const readyAt = ranges
    .map((r) => (r.data as Range).start)
    .filter((start) => start.valueOf() > from)
    .sort((a, b) => a.valueOf() - b.valueOf())[0];

  if (ability.ability.charges) {
    return { kind: "charges", readyAt };
  }
  const deps = ability.ability.overlapStrategy?.getDependencies() || [];
  if (deps.length) {
    const own = processStandardAbility(holders)(ability, [], usageExceptId);
    const window = { start: new Date(from), end: new Date(attack.startAsNumber) };
    const ownAllows = !own || own.some((r) => !!intersect(r.data as Range, window));
    if (ownAllows) {
      const partners = deps
        .map((name) => holders.abilities.getByParentAndAbility(ability.job.id, name))
        .filter(Boolean);
      return { kind: "shared", with: partners, readyAt };
    }
  }
  return { kind: "cooldown", readyAt };
}

export function calculateAvailDefsForAttack(
  holders: Holders,
  attackId: string,
  usageExceptId?: string
): DefsCalcResult {
  const bossAttack = holders.bossAttacks.get(attackId);

  if (!bossAttack) {
    return {
      attackId: attackId,
      defs: [],
    };
  }

  const defAbilities = holders.abilities.filter((it) => {
    return it.isDef;
  });

  const intersected = defAbilities.filter((it) =>
    isAbilityAvailableForAttack(holders, it, bossAttack, usageExceptId)
  );

  const values = intersected.map((it) => {
    const jobMap = it.job;
    return {
      jobId: jobMap.id,
      jobName: jobMap.job.name,
      ability: it.ability,
      id: it.id,
      valid: true,
    } as DefsCalcResultAbility;
  });

  const grouped = Utils.groupBy(values, (x) => x.jobId);

  return {
    attackId: bossAttack.id,
    defs: Object.keys(grouped)
      .map((value) => {
        return {
          attackId: bossAttack.id,
          jobId: value,
          job: holders.jobs.get(value).job,
          abilities: grouped[value],
        };
      })
      .sort((a, b) => a.job.role - b.job.role),
  };
}

export function getTimeGoodAbilityToUse(
  holders: Holders,
  abilityMap: AbilityMap,
  attack: BossAttackMap,
  exceptId: string = null
) {
  const availableRanges = getAvailableRangesForAbility(
    holders,
    exceptId
  )(abilityMap);
  const prevAttackAt = holders.bossAttacks.prevAttack(
    attack.start
  )?.startAsNumber;
  const maxAttack = new Date(attack.startAsNumber);
  // a use from before the last checkpoint does nothing for the attack
  const afterReset =
    lastCheckpoint(resetsOf(checkpointsOf(holders), abilityMap.ability), attack.startAsNumber) ?? 0;

  const calculate = (f: boolean) => (d: number) => {
    const minAttack = new Date(
      Math.max(prevAttackAt + 1 || 0, attack.startAsNumber - d * 1000 + 2000, afterReset)
    );

    const targetRange = { start: minAttack, end: maxAttack };
    const firstIntersected = availableRanges
      ?.map((r) => intersect(r.data as Range, targetRange))
      .filter(Boolean)[0];

    const at = firstIntersected?.start || (f ? minAttack : undefined);
    return at;
  };

  return getDurations(abilityMap.ability)
    .map(calculate(!availableRanges))
    .find((el) => el !== undefined);

  // const at =
  //   calculate(calculateMinDuration(abilityMap.ability), false) ||
  //   calculate(calculateDuration(abilityMap.ability), true);

  // return at;
}

/** Whether the attack hits a player, as its hit pattern says (see HitPattern). */
function getIsTargetAffected(holders: Holders, attack: BossAttackMap) {
  const players = holders.jobs.getAll().map((j) => ({ id: j.id, role: j.job?.role }));
  const hit = playersHit(attack.hit, players, holders.bossTargets.getTargetAt(attack.start));
  return (m: MitigationForAttack) => hit.has(m.id);
}

/** A shield on a player that a hit met: its key is the ShieldPart's. */
export type ShieldLeftover = { jobId: string; key: string; amount: number; left: number };

/**
 * What is left of each shield on each player, as the hits so far have drained them.
 * A shield takes the damage that is left after mitigation; the one that runs out first
 * takes it first (ties: the one put on first). A drained shield is gone, unless it renews
 * (Haima): then a new one as big as the first is there for the next hit, as many times as
 * its renewals allow. The hit that drained it does not reach the new one: what is left of
 * that hit goes to the other shields and to HP.
 */
export class ShieldTracker {
  private readonly left = new Map<string, number>();
  /** Each shield a hit has met, as big as it was put on. */
  private readonly met = new Map<string, ShieldLeftover>();
  /** How many times a renewing shield was put on again. */
  private readonly renewed = new Map<string, number>();

  /** The player's shields at this hit, each with what is left of it. */
  current(jobId: string, shields: readonly ShieldPart[]): ShieldPart[] {
    for (const s of shields) {
      const id = this.id(jobId, s);
      if (!this.met.has(id)) {
        this.met.set(id, { jobId, key: s.key, amount: s.amount, left: s.amount });
      }
    }
    return shields
      .map((s) => ({ ...s, amount: Math.min(s.amount, this.left.get(this.id(jobId, s)) ?? s.amount) }))
      .filter((s) => s.amount > 0);
  }

  /** Takes `damage` out of the player's shields, as given by current(). */
  drain(jobId: string, shields: readonly ShieldPart[], damage: number): void {
    // an attack without its damage drains nothing
    let rest = Number.isFinite(damage) ? Math.max(0, damage) : 0;
    const order = [...shields].sort((a, b) => a.end - b.end || a.start - b.start);
    for (const s of order) {
      const id = this.id(jobId, s);
      const taken = Math.min(s.amount, rest);
      rest -= taken;
      const renewed = this.renewed.get(id) ?? 0;
      if (s.amount - taken <= 0 && taken > 0 && renewed < (s.renewals ?? 0)) {
        // a new shield, as big as the first, for the next hit
        this.renewed.set(id, renewed + 1);
        this.left.set(id, this.met.get(id)?.amount ?? s.amount);
      } else {
        this.left.set(id, s.amount - taken);
      }
    }
  }

  private id(jobId: string, s: ShieldPart): string {
    return jobId + "|" + s.key;
  }

  /**
   * Each shield the hits so far have met: how big it was and what is left of it. A renewing
   * shield counts each one put on, and what is left of the last.
   */
  leftovers(): ShieldLeftover[] {
    return [...this.met.entries()].map(([id, m]) => ({
      ...m,
      amount: m.amount * (1 + (this.renewed.get(id) ?? 0)),
      left: this.left.get(id) ?? m.amount,
    }));
  }

  /** A copy that the hits it is given do not change this one by, as for a hit tried out. */
  clone(): ShieldTracker {
    const copy = new ShieldTracker();
    this.left.forEach((v, k) => copy.left.set(k, v));
    this.met.forEach((v, k) => copy.met.set(k, v));
    this.renewed.forEach((v, k) => copy.renewed.set(k, v));
    return copy;
  }
}

/**
 * The HP each player has after the hits so far, for a hit the player is not healed before
 * (the attack's notHealed). Hits of the same second count as one, as the HP bars show them:
 * what the next hit starts from is what the whole second left. At a checkpoint everyone is at
 * full HP: a chain of hits does not go on across it.
 */
export class HealthTracker {
  private readonly after = new Map<string, { second: number; hp: number }>();
  private part?: number;

  /** The part of the fight the next hits are in, by its start: the hits before a checkpoint count for nothing after it. */
  enterPart(start: number): void {
    if (this.part !== undefined && this.part !== start) {
      this.after.clear();
    }
    this.part = start;
  }

  /**
   * The HP the player has before a hit. Full (maxHp) unless `notHealed` and the player was
   * hit before; never more than maxHp, never less than 0.
   */
  start(jobId: string, maxHp: number, notHealed: boolean): number {
    const prev = this.after.get(jobId);
    return notHealed && prev ? clampHp(prev.hp, maxHp) : maxHp;
  }

  /** Records a hit: `taken` is the damage that got through the shields. */
  hit(jobId: string, second: number, maxHp: number, notHealed: boolean, taken: number): void {
    const prev = this.after.get(jobId);
    const goesOn = !!prev && (notHealed || prev.second === second);
    const before = goesOn ? clampHp(prev.hp, maxHp) : maxHp;
    this.after.set(jobId, { second, hp: before - Math.max(0, Number.isFinite(taken) ? taken : 0) });
  }

  /** A copy that the hits it is given do not change this one by, as for a hit tried out. */
  clone(): HealthTracker {
    const copy = new HealthTracker();
    this.after.forEach((v, k) => copy.after.set(k, { ...v }));
    copy.part = this.part;
    return copy;
  }
}

function clampHp(hp: number, maxHp: number): number {
  return Math.min(maxHp, Math.max(0, hp));
}

/** The boss attacks in the order they hit; attacks at the same time in a fixed order. */
export function attacksInOrder(holders: Holders): BossAttackMap[] {
  return holders.bossAttacks
    .getAll()
    .sort((a, b) => a.startAsNumber - b.startAsNumber || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/**
 * The mitigation of every boss attack of the plan. With the plan setting "Shields carry
 * over between hits" a shield is drained by each hit and what is left of it counts for
 * the next; without it every shield counts in full at every hit. A player not healed
 * before a hit (the attack's notHealed) takes it from what the hits before left.
 */
export function calculateMitigationForAllAttacks(holders: Holders): Map<string, MitigationsResult> {
  const tracker = holders.shieldsCarryOver ? new ShieldTracker() : undefined;
  const health = new HealthTracker();
  const result = new Map<string, MitigationsResult>();
  for (const attack of attacksInOrder(holders)) {
    result.set(
      attack.id,
      calculateMitigationForAttack(holders, calculateDefsForAttack(holders, attack.id), tracker, health)
    );
  }
  return result;
}

/**
 * The mitigation of one boss attack. With shields carrying over, or a player not healed
 * between hits, it depends on the hits before it, which are worked out first.
 */
export function mitigationForAttack(holders: Holders, attackId: string): MitigationsResult {
  const anyNotHealed = holders.bossAttacks.getAll().some((a) => !!a.attack.notHealed?.length);
  if (!holders.shieldsCarryOver && !anyNotHealed) {
    return calculateMitigationForAttack(holders, calculateDefsForAttack(holders, attackId));
  }
  const tracker = holders.shieldsCarryOver ? new ShieldTracker() : undefined;
  const health = new HealthTracker();
  let result: MitigationsResult = { mitigations: [], warnings: [] };
  for (const attack of attacksInOrder(holders)) {
    result = calculateMitigationForAttack(holders, calculateDefsForAttack(holders, attack.id), tracker, health);
    if (attack.id === attackId) {
      break;
    }
  }
  return result;
}

/**
 * @param shields what is left of the shields after the hits before this one; without it
 * every shield counts in full. The hit drains it.
 * @param health the HP the hits before left; without it every hit starts from full HP.
 * The hit is recorded in it.
 */
export function calculateMitigationForAttack(
  holders: Holders,
  defsCalcResult: DefsCalcResult,
  shields?: ShieldTracker,
  health?: HealthTracker
): MitigationsResult {
  const abs: DefsCalcResultAbility[] = defsCalcResult.defs.flatMap(
    (d) => d.abilities
  );

  const warnings: Warning[] = [];

  const attack = holders.bossAttacks.get(defsCalcResult.attackId);

  if (!attack) {
    return {
      mitigations: [],
      warnings,
    };
  }

  health?.enterPart(partStart(checkpointsOf(holders), attack.start));
  const clock = planClock(attack.presenter);

  if (!attack.damageValue) {
    warnings.push(Warnings.attackDamageNotSet(attack));
  }

  const mitigationVisitor = new MitigationVisitor(holders);
  visitDefensives(
    holders,
    abs,
    { at: attack.start, damageType: attack.type, untargetable: !!attack.attack.untargetable },
    mitigationVisitor,
    (reason, a) => {
      if (reason === "untargetable") {
        warnings.push(Warnings.bossUntargetable(a, attack));
      } else if (reason === "self") {
        warnings.push(Warnings.cantUseOnSelfWarning(a, clock));
      } else {
        warnings.push(Warnings.duplicateMitigationWarning(a, clock));
      }
    }
  );

  const mitigated = mitigationVisitor.build();

  // add warning if attack damage is not set

  const affectedTargets = mitigated.filter(
    getIsTargetAffected(holders, attack)
  );

  // a targeted or stack attack that hits nobody counts no damage: say so
  const hit = attack.hit;
  if (hit.pattern !== "raidwide" && mitigated.length > 0 && affectedTargets.length === 0) {
    const noBossTarget = hit.targets.includes("@target") && !holders.bossTargets.getTargetAt(attack.start);
    warnings.push(Warnings.nobodyHit(attack, noBossTarget));
  }

  // shared damage is split evenly between the players it hits
  const damagePerTarget =
    attack.isShareDamage && affectedTargets.length
      ? attack.damageValue / affectedTargets.length
      : attack.damageValue;

  // what is left of the shields counts, not what they were when put on
  const shieldsAtHit = new Map<string, ShieldPart[]>();
  if (shields) {
    affectedTargets.forEach((m) => {
      const parts = shields.current(m.id, mitigationVisitor.shields[m.id] || []);
      shieldsAtHit.set(m.id, parts);
      const absorb = parts.reduce((sum, p) => sum + p.amount, 0);
      const hp = holders.jobs.get(m.id)?.stats.hp;
      m.absorb = Number(absorb.toFixed(3));
      m.shield = hp ? Number((absorb / hp).toFixed(3)) : 0;
    });
  }

  // check if mitigation is enough for the attack for each player
  affectedTargets.forEach((m) => {
    if (shields) {
      shields.drain(m.id, shieldsAtHit.get(m.id), damagePerTarget * (1 - m.mitigation));
    }
    const hp = holders.jobs.get(m.id)?.stats.hp || 0;
    if (hp <= 0) {
      // add warning if player hp is not set
      warnings.push({
        id: `${m.id}-hp`,
        message: `hp is not set`,
        category: "Mitigation",
        type: "warning",
        icon: m.icon,
        source: m.id,
      });
      return;
    }

    // the barrier sits on top of the (buffed) max HP: a max HP buff does not make it bigger
    const maxHp = hp * (m.hpIncrease + 1);
    const damage = damagePerTarget * (1 - m.mitigation);
    const notHealed = !!attack.attack.notHealed?.includes(m.id);
    const startHp = health ? health.start(m.id, maxHp, notHealed) : maxHp;
    const hpLeft = startHp + m.absorb - damage;
    if (Number.isFinite(hpLeft)) {
      m.maxHp = maxHp;
      m.damage = damage;
      m.hpLeft = hpLeft;
      m.startHp = startHp;
      health?.hit(m.id, Math.floor(attack.startAsNumber / 1000), maxHp, notHealed, damage - m.absorb);
    }
    if (notHealed) {
      m.notHealed = true;
    }
    if (hpLeft <= 0) {
      const overkill = Math.abs(hpLeft).toFixed(0);
      const overkillPercent = Math.abs((hpLeft / hp) * 100).toFixed(0);
      warnings.push(
        Warnings.deathWarning(overkill, overkillPercent, m.icon, m.id, attack.id)
      );
    }
  });

  return {
    mitigations: affectedTargets,
    warnings,
  };
}

export function abilityLevelValid(
  abilityLevel: [number, number?],
  level: number
): boolean {
  if (abilityLevel[0] > level) {
    return false;
  }

  if (abilityLevel[1] <= level) {
    return false;
  }

  return true;
}

export { isLevelInRange } from "./levels";
