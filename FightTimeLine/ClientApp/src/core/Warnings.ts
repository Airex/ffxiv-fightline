import {
  calculateDefsForAttack,
  calculateMitigationForAttack,
  usagesWithoutCharge,
} from "./Defensives/functions";
import { DefsCalcResultAbility, Warning } from "./Defensives/types";
import { Holders } from "./Holders";
import { AbilityUsageMap, BossAttackMap } from "./Maps";
import { Utils } from "./Utils";

export namespace Warnings {
  export function cantUseOnSelfWarning(a: DefsCalcResultAbility) {
    return {
      id: `cant_use_on_self_${a.id}_${a.start}`,
      message: `Cant use on self @ ${Utils.formatTime(a.start)}`,
      category: "Mitigation",
      type: "warning",
      icon: a.ability.icon,
      source: a.id,
    } as Warning;
  }

  export function duplicateMitigationWarning(a: DefsCalcResultAbility) {
    return {
      id: `duplicate_${a.id}_${a.start}`,
      message: `Duplicate mitigation @ ${Utils.formatTime(a.start)}`,
      category: "Mitigation",
      type: "warning",
      icon: a.ability.icon,
      source: a.id,
    } as Warning;
  }

  /** A player who dies to an attack: one warning for each attack and player. */
  export function deathWarning(
    overkill: string,
    overkillPercent: string,
    icon: string,
    jobId: string,
    attackId: string
  ): Warning {
    return {
      id: `death_${attackId}_${jobId}`,
      message: `Death. Overkill: ${overkill} (${overkillPercent}%)`,
      category: "Mitigation",
      type: "death",
      icon,
      source: attackId,
      jobId,
    };
  }

  /** A boss debuff used for an attack the boss makes while it cannot be targeted. */
  export function bossUntargetable(a: DefsCalcResultAbility, attack: BossAttackMap): Warning {
    return {
      id: `untargetable_${a.id}_${attack.id}`,
      message: `No effect: the boss cannot be targeted @ ${attack.offset}`,
      category: "Mitigation",
      type: "warning",
      icon: a.ability.icon,
      source: a.id,
    };
  }

  export function noChargeLeft(u: AbilityUsageMap): Warning {
    return {
      id: `no_charge_${u.id}`,
      message: `No charge left @ ${u.offset}`,
      category: "Mitigation",
      type: "warning",
      icon: u.ability.ability.icon,
      source: u.id,
    };
  }

  export function attackDamageNotSet(attack: BossAttackMap): Warning {
    return {
      id: `${attack.id}-damage`,
      message: `attack damage is not set`,
      category: "Mitigation",
      type: "warning",
      icon: "/assets/images/enemy.png",
      source: attack.id,
    };
  }

  export function collectWarnings(holders: Holders): Warning[] {
    const warnings = holders.bossAttacks.getAll().reduce((acc, it) => {
      const defs = calculateDefsForAttack(holders, it.id);
      const mitigations = calculateMitigationForAttack(holders, defs);
      return mitigations.warnings.reduce((acc1, w) => {
        acc[w.id] = w;
        return acc1;
      }, acc);
    }, {} as Record<string, Warning>);
    for (const u of usagesWithoutCharge(holders)) {
      const w = noChargeLeft(u);
      warnings[w.id] = w;
    }
    const rawWarnings = Object.values(warnings);

    return rawWarnings;
  }
}
