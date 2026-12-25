import {
  calculateMitigationForAllAttacks,
  followUpProblems,
  FollowUpProblem,
  usagesInsideRecast,
  usagesWithoutCharge,
  UseInsideRecast,
} from "./Defensives/functions";
import { DefsCalcResultAbility, MitigationsResult, Warning } from "./Defensives/types";
import { Holders } from "./Holders";
import { AbilityUsageMap, BossAttackMap } from "./Maps";
import { PlanClock, planClock, runningClock } from "./Checkpoints";
import { hpLeftPercent, isCloseCall } from "./Survival/CloseCalls";
import { deathFixes } from "./Survival/FixSuggestions";
import { WastedUse, wastedUses } from "./Survival/Wasted";

export namespace Warnings {
  // the times in the messages are shown by the plan's clock, which can restart at a checkpoint
  const timeOf = (it: AbilityUsageMap | BossAttackMap): string => planClock(it.presenter).offset(it.offset);

  export function cantUseOnSelfWarning(a: DefsCalcResultAbility, clock: PlanClock = runningClock) {
    return {
      id: `cant_use_on_self_${a.id}_${a.start}`,
      message: `Cant use on self @ ${clock.at(a.start)}`,
      category: "Mitigation",
      type: "warning",
      icon: a.ability.icon,
      source: a.id,
    } as Warning;
  }

  export function duplicateMitigationWarning(a: DefsCalcResultAbility, clock: PlanClock = runningClock) {
    return {
      id: `duplicate_${a.id}_${a.start}`,
      message: `Duplicate mitigation @ ${clock.at(a.start)}`,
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

  /**
   * A player who survives an attack with little HP left: one warning for each attack and player,
   * about the attack, as a death.
   */
  export function closeCall(percentLeft: string, icon: string, jobId: string, attackId: string): Warning {
    return {
      id: `close_call_${attackId}_${jobId}`,
      message: `Close call: ${percentLeft}% HP left`,
      category: "Mitigation",
      type: "closeCall",
      icon,
      source: attackId,
      jobId,
    };
  }

  /** The close calls of the plan, from its results: the hits that leave less than `share` of max HP. */
  export function closeCalls(results: ReadonlyMap<string, MitigationsResult>, share: number): Warning[] {
    const warnings: Warning[] = [];
    if (!(share > 0)) {
      return warnings;
    }
    for (const [attackId, result] of results) {
      for (const m of result.mitigations) {
        if (isCloseCall(m.hpLeft, m.maxHp, share)) {
          warnings.push(closeCall(hpLeftPercent(m.hpLeft, m.maxHp), m.icon, m.id, attackId));
        }
      }
    }
    return warnings;
  }

  /** A use that looks wasted (see wastedUses): a hint, as it may be there for a reason. */
  export function wasted(use: AbilityUsageMap, w: WastedUse): Warning {
    const at = timeOf(use);
    return {
      id: `wasted_${use.id}`,
      message:
        w.kind === "noHit"
          ? `Wasted: no hit on anyone it protects @ ${at}`
          : w.kind === "shieldLeft"
            ? `Wasted: shield ends with ${w.percentLeft}% left @ ${at}`
            : `Maybe not needed: all it covers survive without it @ ${at}`,
      category: "Mitigation",
      type: "wasted",
      icon: use.ability.ability.icon,
      source: use.id,
    };
  }

  /** A boss debuff used for an attack the boss makes while it cannot be targeted. */
  export function bossUntargetable(a: DefsCalcResultAbility, attack: BossAttackMap): Warning {
    return {
      id: `untargetable_${a.id}_${attack.id}`,
      message: `No effect: the boss cannot be targeted @ ${timeOf(attack)}`,
      category: "Mitigation",
      type: "warning",
      icon: a.ability.icon,
      source: a.id,
    };
  }

  export function noChargeLeft(u: AbilityUsageMap): Warning {
    return {
      id: `no_charge_${u.id}`,
      message: `No charge left @ ${timeOf(u)}`,
      category: "Mitigation",
      type: "warning",
      icon: u.ability.ability.icon,
      source: u.id,
    };
  }

  /**
   * A use that starts before the recast of an earlier use is over: placing by hand refuses it,
   * but a plan saved before the recast was made longer keeps it.
   */
  export function insideRecast(p: UseInsideRecast): Warning {
    return {
      id: `inside_recast_${p.usage.id}`,
      message: `Before the recast of ${p.previous.ability.ability.name} is over @ ${timeOf(p.usage)}`,
      category: "Mitigation",
      type: "warning",
      icon: p.usage.ability.ability.icon,
      source: p.usage.id,
    };
  }

  /** A follow-up ability (Divine Caress, Sun Sign, Consolation) its parent does not allow there. */
  export function followUp(p: FollowUpProblem): Warning {
    return {
      id: `follow_up_${p.usage.id}`,
      message:
        p.kind === "again"
          ? `Already used after ${p.parent} @ ${timeOf(p.usage)}`
          : `Only within ${p.window} s after ${p.parent} @ ${timeOf(p.usage)}`,
      category: "Mitigation",
      type: "warning",
      icon: p.usage.ability.ability.icon,
      source: p.usage.id,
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

  /**
   * A targeted or stack attack that hits nobody, so its damage counts for no one: nobody is
   * picked (or only players the plan no longer has), or only the boss's target is picked and
   * the boss has no target when it lands.
   */
  export function nobodyHit(attack: BossAttackMap, noBossTarget: boolean): Warning {
    return {
      id: `nobody_hit_${attack.id}`,
      message: noBossTarget
        ? `Hits nobody: the boss has no target @ ${timeOf(attack)}`
        : `Hits nobody: pick who it hits @ ${timeOf(attack)}`,
      category: "Mitigation",
      type: "warning",
      icon: "/assets/images/enemy.png",
      source: attack.id,
    };
  }

  /**
   * @param results the results of the whole plan, when they are worked out already
   * @param closeCallShare the user's close-call setting as a share of max HP (closeCallShare());
   *   0 lists no close calls
   * @param showWasted the user's switch in the warnings panel: list the uses that look wasted
   */
  export function collectWarnings(
    holders: Holders,
    results: ReadonlyMap<string, MitigationsResult> = calculateMitigationForAllAttacks(holders),
    closeCallShare = 0,
    showWasted = false
  ): Warning[] {
    const warnings: Record<string, Warning> = {};
    // what would keep each player who dies alive
    const fixes = deathFixes(holders, results);
    for (const mitigations of results.values()) {
      for (const w of mitigations.warnings) {
        const f = fixes.get(w.id);
        warnings[w.id] = f ? { ...w, fixes: f } : w;
      }
    }
    for (const w of closeCalls(results, closeCallShare)) {
      warnings[w.id] = w;
    }
    for (const u of usagesWithoutCharge(holders)) {
      const w = noChargeLeft(u);
      warnings[w.id] = w;
    }
    for (const p of usagesInsideRecast(holders)) {
      const w = insideRecast(p);
      warnings[w.id] = w;
    }
    for (const p of followUpProblems(holders)) {
      const w = followUp(p);
      warnings[w.id] = w;
    }
    if (showWasted) {
      for (const u of wastedUses(holders, closeCallShare)) {
        const use = holders.itemUsages.get(u.usageId);
        // a use that also has a real problem shows that one
        if (use && !Object.values(warnings).some((w) => w.source === use.id)) {
          const w = wasted(use, u);
          warnings[w.id] = w;
        }
      }
    }
    const rawWarnings = Object.values(warnings);

    return rawWarnings;
  }
}
