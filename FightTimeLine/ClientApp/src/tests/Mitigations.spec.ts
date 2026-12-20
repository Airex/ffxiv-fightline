import {
  jobs,
  boss,
  main,
  job,
  det,
  hp,
  aoe,
  play,
  target,
  wd,
  damage,
  physical,
  magical,
} from "./testFunctions";

describe("Mitigations", () => {
  it("should mitigate", async () => {
    const result = play(
      jobs.WAR("0:05", "Vengeance"),
      boss("0:10", "test", damage(120000))
    ).mitigate("test");

    expect(result.mitigations[0].mitigation).toBe(0.3);
  });

  it("WAR Nascent Flash on self must not mitigate", async () => {
    const result = play(
      jobs.WAR("0:08", "Nascent Flash"),
      boss("0:10", "test", damage(120000))
    ).mitigate("test");

    expect(result.mitigations[0].mitigation).toBe(0.0);
    expect(result.mitigations[0].shield).toBe(0.0);
  });

  it("DRK double Oblation", async () => {
    const result = play(
      boss("0:10", "test", damage(120000)),
      jobs.DRK("0:05", "Oblation"),
      jobs.DRK("0:07", "Oblation", target("WAR"))
    ).mitigate("test");

    // 0.1 from Oblation + 0.1 from Oblation on WAR
    expect(result.mitigations[0].mitigation).toBe(0.1);
    expect(result.mitigations[1].mitigation).toBe(0.1);
  });

  it("double Feint does not stack", async () => {
    const result = play(
      boss("0:10", "test", damage(120000), physical),
      jobs.MNK("0:05", "Feint"),
      jobs.DRG("0:06", "Feint")
    ).mitigate("test");

    expect(result.mitigations[0].mitigation).toBe(0.1);
    expect(result.mitigations[0].mitigation).toBe(0.1);
  });

  it("Feint 10 on physical", async () => {
    const result = play(
      boss("0:10", "test", damage(120000), physical),
      jobs.MNK("0:05", "Feint")
    ).mitigate("test");

    expect(result.mitigations[0].mitigation).toBe(0.1);
  });

  it("Feint 5 on magical", async () => {
    const result = play(
      boss("0:10", "test", damage(120000), magical),
      jobs.MNK("0:05", "Feint")
    ).mitigate("test");

    expect(result.mitigations[0].mitigation).toBe(0.05);
  });

  it("WAR Shake It Off with additional shield from defensive buffs", async () => {
    const result = play(
      jobs.WAR("0:01", "Thrill Of Battle"),
      jobs.WAR("0:02", "Vengeance"),
      jobs.WAR("0:03", "Bloodwhetting"),
      jobs.WAR("0:05", "Shake It Off"),
      boss("0:10", "test", damage(120000))
    ).mitigate("test");

    expect(result.mitigations[0].shield).toBe(0.21); // Base 15% + 2% per additional buff (3 buffs) = 21%
  });

  it("SCH Deployment Tactics spreads Adloquium shield to party members", async () => {
    const partyMemberCount = 4; // Including the SCH, there are 4 party members

    const result = play(
      // Create a party with 4 members, including the SCH
      job("SCH", wd(100), main(2300), det(2300)), // SCH with 100 WD, 2300 main stat, 2300 det
      job("WAR"),
      job("DRG"),
      job("WHM"),
      jobs.SCH("0:05", "Adloquium"), // SCH casts Adloquium on himself
      jobs.SCH("0:07", "Deployment Tactics"), // SCH casts Deployment Tactics
      // You may need to adjust the codebase to simulate the Adloquium shield spreading to party members if it's not supported yet
      boss("0:10", "test", damage(120000), aoe) // Boss attacks
    ).mitigate("test"); // Check mitigation on the boss attack named "test"

    // Check if each party member received the Adloquium shield
    for (let i = 0; i < partyMemberCount; i++) {
      expect(result.mitigations[i].shield).toBeGreaterThan(0);
    }
  });

  it("MNK Mantra increases SCH Adloquium shield value", async () => {
    const result = play(
      job("SCH", wd(100), main(2300), det(2300), hp(65042)), // SCH with 100 WD, 2300 main stat, 2300 det
      jobs.MNK("0:03", "Mantra"), // MNK uses Mantra
      jobs.SCH("0:05", "Adloquium"), // SCH casts Adloquium on himself
      boss("0:10", "test", damage(120000), aoe) // Boss attacks
    ).mitigate("test"); // Check mitigation on the boss attack named "test"

    expect(result.mitigations[0].shield).toBe(0.143); // the Adloquium shield, 0.13, * 1.1 (Mantra: +10% healing received)
  });

  it("WHM Temperance does not increase SCH Adloquium shield value", async () => {
    const result = play(
      job("SCH", wd(100), main(2300), det(2300), hp(65042)), // SCH with 100 WD, 2300 main stat, 2300 det
      job("WHM", hp(65042)),
      jobs.WHM("0:03", "Temperance"), // WHM uses Temperance
      jobs.SCH("0:05", "Adloquium", target("WHM")), // SCH casts Adloquium on himself
      boss("0:10", "test", damage(120000), aoe) // Boss attacks
    ).mitigate("test"); // Check mitigation on the boss attack named "test"

    expect(result.mitigations[0].name).toBe("SCH");
    expect(result.mitigations[1].name).toBe("WHM");
    expect(result.mitigations[0].shield).toBe(0);
    expect(result.mitigations[1].shield).toBe(0.13);
  });

  it("WAR Thrill Of Battle increases SCH Adloquium shield value on WAR only", async () => {
    const result = play(
      job("SCH", wd(100), main(2300), det(2300), hp(65042)), // SCH with 100 WD, 2300 main stat, 2300 det
      job("WAR", wd(100), main(2300), det(2300), hp(102637)), // DRK with 100 WD, 2300 main stat, 2300 det
      job("DRK", wd(100), main(2300), det(2300)), // DRK with 100 WD, 2300 main stat, 2300 det
      jobs.WAR("0:03", "Thrill of Battle"), // WAR uses Thrill Of Battle
      jobs.SCH("0:05", "Adloquium", target("WAR")), // SCH casts Adloquium on WAR
      boss("0:10", "test", damage(120000), aoe) // Boss attacks
    ).mitigate("test"); // Check mitigation on the boss attack named "test"

    expect(result.mitigations[0].name).toBe("SCH");
    expect(result.mitigations[0].shield).toBe(0);
    expect(result.mitigations[2].name).toBe("DRK");
    expect(result.mitigations[2].shield).toBe(0);
    expect(result.mitigations[1].name).toBe("WAR");
    expect(result.mitigations[1].shield).toBeGreaterThan(0.091);
    expect(result.mitigations[1].hpIncrease).toBe(0.2);
  });

  it("WAR Thrill Of Battle does not increases SCH Adloquium shield value if removed with Shake it off", async () => {
    const result = play(
      job("SCH", wd(100), main(2300), det(2300), hp(65042)), // SCH with 100 WD, 2300 main stat, 2300 det
      job("WAR", wd(100), main(2300), det(2300), hp(102637)), // DRK with 100 WD, 2300 main stat, 2300 det
      jobs.WAR("0:03", "Thrill of Battle"), // WAR uses Thrill Of Battle
      jobs.WAR("0:05", "Shake It Off"), // WAR uses Shake It Off
      jobs.SCH("0:07", "Adloquium", target("WAR")), // SCH casts Adloquium on WAR
      boss("0:10", "test", damage(120000), aoe) // Boss attacks
    ).mitigate("test"); // Check mitigation on the boss attack named "test"

    expect(result.mitigations[0].name).toBe("SCH");
    expect(result.mitigations[0].shield).toBe(0.17);
    expect(result.mitigations[1].name).toBe("WAR");
    // 0.17 from Shake It Off + 0.082 from Adloquium without the consumed Thrill of Battle bonus
    // (0.269 would be Adloquium still getting the 20% from it)
    expect(result.mitigations[1].shield).toBe(0.252);
    expect(result.mitigations[1].hpIncrease).toBe(0);
  });

  it("Adloquium shield value affected by Thrill of Battle and Mantra", async () => {
    // Adloquium shield without any buffs
    const baseShieldResult = play(
      job("SCH", wd(100), main(2300), det(2300)), // SCH with 100 WD, 2300 main stat, 2300 det
      job("WAR", wd(100), main(2300), det(2300)), // WAR with 100 WD, 2300 main stat, 2300 det
      jobs.SCH("0:05", "Adloquium", target("WAR")), // SCH casts Adloquium on WAR
      boss("0:10", "test", damage(120000)) // Boss attacks
    ).mitigate("test"); // Check mitigation on the boss attack named "test"

    const baseShield = baseShieldResult.mitigations[1].shield;

    // Adloquium shield with Thrill of Battle
    const thrillShieldResult = play(
      job("SCH", wd(100), main(2300), det(2300)), // SCH with 100 WD, 2300 main stat, 2300 det
      job("WAR", wd(100), main(2300), det(2300)), // WAR with 100 WD, 2300 main stat, 2300 det
      jobs.WAR("0:03", "Thrill of Battle"), // WAR uses Thrill Of Battle
      jobs.SCH("0:05", "Adloquium", target("WAR")), // SCH casts Adloquium on WAR
      boss("0:10", "test", damage(120000)) // Boss attacks
    ).mitigate("test"); // Check mitigation on the boss attack named "test"

    const thrillShield = thrillShieldResult.mitigations[1].shield;

    // Adloquium shield with Thrill of Battle and Mantra
    const mantraShieldResult = play(
      job("SCH", wd(100), main(2300), det(2300)), // SCH with 100 WD, 2300 main stat, 2300 det
      job("WAR", wd(100), main(2300), det(2300)), // WAR with 100 WD, 2300 main stat, 2300 det
      job("MNK", wd(100), main(2300), det(2300)), // MNK with 100 WD, 2300 main stat, 2300 det
      jobs.WAR("0:03", "Thrill of Battle"), // WAR uses Thrill Of Battle
      jobs.MNK("0:03", "Mantra"), // MNK uses Mantra
      jobs.SCH("0:05", "Adloquium", target("WAR")), // SCH casts Adloquium on WAR
      boss("0:10", "test", damage(120000)) // Boss attacks
    ).mitigate("test"); // Check mitigation on the boss attack named "test"

    const mantraShield = mantraShieldResult.mitigations[1].shield;

    expect(baseShield).toBeLessThan(thrillShield);
    expect(thrillShield).toBeLessThan(mantraShield);
  });
});

describe("Ability placement in availability zone", () => {
  it("System should use correct time to suggest ability when other ability used after", async () => {
    const result = play(
      job("WAR", wd(100), main(2300), det(2300)), // WAR with 100 WD, 2300 main stat, 2300 det
      jobs.WAR("03:17", "Bloodwhetting"), // WAR uses Thrill Of Battle
      boss("02:58", "test", damage(120000), aoe) // Boss attacks
    ).getGoodTimeForAbility("WAR", "Bloodwhetting", "test");

    expect(result).toBe("02:52");
  });

  it("System should use correct time to suggest ability", async () => {
    const result = play(
      job("WAR", wd(100), main(2300), det(2300)), // WAR with 100 WD, 2300 main stat, 2300 det
      boss("02:58", "test", damage(120000), aoe) // Boss attacks
    ).getGoodTimeForAbility("WAR", "Bloodwhetting", "test");

    expect(result).toBe("02:56");
  });

  it("System should use correct time to suggest ability when other ability used before", async () => {
    const result = play(
      job("WAR", wd(100), main(2300), det(2300)), // WAR with 100 WD, 2300 main stat, 2300 det
      jobs.WAR("02:32", "Bloodwhetting"), // WAR uses Thrill Of Battle
      boss("02:58", "test", damage(120000), aoe) // Boss attacks
    ).getGoodTimeForAbility("WAR", "Bloodwhetting", "test");

    expect(result).toBe("02:57");
  });
});

// Values from the official job guides, Patch 7.5 (na.finalfantasyxiv.com/jobguide): each of these
// abilities gives a second, shorter status, so its first 4 s mitigate more
describe("Stronger first window", () => {
  const on = (result: { mitigations: { id: string; mitigation: number }[] }, job: string) =>
    result.mitigations.find((m) => m.id === job).mitigation;
  // two mitigations multiply: 15% and 15% leave 0.85 × 0.85 of the damage
  const both = (a: number, b: number) => 1 - (1 - a) * (1 - b);

  it("Holy Sheltron: 15% for 8 s, and Knight's Resolve 15% more for the first 4 s", () => {
    const early = play(jobs.PLD("0:05", "Holy Sheltron"), boss("0:08", "test", damage(120000))).mitigate("test");
    const late = play(jobs.PLD("0:05", "Holy Sheltron"), boss("0:11", "test", damage(120000))).mitigate("test");

    expect(on(early, "PLD")).toBeCloseTo(both(0.15, 0.15));
    expect(on(late, "PLD")).toBeCloseTo(0.15);
  });

  it("Heart of Corundum: 15% for 8 s, and Clarity of Corundum 15% more for the first 4 s", () => {
    const early = play(jobs.GNB("0:05", "Heart of Corundum", target("WAR")), boss("0:08", "test", damage(120000))).mitigate("test");
    const late = play(jobs.GNB("0:05", "Heart of Corundum", target("WAR")), boss("0:11", "test", damage(120000))).mitigate("test");

    expect(on(early, "WAR")).toBeCloseTo(both(0.15, 0.15));
    expect(on(late, "WAR")).toBeCloseTo(0.15);
  });

  it("Bloodwhetting: 10% for 8 s, and Stem the Flow 10% more for the first 4 s", () => {
    const early = play(jobs.WAR("0:05", "Bloodwhetting"), boss("0:08", "test", damage(120000))).mitigate("test");
    const late = play(jobs.WAR("0:05", "Bloodwhetting"), boss("0:11", "test", damage(120000))).mitigate("test");

    expect(on(early, "WAR")).toBeCloseTo(both(0.1, 0.1));
    expect(on(late, "WAR")).toBeCloseTo(0.1);
  });

  it("Nascent Flash: Nascent Glint 10% for 8 s, and Stem the Flow 10% more for the first 4 s", () => {
    const early = play(jobs.WAR("0:05", "Nascent Flash", target("PLD")), boss("0:08", "test", damage(120000))).mitigate("test");
    const late = play(jobs.WAR("0:05", "Nascent Flash", target("PLD")), boss("0:11", "test", damage(120000))).mitigate("test");

    expect(on(early, "PLD")).toBeCloseTo(both(0.1, 0.1));
    expect(on(late, "PLD")).toBeCloseTo(0.1);
  });

  it("Intervention: 10% for 8 s and Knight's Resolve 10% for the first 4 s", () => {
    const early = play(jobs.PLD("0:05", "Intervention", target("WAR")), boss("0:08", "test", damage(120000))).mitigate("test");
    const late = play(jobs.PLD("0:05", "Intervention", target("WAR")), boss("0:11", "test", damage(120000))).mitigate("test");

    expect(on(early, "WAR")).toBeCloseTo(both(0.1, 0.1));
    expect(on(late, "WAR")).toBeCloseTo(0.1);
  });

  // "Increases damage reduction by an additional 10% if Rampart or Guardian are active": Intervention's
  // own 10%, not Knight's Resolve
  it("Intervention cast under the paladin's Rampart or Guardian: 20%, Knight's Resolve stays 10%", () => {
    for (const cd of ["Rampart", "Guardian"]) {
      const early = play(
        jobs.PLD("0:03", cd),
        jobs.PLD("0:05", "Intervention", target("WAR")),
        boss("0:08", "test", damage(120000))
      ).mitigate("test");
      const late = play(
        jobs.PLD("0:03", cd),
        jobs.PLD("0:05", "Intervention", target("WAR")),
        boss("0:11", "test", damage(120000))
      ).mitigate("test");

      expect(on(early, "WAR")).toBeCloseTo(both(0.2, 0.1));
      expect(on(late, "WAR")).toBeCloseTo(0.2);
    }
  });

  it("Intervention cast before Rampart: no bonus", () => {
    const result = play(
      jobs.PLD("0:05", "Intervention", target("WAR")),
      jobs.PLD("0:06", "Rampart"),
      boss("0:11", "test", damage(120000))
    ).mitigate("test");

    expect(on(result, "WAR")).toBeCloseTo(0.1);
  });
});
