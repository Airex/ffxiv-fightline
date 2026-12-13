import { JobDef, RawPotion, RotationStats } from "./model";

/*
  Damage and speed at level 100.

  The formulas are the community's (AkhMorning / Allagan Studies), as the open-source gear
  planner xivgear.app implements them; the game does not publish them. The damage they give is
  an estimate, and the UI says so.

  The game rounds down after each factor. The simulation multiplies factors without those
  roundings (it adds up thousands of hits; the difference is under 0.1%), except where rounding
  is part of the value: the speed tiers of the global cooldown and the stat tiers below.
*/

/** Level 100: base main stat, base sub stat, and the divisor of sub stats. */
export const LEVEL = { main: 440, sub: 420, div: 2780 };

/** How much a point of main stat is worth: tanks get less from it. */
const MAIN_STAT_POWER = { tank: 190, other: 237 };

export const DIRECT_HIT_BONUS = 0.25;
export const PARTY_BONUS = 0.05;

const fl = Math.floor;

/** Per mille above 1 that `points` over `base` of a sub stat give, at `rate` per level divisor. */
function tier(rate: number, points: number, base: number): number {
  return fl((rate * (points - base)) / LEVEL.div);
}

export function criticalRate(criticalHit: number): number {
  return (tier(200, criticalHit, LEVEL.sub) + 50) / 1000;
}

export function criticalMultiplier(criticalHit: number): number {
  return (1400 + tier(200, criticalHit, LEVEL.sub)) / 1000;
}

export function directHitRate(directHit: number): number {
  return tier(550, directHit, LEVEL.sub) / 1000;
}

export function determinationMultiplier(determination: number): number {
  return (1000 + tier(140, determination, LEVEL.main)) / 1000;
}

export function tenacityMultiplier(tenacity: number): number {
  return (1000 + tier(112, tenacity, LEVEL.sub)) / 1000;
}

/** What speed adds to damage over time and auto-attacks. */
export function speedMultiplier(speed: number): number {
  return (1000 + tier(130, speed, LEVEL.sub)) / 1000;
}

/**
 * A recast or cast time of `base` seconds on the global cooldown, with this much speed and
 * `haste` percent from statuses. The game keeps hundredths of a second.
 */
export function gcdTime(base: number, speed: number, haste = 0): number {
  const scaled = fl((1000 - tier(130, speed, LEVEL.sub)) * base);
  return Math.max(0, fl((scaled * (100 - haste)) / 1000) / 100);
}

export function mainStatMultiplier(mainStat: number, role: "tank" | "other"): number {
  const value = (MAIN_STAT_POWER[role] * (mainStat - LEVEL.main)) / LEVEL.main;
  return Math.max(0, (Math.trunc(value) + 100) / 100);
}

export function weaponMultiplier(weaponDamage: number, jobMod: number): number {
  return fl((LEVEL.main * jobMod) / 1000 + weaponDamage) / 100;
}

/** The main stat with a potion: its percent of the stat, up to its maximum. */
export function withPotion(mainStat: number, potion: RawPotion | undefined): number {
  return potion ? mainStat + Math.min(fl((mainStat * potion.percent) / 100), potion.max) : mainStat;
}

/**
 * Damage of one point of potency for each kind of hit, without (index 0) and with (1) the
 * potion, before critical hits, direct hits and buffs.
 */
export interface DamageScale {
  action: [number, number];
  /** Damage over time: speed adds to it. */
  dot: [number, number];
  auto: [number, number];
  pet: [number, number];
  criticalRate: number;
  criticalMultiplier: number;
  directHitRate: number;
  /** What the direct hit stat adds to a hit that is always a direct hit, as a factor. */
  sureDirect: number;
}

export function damageScale(
  job: Pick<JobDef, "role" | "jobMod" | "trait" | "autoAttack" | "pet">,
  stats: RotationStats,
  partyBonus: boolean,
  potion: RawPotion | undefined
): DamageScale {
  const det = determinationMultiplier(stats.determination);
  const tnc = job.role === "tank" ? tenacityMultiplier(stats.tenacity) : 1;
  const spd = speedMultiplier(stats.speed);
  const weapon = weaponMultiplier(stats.weaponDamage, job.jobMod);
  // an auto-attack scales with the weapon's delay
  const autoWeapon = fl(fl((LEVEL.main * job.jobMod) / 1000 + stats.weaponDamage) * (job.autoAttack.delay / 3)) / 100;
  const pair = (of: (mainStat: number, inParty: number) => number): [number, number] => {
    const base = stats.mainStat;
    const bonus = withPotion(base, potion) - base;
    const inParty = partyBonus ? fl(base * (1 + PARTY_BONUS)) : base;
    return [of(base, inParty), of(base + bonus, inParty + bonus)];
  };
  return {
    action: pair((_, main) => mainStatMultiplier(main, job.role) * det * tnc * weapon * job.trait),
    dot: pair((_, main) => mainStatMultiplier(main, job.role) * det * tnc * weapon * spd * job.trait),
    // the role's damage trait does not count for auto-attacks
    auto: pair((_, main) => mainStatMultiplier(main, job.role) * det * tnc * autoWeapon * spd),
    // a pet has its own stat scaling, no party bonus and no job modifier on its weapon
    pet: pair((own) =>
      job.pet
        ? mainStatMultiplier(own + job.pet.mainStatOffset, "other") * det * tnc *
          weaponMultiplier(stats.weaponDamage, job.pet.jobMod)
        : 0
    ),
    criticalRate: criticalRate(stats.criticalHit),
    criticalMultiplier: criticalMultiplier(stats.criticalHit),
    directHitRate: directHitRate(stats.directHit),
    // such a hit counts the stat with determination instead of rolling for it
    sureDirect: (det + tier(140, stats.directHit, LEVEL.sub) / 1000) / det,
  };
}

/** The average of critical and direct hits as one factor, with what buffs add to their rates. */
export function expectedHitFactor(scale: DamageScale, criticalBonus = 0, directHitBonus = 0): number {
  return hitFactor(scale, criticalBonus, directHitBonus, false, false);
}

/**
 * The same for a hit that is always critical (`critical`) or always direct (`direct`): it gets
 * the full bonus, and a buff of the rate, which cannot make it more likely, adds to its damage.
 */
export function hitFactor(scale: DamageScale, criticalBonus: number, directHitBonus: number, critical: boolean, direct: boolean): number {
  const criticalPart = critical
    ? scale.criticalMultiplier * (1 + (scale.criticalMultiplier - 1) * criticalBonus)
    : 1 + Math.min(1, scale.criticalRate + criticalBonus) * (scale.criticalMultiplier - 1);
  const directPart = direct
    ? (1 + DIRECT_HIT_BONUS) * (1 + DIRECT_HIT_BONUS * directHitBonus) * scale.sureDirect
    : 1 + Math.min(1, scale.directHitRate + directHitBonus) * DIRECT_HIT_BONUS;
  return criticalPart * directPart;
}
