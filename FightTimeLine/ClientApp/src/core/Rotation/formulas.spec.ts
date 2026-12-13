import {
  criticalMultiplier, criticalRate, damageScale, determinationMultiplier, directHitRate, expectedHitFactor, gcdTime,
  mainStatMultiplier, speedForGcd, speedMultiplier, tenacityMultiplier, weaponMultiplier, withPotion,
} from "./formulas";
import { RawPotion, RotationStats } from "./model";

const potion = { percent: 10, max: 541 } as RawPotion;
const stats: RotationStats = { weaponDamage: 158, mainStat: 6470, determination: 2080, criticalHit: 3150, directHit: 420, speed: 420, tenacity: 1015 };
const tank = { role: "tank" as const, jobMod: 105, trait: 1, autoAttack: { potency: 90, delay: 2.96 }, pet: { mainStatOffset: -20, jobMod: 100 } };

describe("rotation formulas at level 100", () => {
  it("leaves a stat at its base without effect", () => {
    expect(criticalRate(420)).toBe(0.05);
    expect(criticalMultiplier(420)).toBe(1.4);
    expect(directHitRate(420)).toBe(0);
    expect(determinationMultiplier(440)).toBe(1);
    expect(tenacityMultiplier(420)).toBe(1);
    expect(speedMultiplier(420)).toBe(1);
  });

  it("counts sub stats in whole steps", () => {
    // 200 * (3150 - 420) / 2780 = 196.4: the fraction is dropped
    expect(criticalRate(3150)).toBeCloseTo(0.246, 10);
    expect(criticalMultiplier(3150)).toBeCloseTo(1.596, 10);
    expect(determinationMultiplier(2080)).toBeCloseTo(1.082, 10);
    expect(tenacityMultiplier(1015)).toBeCloseTo(1.023, 10);
    expect(directHitRate(1420)).toBeCloseTo(0.197, 10);
  });

  it("gives the global cooldown its speed tiers", () => {
    expect(gcdTime(2.5, 420)).toBe(2.5);
    expect(gcdTime(2.5, 837)).toBe(2.45);
    expect(gcdTime(2.5, 420, 10)).toBe(2.25);
    // a Monk's Greased Lightning, a Ninja's trait, a Samurai's Fuka
    expect(gcdTime(2.5, 420, 20)).toBe(2);
    expect(gcdTime(2.5, 420, 15)).toBe(2.12);
    expect(gcdTime(2.5, 420, 13)).toBe(2.17);
    expect(gcdTime(1.3, 420, 13)).toBe(1.13);
    expect(gcdTime(1.5, 420)).toBe(1.5);
  });

  it("finds the lowest speed for a global cooldown", () => {
    for (const [gcd, haste] of [[2.5, 0], [2.49, 0], [2.48, 0], [2.45, 0], [2.4, 0], [2.12, 15], [2.0, 20]]) {
      const speed = speedForGcd(gcd, haste);
      expect(speed, `${gcd} ${haste}`).not.toBeNull();
      expect(gcdTime(2.5, speed, haste), `${gcd} ${haste}`).toBe(gcd);
      // one point less does not give it, unless it is the lowest speed there is
      if (speed > 420) {
        expect(gcdTime(2.5, speed - 1, haste), `${gcd} ${haste}`).toBeGreaterThan(gcd);
      }
    }
    expect(speedForGcd(2.5)).toBe(420);
    // more than speed at its lowest gives, or a time between two hundredths that no speed gives
    expect(speedForGcd(2.51)).toBeNull();
    expect(speedForGcd(2.495)).toBeNull();
  });

  it("gives a tank less for its main stat than another role", () => {
    expect(mainStatMultiplier(440, "tank")).toBe(1);
    expect(mainStatMultiplier(6793, "tank")).toBeCloseTo(28.43, 10);
    expect(mainStatMultiplier(6793, "other")).toBeGreaterThan(mainStatMultiplier(6793, "tank"));
  });

  it("adds the job's modifier to the weapon", () => {
    expect(weaponMultiplier(158, 105)).toBeCloseTo(2.04, 10);
    expect(weaponMultiplier(158, 115)).toBeCloseTo(2.08, 10);
  });

  it("caps what a potion gives", () => {
    expect(withPotion(6470, potion)).toBe(7011);
    expect(withPotion(3000, potion)).toBe(3300);
    expect(withPotion(6470, undefined)).toBe(6470);
  });

  it("scales damage with the potion, the party bonus and the kind of hit", () => {
    const scale = damageScale(tank, stats, true, potion);
    // 300 potency of a tank at these stats: about 19,000 before critical hits
    expect(scale.action[0] * 300).toBeGreaterThan(18000);
    expect(scale.action[0] * 300).toBeLessThan(20500);
    expect(scale.action[1]).toBeGreaterThan(scale.action[0]);
    expect(scale.dot[0]).toBeCloseTo(scale.action[0], 10);
    expect(scale.pet[0]).toBeGreaterThan(0);
    const alone = damageScale(tank, stats, false, potion);
    expect(alone.action[0]).toBeLessThan(scale.action[0]);
    // a pet gets nothing from the party bonus
    expect(alone.pet[0]).toBe(scale.pet[0]);
    expect(damageScale({ ...tank, pet: undefined }, stats, true, potion).pet).toEqual([0, 0]);
  });

  it("averages critical and direct hits, with what buffs add", () => {
    const scale = damageScale(tank, stats, true, potion);
    expect(expectedHitFactor(scale)).toBeCloseTo(1 + 0.246 * 0.596, 10);
    expect(expectedHitFactor(scale, 0.1)).toBeCloseTo(1 + 0.346 * 0.596, 10);
    expect(expectedHitFactor(scale, 0, 0.2)).toBeCloseTo((1 + 0.246 * 0.596) * 1.05, 10);
    // a rate cannot pass 100%
    expect(expectedHitFactor(scale, 5, 5)).toBeCloseTo(1.596 * 1.25, 10);
  });
});
