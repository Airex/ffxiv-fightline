import { IJobStats, Role } from "../../core/Models";
import { defaultStats, statsAtLevel } from "./defaults";

const roles = [Role.Tank, Role.Healer, Role.Melee, Role.Range, Role.Caster];
const job = (role: Role) => ({ name: "", role });

describe("defaultStats", () => {
  it("has every stat the plan uses, for every role at every level; tenacity only for tanks", () => {
    for (const level of [100, 90, 80, 70]) {
      for (const role of roles) {
        const stats = defaultStats(job(role), level);
        for (const key of ["hp", "attackMagicPotency", "weaponDamage", "criticalHit", "determination", "directHit"] as const) {
          expect(stats[key], `${Role[role]} ${key} at ${level}`).toBeGreaterThan(0);
        }
        expect("tenacity" in stats, `${Role[role]} tenacity at ${level}`).toBe(role === Role.Tank);
      }
    }
  });

  it("gives the numbers of the level", () => {
    expect([100, 90, 80, 70].map((level) => defaultStats(job(Role.Tank), level).hp)).toEqual([325262, 116442, 45067, 25889]);
    expect([100, 90, 80, 70].map((level) => defaultStats(job(Role.Healer), level).hp)).toEqual([205237, 69513, 28984, 17185]);
  });

  it("uses level 70's below it, the level below for one between two, and 100's without one", () => {
    for (const role of roles) {
      const at = (level: number) => defaultStats(job(role), level);
      expect(at(50)).toEqual(at(70));
      expect(at(60)).toEqual(at(70));
      expect(at(95)).toEqual(at(90));
      expect(at(110)).toEqual(at(100));
      expect(at(undefined)).toEqual(at(100));
      expect(at(0)).toEqual(at(100));
    }
  });

  it("gives a copy each time, also for roles with the same numbers", () => {
    const melee = defaultStats(job(Role.Melee), 80);
    melee.hp = 1;

    expect(defaultStats(job(Role.Melee), 80).hp).toBe(32073);
    expect(defaultStats(job(Role.Range), 80).hp).toBe(32073);
  });

  it("gives nothing for a role it does not know", () => {
    expect(defaultStats(job(undefined), 100)).toEqual({});
  });
});

describe("statsAtLevel", () => {
  it("takes the defaults of any level to those of the level, and back", () => {
    for (const role of roles) {
      const at100 = defaultStats(job(role), 100);
      const at70 = statsAtLevel(at100, role, 70);
      expect(at70).toEqual(defaultStats(job(role), 70));
      expect(statsAtLevel(at70, role, 100)).toEqual(at100);
    }
  });

  it("leaves HP that was typed or is from a log, while the others follow", () => {
    const stored = { ...defaultStats(job(Role.Healer), 100), hp: 17000 };

    expect(statsAtLevel(stored, Role.Healer, 70)).toEqual({ ...defaultStats(job(Role.Healer), 70), hp: 17000 });
  });

  it("leaves one stat that was typed, while HP follows", () => {
    const stored = { ...defaultStats(job(Role.Tank), 100), determination: 3000 };

    expect(statsAtLevel(stored, Role.Tank, 90)).toEqual({ ...defaultStats(job(Role.Tank), 90), determination: 3000 });
  });

  it("takes a number for a default only of its own stat and role", () => {
    // 3548 is a healer's critical hit, 205237 a healer's HP
    const stored = { determination: 3548, hp: 205237 };

    expect(statsAtLevel(stored, Role.Healer, 70)).toEqual({ determination: 3548, hp: 17185 });
    expect(statsAtLevel(stored, Role.Tank, 70)).toEqual(stored);
  });

  it("changes nothing in the stats of a gear set, edited or not", () => {
    const gear = { page: "bis|war|current", set: 0, name: "2.50" };
    const given = { ...defaultStats(job(Role.Tank), 100), gear };
    const edited: IJobStats = { ...given, gear: { ...gear, edited: true } };

    expect(statsAtLevel(given, Role.Tank, 70)).toEqual(given);
    expect(statsAtLevel(edited, Role.Tank, 70)).toEqual(edited);
  });

  it("leaves the numbers the defaults had before they were kept by level, all of them", () => {
    const old: [Role, IJobStats][] = [
      [Role.Tank, { attackMagicPotency: 2900, weaponDamage: 126, criticalHit: 430, determination: 1806, tenacity: 615, directHit: 0, hp: 102637 }],
      [Role.Healer, { attackMagicPotency: 2945, weaponDamage: 126, criticalHit: 430, determination: 1620, directHit: 0, hp: 65042 }],
      [Role.Caster, { attackMagicPotency: 2945, weaponDamage: 126, criticalHit: 430, determination: 1382, directHit: 0, hp: 65042 }],
      [Role.Range, { attackMagicPotency: 2949, weaponDamage: 126, criticalHit: 430, determination: 1721, directHit: 0, hp: 71603 }],
      [Role.Melee, { attackMagicPotency: 2921, weaponDamage: 126, criticalHit: 430, determination: 1669, tenacity: 615, directHit: 0, hp: 71425 }],
    ];
    for (const [role, stats] of old) {
      for (const level of [100, 90, 70]) {
        expect(statsAtLevel(stats, role, level), `${Role[role]} at ${level}`).toEqual(stats);
      }
    }
  });

  it("leaves a weapon damage that was typed, also when it is another level's default", () => {
    const stored = { ...defaultStats(job(Role.Tank), 100), weaponDamage: 126 };

    expect(statsAtLevel(stored, Role.Tank, 100)).toEqual(stored);
    expect(statsAtLevel(stored, Role.Tank, 70)).toEqual({ ...defaultStats(job(Role.Tank), 70), weaponDamage: 126 });
  });

  it("lets HP follow when it is the only default left", () => {
    const stored = { attackMagicPotency: 1, weaponDamage: 2, criticalHit: 3, determination: 4, directHit: 5, hp: 205237 };

    expect(statsAtLevel(stored, Role.Healer, 70)).toEqual({ ...stored, hp: 17185 });
  });

  it("takes the numbers for those of the level most of them are from, the higher of two alike", () => {
    const at100 = defaultStats(job(Role.Tank), 100);
    const at90 = defaultStats(job(Role.Tank), 90);

    // one number of level 90 among those of 100, as if it was typed
    expect(statsAtLevel({ ...at100, determination: at90.determination }, Role.Tank, 70))
      .toEqual({ ...defaultStats(job(Role.Tank), 70), determination: at90.determination });
    expect(statsAtLevel({ hp: at100.hp, determination: at90.determination }, Role.Tank, 70))
      .toEqual({ hp: 25889, determination: at90.determination });
  });

  it("does not follow by the weapon damage alone", () => {
    expect(statsAtLevel({ weaponDamage: 158, hp: 1 }, Role.Tank, 70)).toEqual({ weaponDamage: 158, hp: 1 });
  });

  it("leaves a stat that is not set unset, and one the role has no default of as it is", () => {
    expect(statsAtLevel({}, Role.Tank, 70)).toEqual({});
    expect(statsAtLevel({ hp: 226688, tenacity: 676 }, Role.Melee, 70)).toEqual({ hp: 18866, tenacity: 676 });
  });

  it("gives a copy and leaves the stored stats alone", () => {
    const stored = defaultStats(job(Role.Melee), 100);
    const same = statsAtLevel(stored, Role.Melee, 100);
    const before = { ...stored };

    same.hp = 1;
    statsAtLevel(stored, Role.Melee, 70).hp = 1;

    expect(stored).toEqual(before);
  });
});
