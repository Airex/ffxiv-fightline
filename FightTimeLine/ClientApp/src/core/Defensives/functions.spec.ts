import {
  boss,
  createController,
  createHolders,
  damage,
  aoe,
  jobs,
  play,
  target,
} from "../../tests/testFunctions";
import { DamageType, IBossAbility } from "../Models";
import { Utils } from "../Utils";
import { AbilityMap } from "../Maps";
import {
  calculateAvailDefsForAttack,
  getAvailabilitiesForAbility,
  getAvailableRangesForAbility,
  isLevelInRange,
} from "./functions";

type Result = ReturnType<ReturnType<typeof play>["mitigate"]>;

const of = (result: Result, job: string) =>
  result.mitigations.find((m) => m.id === job);

const hasDuplicateWarning = (result: Result) =>
  result.warnings.some((w) => /duplicate/i.test(w.message));

afterEach(() => {
  localStorage.clear();
});

describe("duplicate mitigation", () => {
  it("counts the same self ability used by two players on themselves", () => {
    const result = play(
      jobs.WAR("0:05", "Rampart"),
      jobs.PLD("0:05", "Rampart"),
      boss("0:10", "test", damage(120000))
    ).mitigate("test");

    expect(of(result, "WAR").mitigation).toBe(0.2);
    expect(of(result, "PLD").mitigation).toBe(0.2);
    expect(hasDuplicateWarning(result)).toBe(false);
  });

  it("still does not stack a party-wide ability used by two players", () => {
    const result = play(
      jobs.WAR("0:05", "Reprisal"),
      jobs.PLD("0:06", "Reprisal"),
      boss("0:10", "test", damage(120000), aoe)
    ).mitigate("test");

    expect(of(result, "WAR").mitigation).toBe(0.1);
    expect(of(result, "PLD").mitigation).toBe(0.1);
    expect(hasDuplicateWarning(result)).toBe(true);
  });

  it("does not stack the same ability used on one player with and without an explicit target", () => {
    const result = play(
      jobs.DRK("0:05", "Oblation"),
      jobs.DRK("0:07", "Oblation", target("DRK")),
      boss("0:10", "test", damage(120000))
    ).mitigate("test");

    expect(of(result, "DRK").mitigation).toBe(0.1);
    expect(hasDuplicateWarning(result)).toBe(true);
  });
});

describe("max HP increase", () => {
  it("is the value of the buff for a single buff", () => {
    const result = play(
      jobs.GNB("0:05", "Great Nebula"),
      boss("0:10", "test", damage(120000))
    ).mitigate("test");

    expect(of(result, "GNB").hpIncrease).toBe(0.2);
  });

  it("compounds for two buffs on the same player", () => {
    const result = play(
      jobs.GNB("0:05", "Great Nebula"),
      jobs.SCH("0:06", "Protraction", target("GNB")),
      boss("0:10", "test", damage(120000))
    ).mitigate("test");

    // 1.2 * 1.1 = 1.32
    expect(of(result, "GNB").hpIncrease).toBe(0.32);
    expect(of(result, "SCH").hpIncrease).toBe(0);
  });
});

describe("shields and mitigation defined in the job data", () => {
  it("gives PLD Guardian its barrier along with the mitigation", () => {
    const result = play(
      jobs.PLD("0:05", "Guardian"),
      boss("0:10", "test", damage(120000))
    ).mitigate("test");

    expect(of(result, "PLD").mitigation).toBe(0.4);
    expect(of(result, "PLD").shield).toBeGreaterThan(0);
  });

  it("gives WHM Divine Caress its barrier", () => {
    const result = play(
      jobs.WHM("0:05", "Divine Caress"),
      boss("0:10", "test", damage(120000), aoe)
    ).mitigate("test");

    expect(of(result, "WHM").shield).toBeGreaterThan(0);
  });

  it("counts the mitigation of WHM Plenary Indulgence", () => {
    const result = play(
      jobs.WHM("0:05", "Plenary Indulgence"),
      boss("0:10", "test", damage(120000), aoe)
    ).mitigate("test");

    expect(of(result, "WHM").mitigation).toBe(0.1);
  });

  it("counts both the mitigation and the barrier of SGE Holos", () => {
    const result = play(
      jobs.SGE("0:05", "Holos"),
      boss("0:10", "test", damage(120000), aoe)
    ).mitigate("test");

    expect(of(result, "SGE").mitigation).toBe(0.1);
    expect(of(result, "SGE").shield).toBeGreaterThan(0);
  });
});

describe("healing buffs and shields from heals", () => {
  const adloquiumOn = (who: string, ...buffs: Parameters<typeof play>) =>
    of(
      play(
        // every case has the same party, so the shields compare
        jobs.WAR("9:00", "Rampart"),
        jobs.DRK("9:00", "Rampart"),
        ...buffs,
        jobs.SCH("0:05", "Adloquium", target(who)),
        boss("0:10", "test", damage(120000), aoe)
      ).mitigate("test"),
      who
    ).shield;

  it("applies a buff on the healer to a shield put on somebody else", () => {
    const base = adloquiumOn("WAR");
    const buffed = adloquiumOn("WAR", jobs.SCH("0:03", "Recitation"));

    expect(base).toBeGreaterThan(0);
    expect(buffed / base).toBeCloseTo(1.2, 1);
  });

  it("applies a buff to healing received only to the player who has it", () => {
    const base = adloquiumOn("DRK");
    const withThrillOnWar = adloquiumOn("DRK", jobs.WAR("0:03", "Thrill of Battle"));

    expect(withThrillOnWar).toBe(base);
  });

  it("applies SCH Protraction to shields on its target only", () => {
    const protractionOnWar = jobs.SCH("0:03", "Protraction", target("WAR"));

    const baseWar = adloquiumOn("WAR");
    const baseDrk = adloquiumOn("DRK");

    expect(adloquiumOn("WAR", protractionOnWar) / baseWar).toBeCloseTo(1.1, 1);
    expect(adloquiumOn("DRK", protractionOnWar)).toBe(baseDrk);
  });

  it("applies SGE Physis II to shields other healers put on the party", () => {
    const base = adloquiumOn("WAR", jobs.SGE("9:00", "Holos"));
    const withPhysis = adloquiumOn("WAR", jobs.SGE("0:03", "Physis II"));

    expect(withPhysis / base).toBeCloseTo(1.1, 1);
  });

  describe("Thrill of Battle dispelled by Shake It Off", () => {
    // Shake It Off puts its own barrier on WAR, so compare the absorb
    // of two plans that differ only in when Adloquium was cast
    const absorbOnWar = (...actions: Parameters<typeof play>) =>
      of(
        play(
          jobs.WAR("0:01", "Thrill of Battle"),
          ...actions,
          boss("0:10", "test", damage(120000), aoe)
        ).mitigate("test"),
        "WAR"
      ).absorb;
    const adloquium = jobs.SCH("0:05", "Adloquium", target("WAR"));

    it("keeps its bonus on a shield cast before the dispel", () => {
      const castBefore = absorbOnWar(adloquium, jobs.WAR("0:07", "Shake It Off"));
      const castAfter = absorbOnWar(jobs.WAR("0:03", "Shake It Off"), adloquium);
      const adloquiumAlone = of(
        play(adloquium, jobs.WAR("9:00", "Rampart"), boss("0:10", "test", damage(120000), aoe))
          .mitigate("test"),
        "WAR"
      ).absorb;

      expect(adloquiumAlone).toBeGreaterThan(0);
      expect(castBefore - castAfter).toBeCloseTo(adloquiumAlone * 0.2, 0);
    });
  });
});

describe("isLevelInRange", () => {
  it.each([
    // [levelAcquired, levelRemoved], level, expected
    [[38, 92], 100, false],
    [[38, 92], 92, false],
    [[38, 92], 91, true],
    [[38, 92], 38, true],
    [[38, 92], 20, false],
    [[38, undefined], 100, true],
    [[38, undefined], 20, false],
    [[undefined, 92], 50, true],
    [[undefined, 92], 100, false],
    [[undefined, undefined], 1, true],
  ] as [[number?, number?], number, boolean][])(
    "%j at level %i is %s",
    (range, level, expected) => {
      expect(isLevelInRange(range, level)).toBe(expected);
    }
  );

  it("treats a missing range as always valid", () => {
    expect(isLevelInRange(undefined, 50)).toBe(true);
  });
});

describe("availability of abilities with charges", () => {
  function createFightLine(job = "DRK", name = "Oblation") {
    localStorage.setItem("lang", "en");
    const holders = createHolders();
    const controller = createController(holders);
    controller.addJob(job, job);
    const oblation = holders.abilities.getByParentAndAbility(job, name);
    const use = (seconds: number) =>
      controller.addClassAbility(
        "",
        oblation,
        Utils.getDateFromOffset(seconds),
        false
      );
    const addAttack = (seconds: number) => {
      controller.addBossAttack("", {
        offset: Utils.formatTime(Utils.getDateFromOffset(seconds)),
        type: DamageType.Physical,
        name: "attack" + seconds,
      } as IBossAbility);
      return holders.bossAttacks.getByName("attack" + seconds)[0];
    };
    const listedFor = (attackId: string, movedId?: string) =>
      calculateAvailDefsForAttack(holders, attackId, movedId).defs.some((d) =>
        d.abilities.some((a) => a.ability.name === "Oblation")
      );
    return { holders, oblation, use, addAttack, listedFor };
  }

  it("has charges in the job data", () => {
    const { oblation } = createFightLine();
    expect(oblation.ability.charges.count).toBe(2);
  });

  it("lists an unused ability as available for an attack", () => {
    const fightLine = createFightLine();
    const attack = fightLine.addAttack(60);

    expect(getAvailableRangesForAbility(fightLine.holders)(fightLine.oblation)).toBeUndefined();
    expect(fightLine.listedFor(attack.id)).toBe(true);
  });

  it("does not list it while no charge is left, and lists it again afterwards", () => {
    const fightLine = createFightLine();
    const recharge = fightLine.oblation.ability.charges.cooldown;
    fightLine.use(30);
    fightLine.use(40);
    // both charges are gone from 0:40 until the first one is back at 0:30 + recharge
    const during = fightLine.addAttack(30 + recharge - 5);
    const after = fightLine.addAttack(30 + recharge + 30);

    expect(fightLine.listedFor(during.id)).toBe(false);
    expect(fightLine.listedFor(after.id)).toBe(true);
  });

  it("turns the ranges without a charge into the ranges with one", () => {
    const fightLine = createFightLine();
    const recharge = fightLine.oblation.ability.charges.cooldown;
    fightLine.use(30);
    fightLine.use(40);

    const noCharge = getAvailabilitiesForAbility(fightLine.holders)(fightLine.oblation);
    expect(noCharge.map((r) => r.data.available)).toEqual([false]);

    const ranges = getAvailableRangesForAbility(fightLine.holders)(fightLine.oblation);
    expect(ranges.every((r) => r.data.available)).toBe(true);
    // a use before 0:30 has to give its charge back by 0:40
    expect(ranges.map((r) => [Utils.formatTime(r.data.start), Utils.formatTime(r.data.end)])).toEqual([
      [Utils.formatTime(Utils.getDateFromOffset(-30)), Utils.formatTime(Utils.getDateFromOffset(40 - recharge))],
      [Utils.formatTime(Utils.getDateFromOffset(30 + recharge)), "30:00"],
    ]);
  });

  it("does not offer a time where one more use leaves a later use without a charge", () => {
    const fightLine = createFightLine();
    const recharge = fightLine.oblation.ability.charges.cooldown;
    fightLine.use(100);
    fightLine.use(105);

    // a use at 0:50 would still be recharging at 1:45: no charge for the use there
    const ranges = getAvailableRangesForAbility(fightLine.holders)(fightLine.oblation);
    expect(ranges.map((r) => [Utils.formatTime(r.data.start), Utils.formatTime(r.data.end)])).toEqual([
      [Utils.formatTime(Utils.getDateFromOffset(-30)), Utils.formatTime(Utils.getDateFromOffset(105 - recharge))],
      [Utils.formatTime(Utils.getDateFromOffset(100 + recharge)), "30:00"],
    ]);
  });

  // checks the ranges against placing one more use and counting the charges again
  function expectOfferedWhereChargesLast(job: string, name: string, uses: number[], from: number, until: number) {
    const withoutCharge = (seconds: number[]) => {
      const check = createFightLine(job, name);
      seconds.forEach(check.use);
      expect(check.holders.itemUsages.getAll().length).toBe(seconds.length);
      getAvailabilitiesForAbility(check.holders)(check.oblation);
      return check.holders.itemUsages
        .getAll()
        .filter((u) => (u as any).data.warning)
        .map((u) => u.offset)
        .sort()
        .join();
    };
    const fightLine = createFightLine(job, name);
    uses.forEach(fightLine.use);
    const ranges = getAvailableRangesForAbility(fightLine.holders)(fightLine.oblation);
    const offered = (seconds: number) => {
      const at = Utils.getDateFromOffset(seconds);
      return ranges.some((r) => r.data.start <= at && r.data.end >= at);
    };
    const before = withoutCharge(uses);
    // the same uses are without a charge, not just as many
    const keepsCharges = (seconds: number) => withoutCharge([...uses, seconds]) === before;

    for (let seconds = from; seconds <= until; seconds += 1) {
      expect([seconds, offered(seconds)]).toEqual([seconds, keepsCharges(seconds)]);
    }
  }

  it("offers every time that keeps all uses with a charge, and no other", () => {
    // the use at 3:50 has no charge to begin with
    expectOfferedWhereChargesLast("DRK", "Oblation", [0, 50, 75, 130, 200, 230, 245], -30, 400);
  });

  it("offers every time that keeps all uses with a charge for three charges", () => {
    expectOfferedWhereChargesLast("MCH", "Gauss Round", [0, 5, 10, 35, 50, 62, 70, 100, 130, 131, 132], 0, 250);
  });

  it("offers every time that keeps all uses with a charge when not all of them are ready at the start", () => {
    const ability = Object.getOwnPropertyDescriptor(AbilityMap.prototype, "ability").get;
    const spy = jest.spyOn(AbilityMap.prototype, "ability", "get").mockImplementation(function (this: AbilityMap) {
      const value = ability.call(this);
      return value.name === "Oblation" ? { ...value, charges: { count: 2, initialCount: 1, cooldown: 60 } } : value;
    });
    try {
      expectOfferedWhereChargesLast("DRK", "Oblation", [40, 70, 160, 170], -30, 300);
    } finally {
      spy.mockRestore();
    }
  });

  it("lets a use move into the time its own charge was missing from", () => {
    const fightLine = createFightLine();
    fightLine.use(30);
    fightLine.use(40);
    const attack = fightLine.addAttack(60);
    const moved = fightLine.holders.itemUsages
      .getByAbility(fightLine.oblation.id)
      .find((u) => u.startAsNumber === Utils.getDateFromOffset(40).valueOf());

    expect(fightLine.listedFor(attack.id)).toBe(false);
    expect(fightLine.listedFor(attack.id, moved.id)).toBe(true);
  });

  it("gives back a charge to a usage placed exactly when it returns", () => {
    const fightLine = createFightLine();
    const recharge = fightLine.oblation.ability.charges.cooldown;
    fightLine.use(0);
    fightLine.use(10);
    fightLine.use(recharge); // the first charge is back at this very moment
    fightLine.use(recharge + 10); // no charge left for this one

    getAvailabilitiesForAbility(fightLine.holders)(fightLine.oblation);

    const warnings = fightLine.holders.itemUsages
      .getAll()
      .sort((a, b) => a.startAsNumber - b.startAsNumber)
      .map((u) => !!(u as any).data.warning);
    expect(warnings).toEqual([false, false, false, true]);
  });
});
