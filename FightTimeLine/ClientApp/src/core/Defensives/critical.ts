import { Holders } from "../Holders";
import { AbilityUsageMap } from "../Maps";
import { IJobStats, IMitigator, MitigationVisitorContext, SettingsEnum } from "../Models";
import { levelModifiers } from "./jobValues";

/*
 * Critical heals. A use is critical when its Critical setting is on, or when an ability of
 * the same job guarantees it (Recitation): then the first of the abilities it names that is
 * used while it lasts is critical, whatever its setting says.
 */

/**
 * How much bigger a critical heal is, from the healer's Critical Hit: 1.4 at the level's base
 * sub stat, more above it. A Critical Hit below the base, as the 0 of a job whose stats were
 * never set, counts as the base.
 *
 * The job guides do not give the formula. This is the one the community found
 * (floor(200 x (CRT - sub) / div + 1400) / 1000) [VERIFY against the game].
 */
export function critMultiplier(stats: IJobStats | undefined, level: number): number {
  const mod = levelModifiers[level] || levelModifiers[100];
  const crit = Math.max(stats?.criticalHit || 0, mod.Sub);
  return Math.floor((200 * (crit - mod.Sub)) / mod.Div + 1400) / 1000;
}

/** The use of the ability that makes this one critical (Recitation), if there is one. */
export function guaranteedCriticalBy(
  holders: Holders,
  usage: AbilityUsageMap | undefined
): AbilityUsageMap | undefined {
  if (!usage?.ability) {
    return undefined;
  }
  const name = usage.ability.ability.name;
  const jobId = usage.ability.job.id;
  const at = usage.startAsNumber;
  const sameJob = holders.itemUsages.getAll().filter((u) => u.ability?.job.id === jobId);
  return sameJob.find((g) => {
    const names = g.ability.ability.guaranteesCritical;
    if (!names?.includes(name)) {
      return false;
    }
    const from = g.startAsNumber;
    // a checkpoint ends it
    const to = Math.min(from + g.calculatedDuration * 1000, g.resetAt ?? Infinity);
    if (at < from || at >= to) {
      return false;
    }
    // the guarantee is spent on the first of its abilities used while it lasts
    const first = sameJob
      .filter(
        (u) =>
          names.includes(u.ability.ability.name) &&
          u.startAsNumber >= from &&
          u.startAsNumber < to
      )
      .sort((a, b) => a.startAsNumber - b.startAsNumber || a.id.localeCompare(b.id))[0];
    return first === usage;
  });
}

/** Whether the use is a critical heal: its Critical setting is on, or Recitation guarantees it. */
export function isCriticalUse(holders: Holders, usage: AbilityUsageMap | undefined): boolean {
  if (!usage) {
    return false;
  }
  const setting = usage.getSettingData(SettingsEnum.Critical)?.value;
  return setting === true || setting === "true" || !!guaranteedCriticalBy(holders, usage);
}

/**
 * The second barrier a critical heal grants, as Scholar Catalyze or Sage Differential Diagnosis:
 * a share of the (critical) heal, on the use's target only, and nothing when the use is not
 * critical. A job's subclass gives it the note the help's reference shows.
 */
export class CriticalShieldModifier implements IMitigator {
  constructor(private value: number) {}
  apply(context: MitigationVisitorContext) {
    const use = context.holders.itemUsages.get(context.sourceAbilityId);
    if (isCriticalUse(context.holders, use)) {
      context.addAbsorbFromAbilityForTarget(this.value);
    }
  }
}
