import { EffectInfo, IAbility, IJob } from "../../src/core/Models";
import { REFERENCE_LEVEL, shownAtReferenceLevel } from "../../src/dialogs/helpDialog/mitigationReference";
import { FFXIVJobRegistryService } from "../../src/services/jobregistry-ffxiv.service";

/*
 * Our side: the abilities of each job as the help's mitigation reference shows them (level 100,
 * traits applied), with the values a job guide also shows.
 */

/** The kinds of effect whose value is a percent the guide's tooltip writes, with the word for each. */
export const PERCENT_KINDS: Partial<Record<EffectInfo["kind"], string>> = {
  mitigation: "mitigation",
  shield: "shield",
  shieldFromHeal: "shield from a heal",
  healingIncrease: "healing increase",
  incomingHealingIncrease: "incoming healing increase",
  hpIncrease: "HP increase",
};

export interface PercentFact {
  /** The word for the effect, as in the report: "mitigation", "shield". */
  what: string;
  value: number;
}

export interface StatusFacts {
  /** Seconds; undefined for a status without a duration. */
  duration?: number;
  potency?: number;
  percents: PercentFact[];
}

export interface AbilityFacts {
  name: string;
  translation: { de?: string; fr?: string; ja?: string };
  level: number;
  /** The recast in seconds: of one charge when it has charges. */
  recast?: number;
  /** 1 when it has no charges. */
  charges: number;
  /** A GCD: its cooldown in our data is not the game's recast. */
  gcd: boolean;
  /** An invulnerability (or Cover): its 100% mitigation is FTL's, the guide gives no number. */
  invuln?: boolean;
  potency?: number;
  /** A better source of its values than the guide. */
  source?: string;
  statuses: StatusFacts[];
}

/** The jobs at the reference level, as the help's reference builds them. */
export function referenceJobs(): IJob[] {
  const registry = new FFXIVJobRegistryService();
  registry.setLevel(REFERENCE_LEVEL);
  return registry.getJobs();
}

/**
 * The abilities of a job the reference lists, by level, then name. Items (Medicine) are left
 * out: the job guides list actions only.
 */
export function referenceAbilities(job: IJob): IAbility[] {
  return Object.values(job.abilities)
    .filter(shownAtReferenceLevel)
    .filter((a) => a.xivDbType !== "item")
    .sort((a, b) => (a.levelAcquired || 0) - (b.levelAcquired || 0) || a.name.localeCompare(b.name));
}

export function abilityFacts(a: IAbility): AbilityFacts {
  return {
    name: a.name,
    translation: { de: a.translation?.de, fr: a.translation?.fr, ja: a.translation?.ja },
    level: a.levelAcquired || 1,
    recast: a.charges ? a.charges.cooldown : a.cooldown,
    charges: a.charges?.count || 1,
    gcd: !!a.gcd,
    ...(a.invuln ? { invuln: true } : {}),
    potency: a.potency || undefined,
    source: a.source,
    statuses: (a.statuses || []).map((s) => ({
      duration: s.duration || undefined,
      potency: s.potency || undefined,
      percents: (s.effects || [])
        .map((e) => e.describe?.())
        .filter((d): d is EffectInfo => !!d && !!PERCENT_KINDS[d.kind] && typeof d.value === "number" && Number.isFinite(d.value))
        .map((d) => ({ what: PERCENT_KINDS[d.kind] as string, value: d.value })),
    })),
  };
}
