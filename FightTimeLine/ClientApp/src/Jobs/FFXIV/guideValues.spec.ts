import { AbilityType, IJob, TimeOffset } from "../../core/Models";
import { Utils } from "../../core/Utils";
import { risingRhythmStacks } from "./DNC";
import { FFXIVJobRegistryService } from "../../services/jobregistry-ffxiv.service";
import { aoe, boss, damage, hp, job, jobs, play, target } from "../../tests/testFunctions";

// Values brought in line with the official job guides (Patch 7.5) where the plan's calculation
// can follow them.

const atLevel = (level: number): IJob[] => {
  const registry = new FFXIVJobRegistryService();
  registry.setLevel(level);
  return registry.getJobs();
};
const ability = (jobs: IJob[], jobName: string, name: string) => jobs.find((j) => j.name === jobName).abilities[name];

/** The shield on the Warrior at a raidwide at 0:10. */
const shieldOnWar = (...actions: Parameters<typeof play>) =>
  play(job("WAR", hp(100000)), job("SCH"), ...actions, boss("0:10", "test", damage(1), aoe))
    .mitigate("test")
    .mitigations.find((m) => m.id === "WAR").absorb;

describe("Concitation and Accession", () => {
  // "nullifies damage equaling 180% of the amount of HP restored", Cure Potency 200 and 240
  it("shield 180% of a heal of their potency, as Adloquium's Galvanize does of 300", () => {
    const adloquium = shieldOnWar(jobs.SCH("0:05", "Adloquium", target("WAR")));
    const concitation = shieldOnWar(jobs.SCH("0:05", "Concitation"));
    const accession = shieldOnWar(jobs.SCH("0:05", "Accession"));

    expect(adloquium).toBeGreaterThan(0);
    expect(concitation / adloquium).toBeCloseTo(200 / 300, 3);
    expect(accession / adloquium).toBeCloseTo(240 / 300, 3);
  });

  it("do not depend on the max HP of who they are on", () => {
    const small = play(job("WAR", hp(50000)), job("SCH"), jobs.SCH("0:05", "Concitation"), boss("0:10", "test", damage(1), aoe));
    const absorb = small.mitigate("test").mitigations.find((m) => m.id === "WAR").absorb;

    expect(absorb).toBeCloseTo(shieldOnWar(jobs.SCH("0:05", "Concitation")), 3);
  });
});

describe("Radiant Aegis", () => {
  it("is learnt at level 2 with one charge, and has two from Enhanced Radiant Aegis at level 88", () => {
    expect(ability(atLevel(87), "SMN", "Radiant Aegis").levelAcquired).toBe(2);
    expect(ability(atLevel(87), "SMN", "Radiant Aegis").charges).toBeUndefined();
    expect(ability(atLevel(88), "SMN", "Radiant Aegis").charges).toEqual({ initialCount: 2, count: 2, cooldown: 60 });
  });
});

describe("effects the plan does not have", () => {
  const all = atLevel(100);

  it("Soteria raises Kardion's heal only: its status has no effect", () => {
    expect(ability(all, "SGE", "Soteria").statuses.map((s) => [s.duration, s.effects])).toEqual([[15, undefined]]);
  });

  it("Liturgy of the Bell heals after the hits: no shield, and typed as a party heal", () => {
    const liturgy = ability(all, "WHM", "Liturgy of the Bell");

    expect(liturgy.statuses.map((s) => [s.duration, s.effects])).toEqual([[20, undefined]]);
    expect(liturgy.abilityType).toBe(AbilityType.PartyHealing);
  });
});

describe("Afflatus Solace and Afflatus Rapture", () => {
  it("are GCDs", () => {
    const all = atLevel(100);

    expect(ability(all, "WHM", "Afflatus Solace").gcd).toBe(true);
    expect(ability(all, "WHM", "Afflatus Rapture").gcd).toBe(true);
  });
});

describe("Tempera Grassa", () => {
  // "Removes Tempera Coat to create a barrier around self and all nearby party members"
  const absorbOnPct = (grassa: boolean, hitAt: TimeOffset) =>
    play(
      job("PCT", hp(100000)),
      jobs.PCT("0:01", "Tempera Coat"),
      ...(grassa ? [jobs.PCT("0:05", "Tempera Grassa")] : []),
      boss(hitAt, "hit", damage(1), aoe)
    )
      .mitigate("hit")
      .mitigations.find((m) => m.id === "PCT").absorb;

  it("leaves Tempera Coat's shield to a hit before it", () => {
    expect(absorbOnPct(true, "0:04")).toBeCloseTo(absorbOnPct(false, "0:04"), 3);
    expect(absorbOnPct(false, "0:04")).toBeCloseTo(20000, 0);
  });

  it("ends Tempera Coat's shield: a hit after it meets Tempera Grassa's shield only", () => {
    expect(absorbOnPct(false, "0:06")).toBeCloseTo(20000, 0);
    expect(absorbOnPct(true, "0:06")).toBeCloseTo(10000, 0);
  });
});

describe("Improvised Finish", () => {
  // a barrier by the stacks of Rising Rhythm, one for every 3 s of Improvisation, 4 at most:
  // 5%, 6%, 7%, 8% and 10% of max HP
  const shieldPercent = (heldFor: number) => {
    const at = (s: number) => Utils.formatTime(Utils.getDateFromOffset(s)) as TimeOffset;
    return (
      play(
        job("DNC", hp(100000)),
        jobs.DNC(at(10), "Improvisation"),
        jobs.DNC(at(10 + heldFor), "Improvised Finish"),
        boss(at(11 + heldFor), "hit", damage(1), aoe)
      )
        .mitigate("hit")
        .mitigations.find((m) => m.id === "DNC").absorb / 1000
    );
  };

  it.each([
    [0, 1, 5],
    [0, 2, 5],
    [1, 3, 6],
    [1, 5, 6],
    [2, 6, 7],
    [3, 9, 8],
    [4, 12, 10],
    [4, 14, 10],
  ])("with %i stacks (Improvisation held %i s) shields %i%% of max HP", (_stacks, heldFor, percent) => {
    expect(shieldPercent(heldFor)).toBeCloseTo(percent, 3);
  });

  it("counts the stacks one every 3 s, 4 at most", () => {
    expect([0, 2.9, 3, 5.9, 6, 9, 11.9, 12, 15].map(risingRhythmStacks)).toEqual([0, 0, 1, 1, 2, 3, 3, 4, 4]);
  });
});
