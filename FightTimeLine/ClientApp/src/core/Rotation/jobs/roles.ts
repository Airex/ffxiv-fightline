import { ActionSpec, ResourceDef, RotationStats, StatusDef } from "../model";

/**
 * MP: 10,000 at most, full at the start, 200 back every 3 s in a fight and 600 before the pull
 * (the community's figures, xivgear.app). A Dark Knight's, every caster's and every healer's (a
 * healer's piety is not counted: its MP comes back at this base rate).
 */
export const CASTER_MP: ResourceDef = {
  id: "mp",
  name: { en: "MP", de: "MP", fr: "PM", ja: "MP", cn: "魔力" },
  max: 10000,
  start: 10000,
  regen: { every: 3, amount: 200, before: 600 },
};

/**
 * A healer's MP: `CASTER_MP`, but MP that comes to a full gauge is no loss worth telling. A healer's
 * spare MP is for healing, which the planner does not count.
 */
export const HEALER_MP: ResourceDef = { ...CASTER_MP, noWaste: true };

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

/** The role actions of a ranged physical DPS: Bard, Machinist and Dancer. */
export const RANGED_ROLE_ACTIONS: ActionSpec[] = [
  { id: 7541, utility: true }, // Second Wind
  { id: 7548, utility: true }, // Arm's Length
  { id: 7551, utility: true }, // Head Graze
  { id: 7553, utility: true }, // Foot Graze
  { id: 7554, utility: true }, // Leg Graze
  { id: 7557, utility: true }, // Peloton
];

/**
 * The role actions of a caster: Black Mage, Summoner, Red Mage and Pictomancer. Swiftcast is the
 * one Fill may use freely: its recast is 40 s by the trait Enhanced Swiftcast (level 94; the game
 * data has 60), and it grants `SWIFTCAST`. Lucid Dreaming grants `LUCID_DREAMING`, which gives MP
 * back; Fill uses it by the job's `refill` rule. Each caster puts both statuses in its own list.
 */
export const CASTER_ROLE_ACTIONS: ActionSpec[] = [
  { id: 7560, utility: true }, // Addle
  { id: 7562, grant: [{ status: "lucidDreaming" }] }, // Lucid Dreaming
  { id: 7559, utility: true }, // Surecast
  { id: 25880, utility: true, cost: [{ resource: "mp", amount: 800 }] }, // Sleep: its MP as the game data has it
  { id: 7561, recast: 40, grant: [{ status: "swiftcast" }] }, // Swiftcast
];

/**
 * The role actions of a healer: White Mage, Scholar, Astrologian and Sage. As for a caster,
 * Swiftcast's recast is 40 s by the trait Enhanced Swiftcast (level 94, which every healer has) and
 * it grants `SWIFTCAST`; Lucid Dreaming grants `LUCID_DREAMING`, which Fill uses by the job's
 * `refill` rule. The others deal no damage. Esuna and Repose cost their MP as the game data has it;
 * a job whose MP costs something can pay instead (a White Mage's Thin Air) maps their costs itself.
 */
export const HEALER_ROLE_ACTIONS: ActionSpec[] = [
  { id: 7562, grant: [{ status: "lucidDreaming" }] }, // Lucid Dreaming
  { id: 7561, recast: 40, grant: [{ status: "swiftcast" }] }, // Swiftcast
  { id: 7559, utility: true }, // Surecast
  { id: 7571, utility: true }, // Rescue
  { id: 7568, utility: true, cost: [{ resource: "mp", amount: 400 }] }, // Esuna
  { id: 16560, utility: true, cost: [{ resource: "mp", amount: 600 }] }, // Repose
];

/**
 * Swiftcast: "Next spell is cast immediately. Duration: 10s". A caster or a healer puts it in its
 * list of statuses where its order of spending needs it: of several that make a spell instant, the
 * first in the list is spent.
 */
export const SWIFTCAST: StatusDef = { id: "swiftcast", raw: 167, duration: 10, swift: true };

/**
 * Lucid Dreaming: "Gradually restores own MP. Potency: 55. Duration: 21s". A potency of 55 is
 * taken as 550 MP a tick, a tick every 3 s, seven in all: the community's figure, not the
 * tooltip's. A caster that has it puts it in its list of statuses, with `CASTER_MP` as "mp".
 */
export const LUCID_DREAMING: StatusDef = { id: "lucidDreaming", raw: 1204, duration: 21, tick: { every: 3, gain: [{ resource: "mp", amount: 550 }] } };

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

/**
 * The same for a ranged physical DPS, and the same approximation: aiming gear has the main stat
 * of slaying gear, and direct hit where a tank's has tenacity. `baseStat`: 440 times the job's
 * modifier of its main stat.
 */
export function rangedStats(baseStat: number): RotationStats {
  return { weaponDamage: 158, mainStat: 6008 + baseStat, determination: 2080, criticalHit: 3150, directHit: 1015, speed: 420, tenacity: 420 };
}

/**
 * The same for a caster, and the same approximation: casting gear has the main stat of the
 * others' gear, and direct hit where a tank's has tenacity. `speed` is spell speed. The weapon:
 * the magic damage of an item level 795 caster's weapon, 158. `baseStat`: 440 times the job's
 * modifier of its main stat.
 */
export function casterStats(baseStat: number): RotationStats {
  return { weaponDamage: 158, mainStat: 6008 + baseStat, determination: 2080, criticalHit: 3150, directHit: 1015, speed: 420, tenacity: 420 };
}

/**
 * The same for a healer, and the same approximation for the main stat, the weapon (an item level
 * 795 healer's weapon has a magic damage of 158), critical hit and determination. Healing gear has
 * piety where a tank's has tenacity and a DPS's direct hit; the planner does not count piety (MP
 * comes back at the base rate, see `CASTER_MP`), so that fourth stat is left out and direct hit is
 * at its base. `speed` is spell speed. `baseStat`: 440 times the job's modifier of its main stat
 * (Mind 115 for all four healers: 506).
 */
export function healerStats(baseStat: number): RotationStats {
  return { weaponDamage: 158, mainStat: 6008 + baseStat, determination: 2080, criticalHit: 3150, directHit: 420, speed: 420, tenacity: 420 };
}
