import { aoe, boss, damage, hp, job, jobs, play } from "../../tests/testFunctions";
import { MitigationsResult, Warning } from "../Defensives/types";
import { calculateMitigationForAllAttacks } from "../Defensives/functions";
import { hardestHit, isUnderHalf, matchesFilter, planHealth } from "./PlanHealth";

afterEach(() => {
  localStorage.clear();
});

describe("plan health", () => {
  const plan = () =>
    play(
      job("WAR", hp(100000)),
      job("WHM", hp(60000)),
      job("SCH", hp(160000)),
      // WAR keeps 4%, WHM dies, SCH keeps 40%
      boss("5:40", "Raidwide", damage(96000), aoe),
      // Rampart (90 s) fits 4 times from the pull to 5:40: used once is under half
      jobs.WAR("0:10", "Rampart")
    );

  it("counts the deaths, close calls and wasted uses of the warnings", () => {
    const p = plan();
    const results = calculateMitigationForAllAttacks(p.holders);
    const warnings = p.warnings(0.1);
    const health = planHealth(p.holders, results, [...warnings, { id: "w", message: "", type: "wasted" }]);

    expect(health.deaths).toBe(1);
    expect(health.closeCalls).toBe(1);
    expect(health.wasted).toBe(1);
  });

  it("counts the abilities used under half as often as they could be", () => {
    const p = plan();
    const health = planHealth(p.holders, calculateMitigationForAllAttacks(p.holders), []);

    expect(health.underHalf).toBe(1);
  });

  it("finds the hit that leaves a player the least of max HP, a death first", () => {
    const p = plan();
    const hardest = hardestHit(calculateMitigationForAllAttacks(p.holders));

    expect(hardest).toEqual(expect.objectContaining({ attackId: p.attackId("Raidwide"), jobId: "WHM" }));
    expect(hardest.share).toBeLessThan(0);
  });

  it("has no hardest hit without HP numbers", () => {
    const p = play(job("WAR", hp(0)), boss("0:10", "Raidwide", damage(1000), aoe));

    expect(planHealth(p.holders, calculateMitigationForAllAttacks(p.holders), []).hardest).toBeUndefined();
  });

  it("picks the lowest share of HP, not the lowest HP", () => {
    const mitigation = (id: string, hpLeft: number, maxHp: number) =>
      ({ id, name: id, icon: "", mitigation: 0, shield: 0, absorb: 0, hpIncrease: 0, hpLeft, maxHp });
    const results = new Map<string, MitigationsResult>([
      ["a", { mitigations: [mitigation("WAR", 30000, 200000)], warnings: [] }],
      ["b", { mitigations: [mitigation("WHM", 9000, 60000), mitigation("SCH", 5000, 50000)], warnings: [] }],
    ]);

    expect(hardestHit(results)).toEqual(expect.objectContaining({ attackId: "b", jobId: "SCH", share: 0.1 }));
  });
});

describe("an ability used under half", () => {
  const use = (used: number, possible: number) => ({ abilityId: "a", jobId: "j", used, possible, drifted: [] });

  it("is one used less than half as often as it could be", () => {
    expect(isUnderHalf(use(1, 4))).toBe(true);
    expect(isUnderHalf(use(2, 5))).toBe(true);
    expect(isUnderHalf(use(2, 4))).toBe(false);
  });

  it("is not one the plan never uses", () => {
    expect(isUnderHalf(use(0, 10))).toBe(false);
  });
});

describe("a filter of the warnings", () => {
  const w = (type: Warning["type"]): Warning => ({ id: type, message: "", type });

  it("keeps the warnings of its kind; none keeps all", () => {
    const all = [w("death"), w("closeCall"), w("warning"), w("wasted")];

    expect(all.filter((x) => matchesFilter(x, "closeCall")).map((x) => x.id)).toEqual(["closeCall"]);
    expect(all.filter((x) => matchesFilter(x, null))).toHaveLength(4);
  });
});
