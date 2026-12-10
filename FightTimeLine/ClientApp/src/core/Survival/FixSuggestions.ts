import { Holders } from "../Holders";
import { AbilityMap, AbilityUsageMap, BossAttackMap } from "../Maps";
import { IAbilityUsageMapData } from "../Maps/AbilityUsageMap";
import { SettingsEnum } from "../Models";
import { startOffsetConst } from "../Utils";
import {
  abilityLevelValid,
  attacksInOrder,
  calculateAvailDefsForAttack,
  calculateDefsForAttack,
  calculateMitigationForAttack,
  getTimeGoodAbilityToUse,
  HealthTracker,
  ShieldTracker,
} from "../Defensives/functions";
import { MitigationsResult } from "../Defensives/types";

/** A defensive that, used alone, keeps a player alive through a hit the player dies to. */
export interface FixSuggestion {
  /** The ability (its AbilityMap id), as Add takes it from the attack's side panel. */
  abilityId: string;
  /** When it is used: the time Add picks for the attack. */
  at: Date;
  /** The player it is used on, for an ability used on another player. */
  target?: string;
  /** The player's HP after the hit with it, and the player's max HP. */
  hpLeft: number;
  maxHp: number;
}

/** At most this many suggestions for a death: the ones that save the player with the least to spare. */
export const MAX_FIX_SUGGESTIONS = 3;

/** The id of the use tried out: no use of a plan has it. */
const TRIED_USE_ID = "fix-suggestion";

/** The settings of a use on the player, as addClassAbility takes them; none without a player. */
export function targetSettings(target?: string): string | null {
  return target ? JSON.stringify(targetSettingData(target)) : null;
}

function targetSettingData(target?: string) {
  return target ? [{ name: SettingsEnum.Target, value: target }] : [];
}

/** The death warning's id, as the calculation gives it (Warnings.deathWarning). */
export function deathId(attackId: string, jobId: string): string {
  return `death_${attackId}_${jobId}`;
}

/**
 * For every death of the plan, the defensives that would each keep that player alive alone:
 * an ability that can be on at the attack (the side panel's Available), tried on a copy of
 * the attack at the time Add would use it. The weakest that still saves the player comes
 * first, so the big cooldowns stay free for harder hits. Keyed by the death warning's id.
 *
 * Like the HP bars, it is an estimate: hits vary by a few percent [VERIFY].
 */
export function deathFixes(
  holders: Holders,
  results: ReadonlyMap<string, MitigationsResult>,
  max = MAX_FIX_SUGGESTIONS
): Map<string, FixSuggestion[]> {
  const fixes = new Map<string, FixSuggestion[]>();
  const dying = new Map<string, string[]>();
  for (const [attackId, result] of results) {
    const jobs = result.warnings.filter((w) => w.type === "death" && w.jobId).map((w) => w.jobId);
    if (jobs.length) {
      dying.set(attackId, jobs);
    }
  }
  if (!dying.size) {
    return fixes;
  }

  // the hits before an attack decide what its shields and HP start from: work them out in order
  const shields = holders.shieldsCarryOver ? new ShieldTracker() : undefined;
  const health = new HealthTracker();
  let left = dying.size;
  for (const attack of attacksInOrder(holders)) {
    const jobs = dying.get(attack.id);
    if (jobs) {
      for (const [jobId, list] of fixesForAttack(holders, attack, jobs, shields, health)) {
        fixes.set(deathId(attack.id, jobId), list.slice(0, max));
      }
      if (--left === 0) {
        break;
      }
    }
    calculateMitigationForAttack(holders, calculateDefsForAttack(holders, attack.id), shields, health);
  }
  return fixes;
}

/** The suggestions for each of the players who die to the attack, the weakest first. */
function fixesForAttack(
  holders: Holders,
  attack: BossAttackMap,
  dying: string[],
  shields: ShieldTracker | undefined,
  health: HealthTracker
): Map<string, FixSuggestion[]> {
  const found = new Map<string, FixSuggestion[]>(dying.map((j) => [j, []]));
  const level = holders.level || 100;
  const candidates = calculateAvailDefsForAttack(holders, attack.id)
    .defs.flatMap((d) => d.abilities)
    .map((d) => holders.abilities.get(d.id))
    .filter((a) => !!a && abilityLevelValid([a.ability.levelAcquired, a.ability.levelRemoved], level));

  for (const ability of candidates) {
    const at = getTimeGoodAbilityToUse(holders, ability, attack);
    // Add would not place it there either
    if (!at || (ability.ability.requiresBossTarget && at.valueOf() < startOffsetConst)) {
      continue;
    }
    // an ability used on another player is tried on each player who dies; any other once
    const targeted = !!ability.ability.settings?.some((s) => s.name === SettingsEnum.Target);
    const targets: (string | undefined)[] = targeted
      ? dying.filter((j) => !(ability.ability.cantUseOnSelf && j === ability.job.id))
      : [undefined];
    for (const target of targets) {
      const result = tryUse(holders, ability, at, target, attack, shields?.clone(), health.clone());
      for (const m of result.mitigations) {
        const list = found.get(m.id);
        if (list && (!target || target === m.id) && m.hpLeft > 0) {
          list.push({ abilityId: ability.id, at, target, hpLeft: m.hpLeft, maxHp: m.maxHp });
        }
      }
    }
  }
  for (const list of found.values()) {
    list.sort((a, b) => a.hpLeft - b.hpLeft || a.abilityId.localeCompare(b.abilityId));
  }
  return found;
}

/** The attack's result with one more use of the ability, the plan itself left as it is. */
function tryUse(
  holders: Holders,
  ability: AbilityMap,
  at: Date,
  target: string | undefined,
  attack: BossAttackMap,
  shields: ShieldTracker | undefined,
  health: HealthTracker
): MitigationsResult {
  const use = new AbilityUsageMap(ability.presenter, TRIED_USE_ID, ability, targetSettingData(target), {
    start: at,
  } as IAbilityUsageMapData);
  const withUse = holdersWith(holders, use);
  return calculateMitigationForAttack(withUse, calculateDefsForAttack(withUse, attack.id), shields, health);
}

/**
 * The plan's data with one more use, for the calculation only: the plan's own uses, and its
 * timeline, are not changed.
 */
function holdersWith(holders: Holders, use: AbilityUsageMap): Holders {
  const usages = Object.create(holders.itemUsages);
  usages.items = { ...(holders.itemUsages as unknown as { items: Record<string, AbilityUsageMap> }).items, [use.id]: use };
  const copy = Object.create(holders) as Holders;
  copy.itemUsages = usages;
  return copy;
}
