import { Holders } from "../Holders";
import { MitigationsResult, Warning } from "../Defensives/types";
import { CooldownUse, cooldownUsesOfJob } from "./CooldownUse";

/*
 * Plan health: the numbers at the top of the warnings panel. Worked out from what the warnings
 * pass already has (its results and its warnings) plus the cooldown use of each job; nothing
 * about survival is calculated again.
 */

/** The hit that leaves a player the least of max HP, over the whole plan. */
export interface HardestHit {
  attackId: string;
  /** The player (job id), with the name and icon the results give. */
  jobId: string;
  name: string;
  icon: string;
  /** HP left as a share of max HP: below 0 for a death, by the overkill. */
  share: number;
}

export interface PlanHealth {
  deaths: number;
  closeCalls: number;
  /** Uses that look wasted: 0 while the user has the hints off. */
  wasted: number;
  /** Abilities the plan uses, but less than half as often as their cooldown allows. */
  underHalf: number;
  /** Undefined when no player the attacks hit has HP. */
  hardest?: HardestHit;
}

/** The warnings the summary counts, each a filter of the list. */
export type HealthFilter = "death" | "closeCall" | "wasted";

/** Whether the warning is one of those a filter keeps. */
export function matchesFilter(w: Warning, filter: HealthFilter | null | undefined): boolean {
  return !filter || w.type === filter;
}

/**
 * Whether the plan uses the ability, but less than half as often as it could. An unused
 * ability is not counted: every job has many it never needs, and the Cooldown use table
 * lists them.
 */
export function isUnderHalf(u: CooldownUse): boolean {
  return u.used > 0 && u.used * 2 < u.possible;
}

/** The hit that leaves a player the least of max HP; undefined when no hit has HP numbers. */
export function hardestHit(results: ReadonlyMap<string, MitigationsResult>): HardestHit | undefined {
  let hardest: HardestHit | undefined;
  for (const [attackId, result] of results) {
    for (const m of result.mitigations) {
      if (m.hpLeft === undefined || !(m.maxHp > 0)) {
        continue;
      }
      const share = m.hpLeft / m.maxHp;
      if (!hardest || share < hardest.share) {
        hardest = { attackId, jobId: m.id, name: m.name, icon: m.icon, share };
      }
    }
  }
  return hardest;
}

/** The summary of the plan, from the warnings pass. */
export function planHealth(
  holders: Holders,
  results: ReadonlyMap<string, MitigationsResult>,
  warnings: readonly Warning[]
): PlanHealth {
  const count = (filter: HealthFilter) => warnings.filter((w) => matchesFilter(w, filter)).length;
  const underHalf = holders.jobs
    .getAll()
    .reduce((sum, job) => sum + cooldownUsesOfJob(holders, job.id).filter(isUnderHalf).length, 0);
  return {
    deaths: count("death"),
    closeCalls: count("closeCall"),
    wasted: count("wasted"),
    underHalf,
    hardest: hardestHit(results),
  };
}
