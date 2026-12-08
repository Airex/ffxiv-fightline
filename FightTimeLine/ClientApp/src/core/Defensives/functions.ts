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
  SettingsEnum,
  Role,
  MitigationCalculateContext,
} from "../Models";
import { Utils, addSeconds, startOffsetConst } from "../Utils";
import { Warnings } from "../../core/Warnings";
import {
  DefsCalcResult,
  DefsCalcResultAbility,
  MitigationsResult,
  Warning,
  MitigationForAttack,
  Range,
  intersect,
} from "./types";
import { MitigationVisitor } from "./visitors";
import { calculateDuration, getDurations } from "../Durations/functions";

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
    // for an ability with charges this also marks the uses left without a charge
    const ranges = getAvailabilitiesForAbility(holders, usageExceptId)(it);
    if (!ranges || !it.ability.charges) {
      return ranges;
    }

    const times = holders.itemUsages
      .getByAbility(it.id)
      .filter((u) => u.id !== usageExceptId)
      .map((u) => u.startAsNumber)
      .sort((a, b) => a - b);
    if (times.length === 0) {
      return undefined;
    }

    // same window the plain cooldown ranges cover: prepull to the 30 minute mark
    const from = it.ability.requiresBossTarget
      ? startOffsetConst
      : startOffsetConst - 30 * 1000;
    const to = startOffsetConst + 30 * 60 * 1000;
    const available = getInsertableRanges(it.ability.charges, times, from, to);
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

export const processChargesAbility = (holders: Holders) => (it: AbilityMap, usageExceptId?: string) => {
  const usages = [
    // ...this.getDependencies(deps, it.job),
    ...holders.itemUsages
      .getByAbility(it.id)
      .filter((f) => f.id !== usageExceptId),
  ].sort((a, b) => a.startAsNumber - b.startAsNumber);

  const maxCharges = it.ability.charges.count;
  let chargesCount = it.ability.charges.initialCount || maxCharges;
  const cooldown = it.ability.charges.cooldown;

  let nextIncreaseDate: Date = null;

  const ranges: Range[] = [];

  usages.forEach((u) => {
    if (chargesCount === 0 && u.start < nextIncreaseDate) {
      u.applyData({ warning: true });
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
      ranges.push({ start: u.start, end: nextIncreaseDate });
    }
  });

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

    let prev: AbilityUsageMap = null;
    const maps = usages
      .map((c) => {
        const start =
          prev && prev.end
            ? prev.end
            : it.ability.requiresBossTarget
            ? startOffsetConst
            : minus30;
        const diff = (c.startAsNumber - start.valueOf()) / 1000;
        const av = diff > it.ability.cooldown;
        prev = c;
        if (av) {
          return {
            it,
            data: {
              start,
              end: new Date(c.startAsNumber - it.ability.cooldown * 1000),
              available: true,
            } as IAbilityAvailabilityMapData,
          };
        }
        return null;
      })
      .filter((i) => !!i);
    return maps;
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

  const defAbilities = holders.itemUsages.filter((it) => it.ability.isDef);

  const intersected = defAbilities.filter((it) => {
    return it.ability.ability.statuses?.some((st) => {
      const end = new Date(it.startAsNumber + st.duration * 1000);
      return it.start <= bossAttack.start && end >= bossAttack.start;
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

  return {
    attackId,
    defs: Object.keys(grouped)
      .map((value) => ({
        jobId: value,
        job: holders.jobs.get(value).job,
        abilities: grouped[value],
      }))
      .sort((a, b) => a.job.role - b.job.role),
  };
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
    start: new Date(attack.startAsNumber - duration * 1000),
    end: new Date(attack.startAsNumber),
  } as Range;

  return availableRanges.some((r) => !!intersect(r.data as Range, targetRange));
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

  const calculate = (f: boolean) => (d: number) => {
    const minAttack = new Date(
      Math.max(prevAttackAt + 1 || 0, attack.startAsNumber - d * 1000 + 2000)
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

function getIsTargetAffected(holders: Holders, attack: BossAttackMap) {
  return function (m: MitigationForAttack) {
    const tankTarget = holders.bossTargets.getTargetAt(attack.start);
    const isTankBuster = attack.isTankBuster;
    const isAoe = attack.isAoe;
    const isShared = attack.isShareDamage;

    if (isAoe) {
      return true;
    }
    if (isShared) {
      return holders.jobs.get(m.id)?.job?.role === Role.Tank;
    }
    if (isTankBuster) {
      return m.id === tankTarget;
    }
    return true;
  };
}

export function calculateMitigationForAttack(
  holders: Holders,
  defsCalcResult: DefsCalcResult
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

  if (!attack.damageValue) {
    warnings.push(Warnings.attackDamageNotSet(attack));
  }

  const bossAttackStart = attack.start;
  const mitigationVisitor = new MitigationVisitor(holders);

  const used = new Set();
  abs.forEach((a) => {
    const targetSetting = holders.itemUsages
      .get(a.id)
      .getSettingData(SettingsEnum.Target)?.value;

    const target = targetSetting || a.jobId;
    const targetContext = {
      targetJobId: target,
      sourceAbilityId: a.id,
      sourceJobId: a.jobId,
      attackDamageType: attack.type,
      attackAt: bossAttackStart,
      level: holders.level || 100,
      holders: holders,
    } as MitigationCalculateContext;

    if (a.ability.cantUseOnSelf && target === a.jobId) {
      warnings.push(Warnings.cantUseOnSelfWarning(a));
      return;
    }

    // The same ability does not stack on one player. A party-wide one reaches everybody
    // whoever uses it; any other is told apart by the player it lands on, so that
    // two tanks using their own Rampart are not taken for a duplicate.
    const isPartyWide =
      (a.ability.abilityType &
        (AbilityType.PartyDefense | AbilityType.PartyShield)) !==
      0;
    const usedKey = a.ability.name + (isPartyWide ? "" : target);

    a.ability.statuses?.forEach((status) => {
      const end = new Date(a.start.valueOf() + status.duration * 1000);
      const covered = a.start <= bossAttackStart && end >= bossAttackStart;
      if (!covered) {
        return;
      }

      if (used.has(usedKey) || used.has(status.shareGroup)) {
        warnings.push(Warnings.duplicateMitigationWarning(a));
        return;
      }

      status.effects?.forEach((effect) => {
        effect.visit(mitigationVisitor, { ...targetContext, status, effect });
      });

      if (status?.shareGroup) {
        used.add(status?.shareGroup);
      }
    });
    used.add(usedKey);
  });

  const mitigated = mitigationVisitor.build();

  // add warning if attack damage is not set

  const affectedTargets = mitigated.filter(
    getIsTargetAffected(holders, attack)
  );

  // check if mitigation is enough for the attack for each player
  affectedTargets.forEach((m) => {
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

    const hpLeft =
      hp * (m.hpIncrease + 1) * (m.shield + 1) -
      attack.damageValue * (1 - m.mitigation); // calculate hp left after attack
    if (hpLeft <= 0) {
      const overkill = Math.abs(hpLeft).toFixed(0);
      const overkillPercent = Math.abs((hpLeft / hp) * 100).toFixed(0);
      warnings.push(
        Warnings.deathWarning(overkill, overkillPercent, m.icon, m.id)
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

export function isLevelInRange(
  abilityLevel: [number?, number?],
  level: number
): boolean {
  if (!abilityLevel) {
    return true;
  }

  // [levelAcquired, levelRemoved]: both bounds have to hold,
  // and the ability is gone once the level reaches levelRemoved
  const [from, to] = abilityLevel;
  if (from !== undefined && from !== null && from > level) {
    return false;
  }
  if (to !== undefined && to !== null && to <= level) {
    return false;
  }
  return true;
}
