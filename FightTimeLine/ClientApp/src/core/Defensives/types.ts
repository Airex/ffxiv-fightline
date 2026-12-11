import { IForSidePanel } from "../Holders/BaseHolder";
import { DamageType, IAbility, IJob } from "../Models";
import type { FixSuggestion } from "../Survival/FixSuggestions";

export type DefsCalcResultAbility = {
  jobId: string;
  start?: Date;
  jobName: string;
  ability: IAbility;
  id: string;
  valid: boolean;
};

export type MitigationForAttack = {
  name: string;
  id: string;
  mitigation: number;
  shield: number;
  absorb: number;
  hpIncrease: number;
  icon: string;
  /** Max HP with the HP buffs; set for a player the attack hits who has HP. */
  maxHp?: number;
  /** The damage the player takes after mitigation, before shields. */
  damage?: number;
  /** HP left after the hit, shields used first; 0 or less is a death. */
  hpLeft?: number;
  /** HP before the hit: max HP, or what the previous hit left when the player was not healed. */
  startHp?: number;
  /** The player is not healed before this hit: it starts from what the previous hit left. */
  notHealed?: boolean;
};

export type Warning = {
  id: string;
  message: string;
  /**
   * "closeCall": a hit survived with little HP left. "wasted": a hint that a use does little,
   * shown only when the user turns them on.
   */
  type: "death" | "closeCall" | "warning" | "wasted";
  category?: string;
  icon?: string;
  source?: string;
  /** The player the warning is about, when it is about one. */
  jobId?: string;
  priority?: number;
  /** For a death: the defensives that would each keep the player alive, the weakest first. */
  fixes?: FixSuggestion[];
};

export type MitigationsResult = {
  mitigations: MitigationForAttack[];
  warnings: Warning[];
};

export type Range = { start: Date; end: Date };

export type DefsCalcResult = {
  attackId: string;
  defs: {
    jobId: string;
    job: IJob;
    abilities: DefsCalcResultAbility[];
  }[];
};

export function intersect(a: Range, b: Range) {
  if (b.start > a.end || a.start > b.end) {
    return;
  } else {
    const os = Math.max(a.start.valueOf(), b.start.valueOf());
    const oe = Math.min(a.end.valueOf(), b.end.valueOf());
    return { start: new Date(os), end: new Date(oe) } as Range;
  }
}

export const emptyVisitorContextFunction = {
  addMitigationForTarget(value: number, damageType: DamageType) {    },
  addMitigationForParty(value: number, damageType: DamageType) {},
  addShieldForTarget(value: number, hpFromJob?: string) {},
  addShieldForParty(value: number, hpFromJob?: string) {},
  addAbsorbFromAbilityForTarget(value: number) {},
  addAbsorbFromAbilityForParty(value: number) {},
  addHpIncreaseForOwner(value) {},
  addHpIncreaseForTarget(value) {},
  addHpIncreaseForParty(value: number) {},
  addHealIncreaseForParty(value) {},
  addHealIncreaseForTarget(value) {},
  addHealIncreaseForOwner(value) {},
  addHealIncreaseForSelf(value) {},
};
