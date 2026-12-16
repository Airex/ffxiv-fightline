import { aoe, boss, crit as critStat, critical, damage, job, jobs, play, target } from "../../tests/testFunctions";
import { critMultiplier, guaranteedCriticalBy } from "./critical";

type Played = ReturnType<typeof play>;

const absorbOf = (played: Played, who: string) =>
  played.mitigate("test").mitigations.find((m) => m.id === who).absorb;

/** Healers with the base Critical Hit of level 100: their critical heals are 1.4 times a normal one. */
const baseCrit = [job("SCH", critStat(430)), job("SGE", critStat(430))];

/** The absorb on each job at a hit at 0:30, with the same party in every case. */
const shieldAt = (who: string, ...actions: Parameters<typeof play>) =>
  absorbOf(
    play(
      jobs.WAR("9:00", "Rampart"),
      jobs.DRG("9:00", "Feint"),
      ...baseCrit,
      ...actions,
      boss("0:30", "test", damage(120000), aoe)
    ),
    who
  );

describe("the multiplier of a critical heal", () => {
  it("is 1.4 at the level's base sub stat", () => {
    expect(critMultiplier({ criticalHit: 430 }, 100)).toBe(1.4);
    expect(critMultiplier({ criticalHit: 400 }, 90)).toBe(1.4);
  });

  it("grows with Critical Hit above the base", () => {
    // floor(200 x (2500 - 430) / 2780 + 1400) / 1000
    expect(critMultiplier({ criticalHit: 2500 }, 100)).toBe(1.548);
  });

  // stats never set, or saved before the stat was used
  it("counts a Critical Hit of 0 or none as the base", () => {
    expect(critMultiplier({ criticalHit: 0 }, 100)).toBe(1.4);
    expect(critMultiplier({}, 100)).toBe(1.4);
    expect(critMultiplier(undefined, 100)).toBe(1.4);
  });
});

describe("a critical Adloquium", () => {
  const plain = () => shieldAt("WAR", jobs.SCH("0:05", "Adloquium", target("WAR")));

  it("gives Galvanize and Catalyze, each 180% of the bigger heal", () => {
    const crit = shieldAt("WAR", jobs.SCH("0:05", "Adloquium", target("WAR"), critical));

    expect(plain()).toBeGreaterThan(0);
    expect(crit / plain()).toBeCloseTo(2 * 1.4, 2);
  });

  it("is bigger for a healer with more Critical Hit", () => {
    const crit = shieldAt(
      "WAR",
      job("SCH", critStat(2500)),
      jobs.SCH("0:05", "Adloquium", target("WAR"), critical)
    );

    expect(crit / plain()).toBeCloseTo(2 * 1.548, 2);
  });

  it("does the same for Manifestation, Seraphism's Adloquium", () => {
    const base = shieldAt("WAR", jobs.SCH("0:05", "Manifestation", target("WAR")));
    const crit = shieldAt("WAR", jobs.SCH("0:05", "Manifestation", target("WAR"), critical));

    expect(crit / base).toBeCloseTo(2 * 1.4, 2);
  });

  // Deployment Tactics extends Galvanize only (Patch 7.5 job guide)
  it("spread by Deployment Tactics gives the party the bigger Galvanize, and Catalyze to its target only", () => {
    const spread = (...settings: Parameters<typeof jobs.SCH>[2][]) =>
      play(
        jobs.WAR("9:00", "Rampart"),
        ...baseCrit,
        jobs.SCH("0:05", "Adloquium", ...settings),
        jobs.SCH("0:07", "Deployment Tactics"),
        boss("0:30", "test", damage(120000), aoe)
      );
    const base = spread();
    const crit = spread(critical);

    expect(absorbOf(crit, "WAR") / absorbOf(base, "WAR")).toBeCloseTo(1.4, 2);
    expect(absorbOf(crit, "SCH") / absorbOf(base, "SCH")).toBeCloseTo(2 * 1.4, 2);
  });
});

describe("Recitation", () => {
  const plain = () => shieldAt("WAR", jobs.SCH("0:05", "Adloquium", target("WAR")));

  it("makes the next Adloquium critical, whatever its setting", () => {
    const recited = shieldAt(
      "WAR",
      jobs.SCH("0:03", "Recitation"),
      jobs.SCH("0:05", "Adloquium", target("WAR"))
    );

    expect(recited / plain()).toBeCloseTo(2 * 1.4, 2);
  });

  it("is spent on the first of its abilities: a second Adloquium is not critical", () => {
    const played = play(
      jobs.WAR("9:00", "Rampart"),
      jobs.DRG("9:00", "Feint"),
      jobs.SCH("0:03", "Recitation"),
      jobs.SCH("0:05", "Adloquium", target("WAR")),
      jobs.SCH("0:08", "Adloquium", target("DRG")),
      boss("0:30", "test", damage(120000), aoe)
    );
    const [first, second] = played.holders.itemUsages
      .getAll()
      .filter((u) => u.ability.ability.name === "Adloquium")
      .sort((a, b) => a.startAsNumber - b.startAsNumber);

    expect(guaranteedCriticalBy(played.holders, first)?.ability.ability.name).toBe("Recitation");
    expect(guaranteedCriticalBy(played.holders, second)).toBeUndefined();
    expect(absorbOf(played, "DRG")).toBeCloseTo(shieldAt("DRG", jobs.SCH("0:08", "Adloquium", target("DRG"))), 0);
  });

  it("is spent on Indomitability as well", () => {
    const after = shieldAt(
      "WAR",
      jobs.SCH("0:03", "Recitation"),
      jobs.SCH("0:04", "Indomitability"),
      jobs.SCH("0:05", "Adloquium", target("WAR"))
    );

    expect(after).toBeCloseTo(plain(), 0);
  });

  it("does nothing for an Adloquium after it ends", () => {
    const late = shieldAt(
      "WAR",
      jobs.SCH("0:03", "Recitation"),
      jobs.SCH("0:20", "Adloquium", target("WAR"))
    );
    const lateAlone = shieldAt("WAR", jobs.SCH("0:20", "Adloquium", target("WAR")));

    expect(late).toBeCloseTo(lateAlone, 0);
  });

  // it no longer raises every heal by 20%: that stood for the crit
  it("does not change a shield it does not make critical", () => {
    const base = shieldAt("WAR", jobs.SCH("0:05", "Concitation"));
    const recitedFirst = shieldAt(
      "WAR",
      jobs.SCH("0:02", "Recitation"),
      jobs.SCH("0:03", "Indomitability"),
      jobs.SCH("0:05", "Concitation")
    );

    expect(recitedFirst).toBeCloseTo(base, 0);
  });
});

describe("a critical Eukrasian Diagnosis", () => {
  it("is put on its target", () => {
    expect(shieldAt("WAR", jobs.SGE("0:05", "Eukrasian Diagnosis", target("WAR")))).toBeGreaterThan(0);
    expect(shieldAt("SGE", jobs.SGE("0:05", "Eukrasian Diagnosis", target("WAR")))).toBe(0);
  });

  it("gives a bigger shield plus Differential Diagnosis, each 180% of the heal", () => {
    const base = shieldAt("WAR", jobs.SGE("0:05", "Eukrasian Diagnosis", target("WAR")));
    const crit = shieldAt("WAR", jobs.SGE("0:05", "Eukrasian Diagnosis", target("WAR"), critical));

    expect(crit / base).toBeCloseTo(2 * 1.4, 2);
  });

  // Recitation is the Scholar's: it does nothing for the Sage
  it("is not made critical by a Scholar's Recitation", () => {
    const base = shieldAt("WAR", jobs.SGE("0:05", "Eukrasian Diagnosis", target("WAR")));
    const withRecitation = shieldAt(
      "WAR",
      jobs.SCH("0:03", "Recitation"),
      jobs.SGE("0:05", "Eukrasian Diagnosis", target("WAR"))
    );

    expect(withRecitation).toBeCloseTo(base, 0);
  });
});
