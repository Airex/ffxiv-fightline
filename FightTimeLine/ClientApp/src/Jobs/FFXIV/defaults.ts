import { IJob, IJobStats, Role } from "../../core/Models";

// The typical stats of a role by fight level, from the sheets on xivgear.app as of December 2026:
// the current best in slot at level 100, and the sets for the ultimates TOP, TEA and UWU at 90, 80
// and 70. Food and the 5% of a full party are counted in.
// Estimated, where no sheet is published: the healers at 100 (the casters' stats), the tanks at 80
// (HP by the game's formula with the vitality of a melee set, the others between 70 and 90) and
// the ranged at 80 and 70 (the melee's stats).
// Nobody publishes sheets for 50 and 60: they use level 70's.

const MELEE_80: IJobStats = {
  attackMagicPotency: 1769,
  weaponDamage: 100,
  criticalHit: 1817,
  determination: 1279,
  directHit: 831,
  hp: 32073,
};

const MELEE_70: IJobStats = {
  attackMagicPotency: 1370,
  weaponDamage: 90,
  criticalHit: 1413,
  determination: 1372,
  directHit: 580,
  hp: 18866,
};

const STATS_BY_LEVEL: { level: number; roles: Record<Role, IJobStats> }[] = [
  {
    level: 100,
    roles: {
      [Role.Tank]: {
        attackMagicPotency: 6795,
        weaponDamage: 158,
        criticalHit: 3595,
        determination: 3146,
        tenacity: 676,
        directHit: 1230,
        hp: 325262,
      },
      [Role.Healer]: {
        attackMagicPotency: 6838,
        weaponDamage: 158,
        criticalHit: 3548,
        determination: 2449,
        directHit: 2230,
        hp: 205237,
      },
      [Role.Melee]: {
        attackMagicPotency: 6815,
        weaponDamage: 158,
        criticalHit: 3605,
        determination: 2128,
        directHit: 1955,
        hp: 226688,
      },
      [Role.Range]: {
        attackMagicPotency: 6838,
        weaponDamage: 158,
        criticalHit: 3585,
        determination: 2765,
        directHit: 1877,
        hp: 226488,
      },
      [Role.Caster]: {
        attackMagicPotency: 6838,
        weaponDamage: 158,
        criticalHit: 3548,
        determination: 2449,
        directHit: 2230,
        hp: 205237,
      },
    },
  },
  {
    level: 90,
    roles: {
      [Role.Tank]: {
        attackMagicPotency: 3073,
        weaponDamage: 126,
        criticalHit: 2506,
        determination: 2226,
        tenacity: 777,
        directHit: 688,
        hp: 116442,
      },
      [Role.Healer]: {
        attackMagicPotency: 3108,
        weaponDamage: 126,
        criticalHit: 2474,
        determination: 1653,
        directHit: 904,
        hp: 69513,
      },
      [Role.Melee]: {
        attackMagicPotency: 3111,
        weaponDamage: 126,
        criticalHit: 2577,
        determination: 1479,
        directHit: 1325,
        hp: 81060,
      },
      [Role.Range]: {
        attackMagicPotency: 3135,
        weaponDamage: 126,
        criticalHit: 2512,
        determination: 1979,
        directHit: 1297,
        hp: 81080,
      },
      [Role.Caster]: {
        attackMagicPotency: 3135,
        weaponDamage: 126,
        criticalHit: 2443,
        determination: 1777,
        directHit: 1548,
        hp: 73863,
      },
    },
  },
  {
    level: 80,
    roles: {
      [Role.Tank]: {
        attackMagicPotency: 1769,
        weaponDamage: 100,
        criticalHit: 1800,
        determination: 1500,
        tenacity: 500,
        directHit: 550,
        hp: 45067,
      },
      [Role.Healer]: {
        attackMagicPotency: 1796,
        weaponDamage: 100,
        criticalHit: 1797,
        determination: 1445,
        directHit: 524,
        hp: 28984,
      },
      [Role.Melee]: MELEE_80,
      [Role.Range]: MELEE_80,
      [Role.Caster]: {
        attackMagicPotency: 1787,
        weaponDamage: 100,
        criticalHit: 1589,
        determination: 1409,
        directHit: 1029,
        hp: 29115,
      },
    },
  },
  {
    level: 70,
    roles: {
      [Role.Tank]: {
        attackMagicPotency: 1354,
        weaponDamage: 90,
        criticalHit: 1409,
        determination: 1213,
        tenacity: 430,
        directHit: 460,
        hp: 25889,
      },
      [Role.Healer]: {
        attackMagicPotency: 1393,
        weaponDamage: 90,
        criticalHit: 1436,
        determination: 1106,
        directHit: 396,
        hp: 17185,
      },
      [Role.Melee]: MELEE_70,
      [Role.Range]: MELEE_70,
      [Role.Caster]: {
        attackMagicPotency: 1390,
        weaponDamage: 90,
        criticalHit: 1424,
        determination: 1296,
        directHit: 446,
        hp: 17213,
      },
    },
  },
];

/**
 * The role's stats at the level: those of the highest level of the table that is not above it, or
 * of its lowest; without a level, those of 100. None for a role the table does not know.
 */
function roleStats(role: Role, level: number): IJobStats | undefined {
  const wanted = level || 100;
  const entry = STATS_BY_LEVEL.find((e) => e.level <= wanted) || STATS_BY_LEVEL[STATS_BY_LEVEL.length - 1];
  return entry.roles[role];
}

/**
 * The stats a new job of the plan starts with: its role's at the fight level. A copy, so a change
 * to the stats of one job leaves the others alone.
 */
export function defaultStats(job: Pick<IJob, "name" | "role">, level: number): IJobStats {
  return { ...roleStats(job.role, level) };
}

type NumberStat = Exclude<keyof IJobStats, "gear">;

/**
 * The role's defaults the stored numbers came from: those of the level that has the most of them,
 * the higher one of two alike. None when no number is a default. Weapon damage does not count: it
 * is the same for every role of a level, and level 90's is also what the defaults had before they
 * were kept by level, so it says nothing about where the others came from.
 */
function sourceDefaults(stored: IJobStats, role: Role): IJobStats | undefined {
  let source: IJobStats | undefined;
  let most = 0;
  // from the highest level down
  for (const { roles } of STATS_BY_LEVEL) {
    const defaults = roles[role];
    const matches = (Object.keys(defaults) as NumberStat[])
      .filter((key) => key !== "weaponDamage" && stored[key] === defaults[key]).length;
    if (matches > most) {
      most = matches;
      source = defaults;
    }
  }
  return source;
}

/**
 * A copy of a job's stats in which each number that is still the role's default is the default of
 * this level. A job's stats are always written together at one level, so a number is a default
 * when it is the one of the level the others came from: a weapon damage typed into the defaults
 * of level 100 stays, also when it is another level's. Every stat is looked at by itself: HP from
 * a log stays while the others follow. The stats of a gear set are the player's own, all of them.
 */
export function statsAtLevel(stored: IJobStats, role: Role, level: number): IJobStats {
  const stats: IJobStats = { ...stored };
  const wanted = roleStats(role, level);
  const source = !stored.gear && wanted && sourceDefaults(stored, role);
  if (!source) {
    return stats;
  }
  for (const key of Object.keys(source) as NumberStat[]) {
    if (stored[key] === source[key]) {
      stats[key] = wanted[key];
    }
  }
  return stats;
}
