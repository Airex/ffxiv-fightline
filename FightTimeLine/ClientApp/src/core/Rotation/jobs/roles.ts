import { ActionSpec, RotationStats } from "../model";

/** The role actions of a tank: each takes a weave slot and its own recast, nothing else. */
export const TANK_ROLE_ACTIONS: ActionSpec[] = [
  { id: 7531, utility: true }, // Rampart
  { id: 7535, utility: true }, // Reprisal
  { id: 7533, utility: true }, // Provoke
  { id: 7537, utility: true }, // Shirk
  { id: 7538, utility: true }, // Interject
  { id: 7540, utility: true }, // Low Blow
  { id: 7548, utility: true }, // Arm's Length
];

/** The role actions of a melee DPS. True North is not modelled: a positional hits unless its step says it missed. */
export const MELEE_ROLE_ACTIONS: ActionSpec[] = [
  { id: 7546, utility: true }, // True North
  { id: 7549, utility: true }, // Feint
  { id: 7542, utility: true }, // Bloodbath
  { id: 7541, utility: true }, // Second Wind
  { id: 7863, utility: true }, // Leg Sweep
  { id: 7548, utility: true }, // Arm's Length
];

/**
 * About what the item level 790 tank gear of patch 7.4 gives without materia (weapon 795).
 * `baseStrength`: 440 times the job's modifier, which is part of the strength of the character window.
 */
export function tankStats(baseStrength: number): RotationStats {
  return { weaponDamage: 158, mainStat: 6008 + baseStrength, determination: 2080, criticalHit: 3150, directHit: 420, speed: 420, tenacity: 1015 };
}

/**
 * The same for a melee DPS: the gear has the main stat of a tank's, and direct hit where a
 * tank's has tenacity. `baseStat`: 440 times the job's modifier of its main stat.
 */
export function meleeStats(baseStat: number): RotationStats {
  return { weaponDamage: 158, mainStat: 6008 + baseStat, determination: 2080, criticalHit: 3150, directHit: 1015, speed: 420, tenacity: 420 };
}
