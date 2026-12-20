import Effects from "../../src/core/Defensives/effects";
import { AbilityType, IAbility, IJob, Role } from "../../src/core/Models";
import { abilityFacts, referenceAbilities, referenceJobs } from "./ours";

const ability = (over: Partial<IAbility>): IAbility => ({
  name: "Test",
  cooldown: 60,
  abilityType: AbilityType.PartyDefense,
  levelAcquired: 50,
  ...over,
});

describe("our abilities", () => {
  it("are those the help's reference lists: none past level 100, none lost by then", () => {
    const job: IJob = {
      name: "TST",
      role: Role.Healer,
      abilities: {
        a: ability({ name: "Early", levelAcquired: 10 }),
        b: ability({ name: "Lost", levelAcquired: 10, levelRemoved: 82 }),
        c: ability({ name: "Later", levelAcquired: 101 }),
        d: ability({ name: "At 100", levelAcquired: 100 }),
        e: ability({ name: "Lost after 100", levelAcquired: 10, levelRemoved: 101 }),
      },
    };

    expect(referenceAbilities(job).map((a) => a.name)).toEqual(["Early", "Lost after 100", "At 100"]);
  });

  it("give their level, recast of a charge, charges and the values of each status", () => {
    const facts = abilityFacts(
      ability({
        name: "Test",
        translation: { en: "Test", de: "Probe", fr: "Essai", ja: "テスト", cn: "测试" },
        cooldown: 120,
        charges: { count: 2, cooldown: 30 },
        potency: 100,
        source: "https://example.org",
        statuses: [
          {
            duration: 15,
            potency: 400,
            effects: [
              Effects.mitigation.solo(10),
              Effects.shield.party(15),
              Effects.shieldFromHeal.solo(100),
              Effects.healingIncrease.party(10),
              Effects.incomingHealingIncrease.solo(20),
              Effects.hpIncrease.self(20),
              Effects.delay(2),
            ],
          },
          { duration: 0, effects: [] },
        ],
      })
    );

    expect(facts).toEqual({
      name: "Test",
      translation: { de: "Probe", fr: "Essai", ja: "テスト" },
      level: 50,
      recast: 30,
      charges: 2,
      gcd: false,
      potency: 100,
      source: "https://example.org",
      statuses: [
        {
          duration: 15,
          potency: 400,
          percents: [
            { what: "mitigation", value: 10 },
            { what: "shield", value: 15 },
            { what: "shield from a heal", value: 100 },
            { what: "healing increase", value: 10 },
            { what: "incoming healing increase", value: 20 },
            { what: "HP increase", value: 20 },
          ],
        },
        { duration: undefined, potency: undefined, percents: [] },
      ],
    });
  });

  it("mark an invulnerability, and only one", () => {
    expect(abilityFacts(ability({ invuln: true })).invuln).toBe(true);
    expect("invuln" in abilityFacts(ability({}))).toBe(false);
  });

  it("give one charge and the cooldown without charges, and mark a GCD", () => {
    const facts = abilityFacts(ability({ cooldown: 90, gcd: true, levelAcquired: undefined }));

    expect([facts.recast, facts.charges, facts.gcd, facts.level]).toEqual([90, 1, true, 1]);
  });

  it("are built from the app's jobs at level 100, traits applied", () => {
    const war = referenceJobs().find((j) => j.name === "WAR");
    const names = referenceAbilities(war).map((a) => a.name);

    expect(names).toContain("Damnation");
    expect(names).not.toContain("Vengeance");
    // an item, not an action of the job guide
    expect(names).not.toContain("Medicine");
    const rampart = abilityFacts(war.abilities["Rampart"]);
    // Enhanced Rampart (level 94) applied
    expect(rampart.statuses[0].percents).toEqual([
      { what: "mitigation", value: 20 },
      { what: "incoming healing increase", value: 15 },
    ]);
  });
});
