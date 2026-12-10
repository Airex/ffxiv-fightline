import { MitigationForAttack } from "../Defensives/types";
import { BossAttackFFlogs } from "../Models";
import { shortAmount } from "./HpBars";

/** A hit on one player as the plan calculates it: damage after mitigation, and the HP it leaves. */
export interface DamageHit {
  /** After mitigation, before shields. */
  damage: number;
  /** After the hit, shields used first; 0 or less is a death. */
  hpLeft: number;
  dies: boolean;
}

/** One player hit by an attack, for the "Damage taken" part of the attack's side panel. */
export interface DamageRow {
  id: string;
  name: string;
  icon: string;
  /** Max HP with HP buffs; unset for a player with no HP, who has no numbers but Logged. */
  maxHp?: number;
  /** The plan's hit: the attack's damage, the worst-hit player's total for an imported attack. */
  plan?: DamageHit;
  /** The same calculation from what this player took in the imported pull. */
  pull?: DamageHit;
  /** What FFLogs recorded for the player: damage after mitigation, before shields (amount + absorbed). */
  logged?: number;
}

/**
 * The damage each player takes from an attack, from the attack's mitigation results.
 * For an imported attack, each player the pull hit also gets the hit from their own
 * logged unmitigated damage ("This pull") and the damage FFLogs recorded ("Logged").
 * Warnings and HP bars keep the plan's numbers: these are for comparing only.
 */
export function damageRows(mitigations: readonly MitigationForAttack[], fflogs?: BossAttackFFlogs): DamageRow[] {
  return mitigations.map((m) => {
    const row: DamageRow = { id: m.id, name: m.name, icon: m.icon };
    const logged = fflogs?.[m.id];
    if (logged && Number.isFinite(logged.amount)) {
      row.logged = logged.amount + (logged.absorbed || 0);
    }
    if (m.maxHp === undefined || m.damage === undefined || m.hpLeft === undefined) {
      return row;
    }
    row.maxHp = m.maxHp;
    row.plan = { damage: m.damage, hpLeft: m.hpLeft, dies: m.hpLeft <= 0 };
    const unmitigated = logged?.unmitigated;
    if (unmitigated && unmitigated > 0) {
      const damage = unmitigated * (1 - m.mitigation);
      // the HP before the hit and the shields at it are the plan's: only the damage is the pull's
      const startHp = m.startHp ?? m.maxHp;
      const hpLeft = startHp + (m.absorb || 0) - damage;
      row.pull = { damage, hpLeft, dies: hpLeft <= 0 };
    }
    return row;
  });
}

/** A signed amount of HP in a few characters: 4.5k, -3.2k. */
export function signedAmount(value: number): string {
  return (value < 0 && Math.round(-value) > 0 ? "-" : "") + shortAmount(Math.abs(value));
}

/** HP left as a whole percent of max HP. */
export function hpPercent(hpLeft: number, maxHp: number): number {
  return maxHp > 0 ? Math.round((hpLeft / maxHp) * 100) : 0;
}
