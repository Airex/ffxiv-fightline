import { Holders } from "../Holders";
import { AbilityMap, AbilityUsageMap } from "../Maps";
import { abilityLevelValid, chargePool } from "../Defensives/functions";
import { checkpointsOf, partsBetween, resetsOf } from "../Checkpoints";
import { startOffsetConst } from "../Utils";

/** An ability with a cooldown shorter than this is a spell of the global cooldown: not counted. */
export const MIN_COUNTED_COOLDOWN = 3;

/** A use placed so late that a later use no longer fits in the fight. */
export interface DriftedUse {
  usageId: string;
  /** How many uses it pushes out of the fight. */
  lost: number;
}

/** How much of an ability's cooldown the plan uses. */
export interface CooldownUse {
  /** The ability (its AbilityMap id). */
  abilityId: string;
  jobId: string;
  /** Its uses in the plan. */
  used: number;
  /**
   * The uses that fit in the fight: from the pull (or its first use, when that is before the
   * pull) to the last boss attack (or its last use, when that is later), each as soon as the
   * cooldown, or a charge, allows. A checkpoint gives all of them back: what fits is counted for
   * each part of the fight, and summed.
   */
  possible: number;
  /** The uses placed so late that a later one no longer fits, and how many each pushes out. */
  drifted: DriftedUse[];
}

/** Whether the ability's uses are counted: one with a cooldown, not a follow-up, at the plan's level. */
export function isCounted(ability: AbilityMap, level: number): boolean {
  const a = ability.ability;
  return (
    !ability.isStance &&
    !a.followUp &&
    (a.charges?.cooldown ?? a.cooldown) >= MIN_COUNTED_COOLDOWN &&
    abilityLevelValid([a.levelAcquired, a.levelRemoved], level)
  );
}

/** The uses of each counted ability of the job, in the order of its abilities; none without boss attacks. */
export function cooldownUsesOfJob(holders: Holders, jobId: string): CooldownUse[] {
  if (!holders.bossAttacks.getAll().length) {
    return [];
  }
  const level = holders.level || 100;
  return holders.abilities
    .getByParentId(jobId)
    .filter((a) => isCounted(a, level))
    .map((a) => cooldownUse(holders, a))
    .filter((u) => !!u);
}

/**
 * The uses of the ability against the uses possible. Undefined for a plan without boss
 * attacks: the fight has no length yet.
 *
 * Charges come back one at a time, a cooldown apart, while fewer than all are left; while
 * all are left none comes back. Time spent like that before a use is the use's drift: when
 * it adds up to a whole cooldown, a use is lost, and the use that ends it is marked.
 *
 * Abilities that share their charges (Afflatus Solace and Afflatus Rapture) are counted as one:
 * `used` and `possible` are those of all of them, and each marks only its own uses.
 *
 * Each part of the fight is counted for itself: at a checkpoint every charge is there again, so
 * a use has not drifted because of one in the part before.
 */
export function cooldownUse(holders: Holders, ability: AbilityMap): CooldownUse | undefined {
  const attacks = holders.bossAttacks.getAll();
  if (!attacks.length) {
    return undefined;
  }
  const a = ability.ability;
  const cooldown = (a.charges?.cooldown ?? a.cooldown) * 1000;
  const count = a.charges?.count ?? 1;
  const initial = Math.min(count, a.charges?.initialCount ?? count);

  // the ability's own uses: only those are marked
  const own = new Set(holders.itemUsages.getByAbility(ability.id).map((u) => u.id));
  const uses = chargePool(holders, ability)
    .flatMap((member) => holders.itemUsages.getByAbility(member.id))
    .sort((x, y) => x.startAsNumber - y.startAsNumber || x.id.localeCompare(y.id));
  const lastAttack = Math.max(...attacks.map((x) => x.startAsNumber));
  const from = Math.min(startOffsetConst, ...uses.map((u) => u.startAsNumber));
  const to = Math.max(lastAttack, ...uses.map((u) => u.startAsNumber));
  const parts = partsBetween(resetsOf(checkpointsOf(holders), a), from, to).map((part, i) =>
    countPart(
      uses.filter((u) => u.startAsNumber >= part.from && u.startAsNumber <= part.to),
      part,
      { cooldown, count, initial: i === 0 ? initial : count }
    )
  );

  return {
    abilityId: ability.id,
    jobId: ability.job.id,
    used: uses.length,
    possible: parts.reduce((sum, p) => sum + p.possible, 0),
    drifted: parts.flatMap((p) => p.drifted).filter((d) => own.has(d.usageId)),
  };
}

/** The uses that fit in one part of the fight, and those of the uses made there that push a later one out of it. */
function countPart(
  uses: readonly AbilityUsageMap[],
  { from, to }: { from: number; to: number },
  { cooldown, count, initial }: { cooldown: number; count: number; initial: number }
): { possible: number; drifted: DriftedUse[] } {
  const span = to - from;
  const fits = (lostTime: number) => (cooldown > 0 ? Math.floor(Math.max(0, span - lostTime) / cooldown) : 0);

  let charges = initial;
  // when the next charge comes back; none while all are there
  let next: number | null = charges < count ? from + cooldown : null;
  let fullSince: number | null = charges >= count ? from : null;
  let lostTime = 0;
  const drifted: DriftedUse[] = [];

  for (const u of uses) {
    const at = u.startAsNumber;
    while (next !== null && next <= at) {
      charges++;
      if (charges < count) {
        next += cooldown;
      } else {
        fullSince = next;
        next = null;
      }
    }
    if (charges === 0) {
      // no charge left: the warnings say so, and it takes none
      continue;
    }
    if (fullSince !== null) {
      const before = fits(lostTime);
      lostTime += Math.max(0, Math.min(at, to) - fullSince);
      const lost = before - fits(lostTime);
      if (lost > 0) {
        drifted.push({ usageId: u.id, lost });
      }
      fullSince = null;
    }
    charges--;
    if (next === null) {
      next = at + cooldown;
    }
  }

  return { possible: initial + fits(0), drifted };
}
