import { Holders } from "../Holders";
import { AbilityUsageMap, BossAttackMap } from "../Maps";
import {
  attacksInOrder,
  calculateDefsForAttack,
  calculateMitigationForAttack,
  HealthTracker,
  ShieldTracker,
} from "../Defensives/functions";
import { MitigationForAttack, MitigationsResult } from "../Defensives/types";
import { DEFAULT_CLOSE_CALL_PERCENT } from "./CloseCalls";
import { planWithout } from "./WhatIf";

/**
 * Why a use looks wasted:
 * - noHit: while it is on, no boss attack hits anyone it protects;
 * - shieldLeft: its shield ends with more than half of it left (only with shields carrying over);
 * - notNeeded: everyone it covers survives every hit it covers without it, with margin to spare.
 */
export type WastedKind = "noHit" | "shieldLeft" | "notNeeded";

export interface WastedUse {
  usageId: string;
  kind: WastedKind;
  /** For shieldLeft: the percent of the shield left when it ends, rounded down. */
  percentLeft?: number;
}

/** A shield with more than this share of it left when it ends is wasted. */
export const WASTED_SHIELD_SHARE = 0.5;

/** What counts as a change in a player's numbers, for numbers that are shares or HP. */
const EPSILON = 1e-6;

/**
 * The plan's defensive uses that look wasted, one reason each: noHit first, then shieldLeft,
 * then notNeeded. A use the calculation already warns about (a duplicate, no target) is left
 * out. `margin` is the share of max HP a player must keep without the use for it to be not
 * needed: the close-call share, or 10% when close calls are off.
 *
 * These are hints: a use may be there for a later hit, for damage that varies, or for a
 * mistake by the party.
 */
export function wastedUses(holders: Holders, closeCallShare: number): WastedUse[] {
  const margin = closeCallShare > 0 ? closeCallShare : DEFAULT_CLOSE_CALL_PERCENT / 100;
  const attacks = attacksInOrder(holders);
  // a plan without boss attacks is not planned yet: nothing is wasted
  if (!attacks.length) {
    return [];
  }

  // the plan as it is, with what the hits before each attack left
  const shields = holders.shieldsCarryOver ? new ShieldTracker() : undefined;
  const health = new HealthTracker();
  const before = new Map<string, { shields?: ShieldTracker; health: HealthTracker }>();
  const results = new Map<string, MitigationsResult>();
  for (const attack of attacks) {
    before.set(attack.id, { shields: shields?.clone(), health: health.clone() });
    results.set(attack.id, calculateMitigationForAttack(holders, calculateDefsForAttack(holders, attack.id), shields, health));
  }

  const warned = new Set<string>();
  for (const r of results.values()) {
    r.warnings.forEach((w) => w.source && warned.add(w.source));
  }

  const leftShare = shields ? shieldShareLeft(shields) : new Map<string, number>();
  const wasted: WastedUse[] = [];
  for (const use of holders.itemUsages.getAll()) {
    if (!use.ability?.isDef || warned.has(use.id) || !hasEffects(use)) {
      continue;
    }
    const covered = attacks.filter((a) => covers(use, a));
    const changes = covered.map((attack) => {
      const b = before.get(attack.id);
      const without = planWithout(holders, use.id);
      const result = calculateMitigationForAttack(
        without,
        calculateDefsForAttack(without, attack.id),
        b.shields?.clone(),
        b.health.clone()
      );
      return { attack, affected: affected(results.get(attack.id).mitigations, result.mitigations) };
    });

    if (changes.every((c) => c.affected.length === 0)) {
      wasted.push({ usageId: use.id, kind: "noHit" });
      continue;
    }
    const share = leftShare.get(use.id);
    if (share !== undefined && share > WASTED_SHIELD_SHARE) {
      wasted.push({ usageId: use.id, kind: "shieldLeft", percentLeft: Math.floor(share * 100) });
      continue;
    }
    const notNeeded = changes.every(
      (c) =>
        c.affected.length === 0 ||
        (!!c.attack.damageValue && c.affected.every((m) => m.hpLeft > 0 && m.hpLeft >= m.maxHp * margin))
    );
    if (notNeeded) {
      wasted.push({ usageId: use.id, kind: "notNeeded" });
    }
  }
  return wasted;
}

/** Whether the use is on when the attack lands, as the calculation counts it. */
function covers(use: AbilityUsageMap, attack: BossAttackMap): boolean {
  const reset = use.resetAt;
  if (reset !== undefined && attack.startAsNumber >= reset) {
    return false;
  }
  return !!use.ability.ability.statuses?.some((st) => {
    const end = use.startAsNumber + use.durationOf(st) * 1000;
    return use.startAsNumber <= attack.startAsNumber && end >= attack.startAsNumber;
  });
}

/** Whether the ability does anything the calculation counts: a status with effects. */
function hasEffects(use: AbilityUsageMap): boolean {
  return !!use.ability.ability.statuses?.some((st) => !!st.effects?.length);
}

/**
 * The players whose numbers the use changes, as they are without it: who it protects at
 * this hit.
 */
function affected(withUse: MitigationForAttack[], withoutUse: MitigationForAttack[]): MitigationForAttack[] {
  const byId = new Map(withoutUse.map((m) => [m.id, m]));
  return withUse
    .map((m) => ({ m, w: byId.get(m.id) }))
    .filter(
      ({ m, w }) =>
        !w ||
        Math.abs((m.mitigation || 0) - (w.mitigation || 0)) > EPSILON ||
        Math.abs((m.absorb || 0) - (w.absorb || 0)) > EPSILON ||
        Math.abs((m.hpIncrease || 0) - (w.hpIncrease || 0)) > EPSILON
    )
    .map(({ m, w }) => w || m);
}

/** For each use with a shield the hits met: the share of its shields left at the end, all players. */
function shieldShareLeft(shields: ShieldTracker): Map<string, number> {
  const sums = new Map<string, { amount: number; left: number }>();
  for (const s of shields.leftovers()) {
    // the key is the use's id and the status's name
    const usageId = s.key.slice(0, s.key.lastIndexOf("|"));
    const sum = sums.get(usageId) || { amount: 0, left: 0 };
    sum.amount += s.amount;
    sum.left += Math.max(0, s.left);
    sums.set(usageId, sum);
  }
  const shares = new Map<string, number>();
  sums.forEach((v, k) => v.amount > 0 && shares.set(k, v.left / v.amount));
  return shares;
}
