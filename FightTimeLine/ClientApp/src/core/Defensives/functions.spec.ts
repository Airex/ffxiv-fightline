import {
  boss,
  createController,
  createHolders,
  damage,
  aoe,
  hp,
  hits,
  job,
  jobs,
  notHealed,
  play,
  shared,
  shieldsCarryOver,
  target,
  tb,
  untargetable,
} from "../../tests/testFunctions";
import { DamageType, IBossAbility } from "../Models";
import { Utils } from "../Utils";
import { AbilityMap } from "../Maps";
import {
  calculateAvailDefsForAttack,
  getAvailabilitiesForAbility,
  getAvailableRangesForAbility,
  isLevelInRange,
  usagesWithoutCharge,
  walkCharges,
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

describe("death", () => {
  const isDead = (result: Result, job: string) =>
    result.warnings.some((w) => w.type === "death" && w.jobId === job);

  // a raidwide hit on a WAR under SCH Protraction (+10% max HP) and WHM Divine Caress (barrier)
  const hit = (value: number) =>
    play(
      job("WAR", hp(100000)),
      jobs.SCH("0:05", "Protraction", target("WAR")),
      jobs.WHM("0:05", "Divine Caress"),
      boss("0:10", "test", damage(value), aoe)
    ).mitigate("test");

  it("adds the barrier to the buffed max HP without scaling it by the buff", () => {
    const war = of(hit(1), "WAR");
    expect(war.hpIncrease).toBe(0.1);
    expect(war.absorb).toBeGreaterThan(0);

    // the most damage the WAR survives: 110 000 HP plus the barrier, before mitigation
    const lethal = (100000 * 1.1 + war.absorb) / (1 - war.mitigation);

    expect(isDead(hit(Math.floor(lethal * 0.999)), "WAR")).toBe(false);
    expect(isDead(hit(Math.ceil(lethal * 1.001)), "WAR")).toBe(true);
  });

  it("splits shared damage between the tanks it hits", () => {
    const hit = (value: number) =>
      play(
        job("WAR", hp(60000)),
        job("PLD", hp(60000)),
        job("WHM", hp(1000)),
        boss("0:10", "test", damage(value), shared)
      ).mitigate("test");

    // 100 000 split in two is 50 000 for each tank (Tank Mastery is not modelled)
    expect(isDead(hit(100000), "WAR")).toBe(false);
    expect(isDead(hit(100000), "PLD")).toBe(false);
    expect(isDead(hit(130000), "WAR")).toBe(true);
    expect(hit(100000).mitigations.map((m) => m.id).sort()).toEqual(["PLD", "WAR"]);
  });

  it("gives no shield to a player without a barrier", () => {
    const result = play(
      job("WAR", hp(100)),
      boss("0:10", "test", damage(1), aoe)
    ).mitigate("test");

    expect(of(result, "WAR").shield).toBe(0);
    expect(of(result, "WAR").absorb).toBe(0);
  });
});

describe("shields carried over between hits", () => {
  // BLM Manaward: a barrier of 30% of max HP, 30 000 here, for 20 s
  const manaward = jobs.BLM("0:00", "Manaward");
  const blm = job("BLM", hp(100000));
  const absorbAt = (result: Result) => of(result, "BLM").absorb;

  it("counts every shield in full at every hit while the setting is off", () => {
    const plan = play(
      blm, manaward,
      boss("0:05", "first", damage(18000), aoe),
      boss("0:10", "second", damage(18000), aoe)
    );
    expect(absorbAt(plan.mitigate("first"))).toBe(30000);
    expect(absorbAt(plan.mitigate("second"))).toBe(30000);
  });

  it("leaves what the first of two raidwides 5 s apart did not take", () => {
    const plan = play(
      shieldsCarryOver, blm, manaward,
      boss("0:05", "first", damage(18000), aoe),
      boss("0:10", "second", damage(18000), aoe),
      boss("0:15", "third", damage(18000), aoe)
    );
    expect(absorbAt(plan.mitigate("first"))).toBe(30000);
    expect(absorbAt(plan.mitigate("second"))).toBe(12000);
    // drained by the second hit: gone before it runs out
    expect(absorbAt(plan.mitigate("third"))).toBe(0);
  });

  it("drains the shield that runs out first, first", () => {
    // SCH Succor: 10% of max HP for 30 s, so it outlasts Manaward
    const plan = play(
      shieldsCarryOver, blm, manaward,
      job("SCH", hp(100000)),
      jobs.SCH("0:00", "Succor"),
      boss("0:05", "first", damage(32000), aoe),
      boss("0:25", "after Manaward", damage(1), aoe)
    );
    expect(absorbAt(plan.mitigate("first"))).toBe(40000);
    // Manaward took 30 000 and Succor the other 2 000
    expect(absorbAt(plan.mitigate("after Manaward"))).toBe(8000);
  });

  it("drains only the shields of the players a hit reaches", () => {
    const plan = play(
      shieldsCarryOver,
      job("WAR", hp(100000)),
      blm,
      job("SCH", hp(100000)),
      jobs.SCH("0:00", "Succor"),
      boss("0:05", "buster", damage(5000), tb),
      boss("0:10", "raidwide", damage(1), aoe)
    );
    const war = of(plan.mitigate("buster"), "WAR");
    const after = plan.mitigate("raidwide");
    expect(of(after, "WAR").absorb).toBeCloseTo(10000 - 5000 * (1 - war.mitigation), 0);
    expect(absorbAt(after)).toBe(10000);
  });

  it("kills with a hit that only the shield left over no longer covers", () => {
    const deaths = (...setting: Parameters<typeof play>) =>
      play(
        ...setting, blm, manaward,
        boss("0:05", "first", damage(27000), aoe),
        boss("0:10", "second", damage(105000), aoe)
      )
        .warnings()
        .filter((w) => w.type === "death" && w.jobId === "BLM");

    // 100 000 HP and the full 30 000 barrier survive 105 000
    expect(deaths()).toEqual([]);
    // 100 000 HP and the 3 000 left do not
    expect(deaths(shieldsCarryOver)).toHaveLength(1);
  });
});

describe("hit patterns", () => {
  const party = [job("PLD", hp(100000)), job("WAR", hp(100000)), job("WHM", hp(100000)), job("BLM", hp(100000))];
  const hitIds = (result: Result) => result.mitigations.map((m) => m.id).sort();

  it("hits everyone with a raidwide, whatever the tags say", () => {
    const result = play(...party, boss("0:10", "test", damage(1000), tb, hits("raidwide"))).mitigate("test");
    expect(hitIds(result)).toEqual(["BLM", "PLD", "WAR", "WHM"]);
  });

  it("hits each player picked with the full damage", () => {
    const result = play(...party, boss("0:10", "test", damage(30000), hits("targeted", "WHM", "BLM"))).mitigate("test");

    expect(hitIds(result)).toEqual(["BLM", "WHM"]);
    expect(of(result, "BLM").damage).toBe(30000);
  });

  it("shares a stack evenly between the players picked, groups included", () => {
    const result = play(...party, boss("0:10", "test", damage(30000), hits("stack", "@tanks", "WHM"))).mitigate("test");

    expect(hitIds(result)).toEqual(["PLD", "WAR", "WHM"]);
    expect(of(result, "WHM").damage).toBe(10000);
  });

  it("hits the boss's target, as a tank buster did", () => {
    const plan = play(...party, boss("0:10", "picked", damage(1000), hits("targeted", "@target")), boss("0:20", "tagged", damage(1000), tb));
    expect(hitIds(plan.mitigate("picked"))).toEqual(hitIds(plan.mitigate("tagged")));
    expect(plan.mitigate("picked").mitigations).toHaveLength(1);
  });

  it("hits nobody and kills nobody when nobody is picked, and says so", () => {
    const plan = play(...party, boss("0:10", "test", damage(1000000), hits("stack")));
    expect(plan.mitigate("test").mitigations).toEqual([]);
    expect(plan.warnings().filter((w) => w.type === "death")).toEqual([]);

    const nobody = plan.warnings().filter((w) => w.id.startsWith("nobody_hit_"));
    expect(nobody).toHaveLength(1);
    expect(nobody[0].source).toBe(plan.attackId("test"));
    expect(nobody[0].message).toMatch(/pick who it hits/);
  });

  it("says so too for players the plan no longer has", () => {
    const plan = play(...party, boss("0:10", "test", damage(1000), hits("targeted", "SGE")));
    expect(plan.warnings().filter((w) => w.id.startsWith("nobody_hit_"))).toHaveLength(1);
  });

  it("says when the boss has no target for an attack on its target", () => {
    const plan = play(job("WHM", hp(100000)), job("BLM", hp(100000)), boss("0:10", "test", damage(1000), hits("targeted", "@target")));
    const nobody = plan.warnings().filter((w) => w.id.startsWith("nobody_hit_"));
    expect(nobody).toHaveLength(1);
    expect(nobody[0].message).toMatch(/no target/);
  });

  it("does not warn about an attack that hits someone, or a raidwide", () => {
    const plan = play(
      ...party,
      boss("0:10", "picked", damage(1000), hits("stack", "@healers")),
      boss("0:20", "everyone", damage(1000), hits("raidwide"))
    );
    expect(plan.warnings().filter((w) => w.id.startsWith("nobody_hit_"))).toEqual([]);
  });

  it("does not warn in a plan without players", () => {
    const plan = play(boss("0:10", "test", damage(1000), hits("stack")));
    expect(plan.warnings().filter((w) => w.id.startsWith("nobody_hit_"))).toEqual([]);
  });
});

describe("HP carried over between hits", () => {
  const blm = job("BLM", hp(100000));
  const at = (result: Result, jobId = "BLM") => of(result, jobId);

  it("starts every hit from full HP when no hit is marked", () => {
    const plan = play(
      blm,
      boss("0:05", "first", damage(30000), aoe),
      boss("0:10", "second", damage(30000), aoe)
    );
    expect(at(plan.mitigate("second")).startHp).toBe(100000);
    expect(at(plan.mitigate("second")).hpLeft).toBe(70000);
    expect(at(plan.mitigate("second")).notHealed).toBeUndefined();
  });

  it("starts a marked hit from what the previous hit left", () => {
    const plan = play(
      blm,
      boss("0:05", "first", damage(30000), aoe),
      boss("0:10", "second", damage(30000), aoe, notHealed("BLM"))
    );
    const second = at(plan.mitigate("second"));
    expect(second.notHealed).toBe(true);
    expect(second.startHp).toBe(70000);
    expect(second.hpLeft).toBe(40000);
  });

  it("goes on through a run of marked hits", () => {
    const plan = play(
      blm,
      boss("0:05", "first", damage(30000), aoe),
      boss("0:10", "second", damage(30000), aoe, notHealed("BLM")),
      boss("0:15", "third", damage(30000), aoe, notHealed("BLM")),
      boss("0:20", "healed", damage(30000), aoe)
    );
    expect(at(plan.mitigate("third")).hpLeft).toBe(10000);
    // the run ends with a hit that is not marked
    expect(at(plan.mitigate("healed")).startHp).toBe(100000);
  });

  it("kills with a hit only a player not healed dies to", () => {
    const deaths = (...mods: Parameters<typeof boss>[2][]) =>
      play(
        blm,
        boss("0:05", "first", damage(60000), aoe),
        boss("0:10", "second", damage(60000), aoe, ...mods)
      )
        .warnings()
        .filter((w) => w.type === "death" && w.jobId === "BLM");

    expect(deaths()).toEqual([]);
    expect(deaths(notHealed("BLM"))).toHaveLength(1);
  });

  it("leaves the players that are not marked at full HP", () => {
    const plan = play(
      blm,
      job("SMN", hp(100000)),
      boss("0:05", "first", damage(30000), aoe),
      boss("0:10", "second", damage(30000), aoe, notHealed("SMN"))
    );
    const second = plan.mitigate("second");
    expect(at(second, "SMN").startHp).toBe(70000);
    expect(at(second, "BLM").startHp).toBe(100000);
  });

  it("goes on from a player's own previous hit, past hits that miss them", () => {
    const plan = play(
      job("WAR", hp(100000)),
      blm,
      boss("0:05", "raidwide", damage(30000), aoe),
      boss("0:10", "buster", damage(50000), tb),
      boss("0:15", "next", damage(1), aoe, notHealed("BLM"))
    );
    expect(at(plan.mitigate("next")).startHp).toBe(70000);
  });

  it("starts from full HP when a shield took the previous hit", () => {
    const plan = play(
      blm,
      jobs.BLM("0:00", "Manaward"),
      boss("0:05", "first", damage(6000), aoe),
      boss("0:10", "second", damage(6000), aoe, notHealed("BLM"))
    );
    expect(at(plan.mitigate("second")).startHp).toBe(100000);
  });

  it("starts the first hit of a player from full HP, marked or not", () => {
    const plan = play(blm, boss("0:05", "first", damage(30000), aoe, notHealed("BLM")));
    expect(at(plan.mitigate("first")).startHp).toBe(100000);
  });

  it("takes the hits of one second as one, as the HP bars do", () => {
    const plan = play(
      blm,
      boss("0:05", "a", damage(20000), aoe),
      boss("0:05", "b", damage(20000), aoe),
      boss("0:10", "next", damage(1), aoe, notHealed("BLM"))
    );
    expect(at(plan.mitigate("next")).startHp).toBe(60000);
  });

  it("works the same for one attack as for the whole plan", () => {
    const plan = play(
      blm,
      boss("0:05", "first", damage(30000), aoe),
      boss("0:10", "second", damage(30000), aoe, notHealed("BLM"))
    );
    const bar = plan.bars().find((b) => b.attacks.includes("second"));
    expect(bar.startHp).toBe(at(plan.mitigate("second")).startHp);
  });
});

describe("boss debuffs against an untargetable boss", () => {
  const debuffs = (...mods: Parameters<typeof boss>[2][]) =>
    play(
      jobs.WAR("0:05", "Reprisal"),
      jobs.DRG("0:05", "Feint"),
      jobs.BLM("0:05", "Addle"),
      boss("0:10", "test", damage(100000), aoe, ...mods)
    ).mitigate("test");

  it("count while the boss can be targeted", () => {
    expect(of(debuffs(), "WAR").mitigation).toBeGreaterThan(0.2);
  });

  it("do not count, and each says so, while it cannot", () => {
    const result = debuffs(untargetable);

    expect(of(result, "WAR").mitigation).toBe(0);
    expect(result.warnings.filter((w) => w.id.startsWith("untargetable_"))).toHaveLength(3);
  });

  it("leave other mitigation alone", () => {
    const result = play(
      jobs.WAR("0:05", "Rampart"),
      jobs.WAR("0:06", "Reprisal"),
      boss("0:10", "test", damage(100000), aoe, untargetable)
    ).mitigate("test");

    expect(of(result, "WAR").mitigation).toBe(0.2);
  });
});

describe("unavailableReason", () => {
  const time = (d?: Date) => (d ? Utils.formatTime(d) : undefined);

  it("is null for an ability that can cover the attack", () => {
    const p = play(jobs.WAR("0:05", "Rampart"), boss("2:00", "test", damage(1)));
    expect(p.unavailable("WAR", "Rampart", "test")).toBeNull();
  });

  it("says when an ability on its cooldown is ready again", () => {
    const p = play(jobs.WAR("0:05", "Rampart"), boss("0:40", "test", damage(1)));
    const reason = p.unavailable("WAR", "Rampart", "test");

    expect(reason.kind).toBe("cooldown");
    expect(time(reason.readyAt)).toBe("01:35");
  });

  it("names the ability it shares its cooldown with", () => {
    const p = play(
      job("PLD"),
      jobs.WAR("0:05", "Nascent Flash", target("PLD")),
      boss("0:15", "test", damage(1))
    );
    const reason = p.unavailable("WAR", "Bloodwhetting", "test");

    expect(reason.kind).toBe("shared");
    expect(reason.kind === "shared" && reason.with.map((a) => a.ability.name)).toEqual(["Nascent Flash"]);
    expect(time(reason.readyAt)).toBe("00:30");
  });

  it("says no charge is left for an ability with charges", () => {
    const p = play(
      jobs.DRK("0:05", "Oblation"),
      jobs.DRK("0:06", "Oblation"),
      boss("0:10", "test", damage(1))
    );
    expect(p.unavailable("DRK", "Oblation", "test").kind).toBe("charges");
  });
});

describe("warnings of the whole plan", () => {
  it("lists a death for each attack and player, pointing at the attack", () => {
    const p = play(
      job("WAR", hp(1000)),
      job("WHM", hp(1000)),
      boss("0:10", "first", damage(5000), aoe),
      boss("0:30", "second", damage(5000), aoe)
    );
    const deaths = p.warnings().filter((w) => w.type === "death");

    expect(deaths.map((w) => [w.source, w.jobId]).sort()).toEqual(
      [
        [p.attackId("first"), "WAR"],
        [p.attackId("first"), "WHM"],
        [p.attackId("second"), "WAR"],
        [p.attackId("second"), "WHM"],
      ].sort()
    );
  });
});

describe("walkCharges", () => {
  const at = (s: number) => ({ start: new Date(startOffset + s * 1000), s });
  const startOffset = Date.UTC(2020, 0, 1);

  it("puts aside a use that finds no charge, without taking one", () => {
    // two charges, 60 s each: the third use at 0:20 finds none, the one at 1:00 has the first back
    const uses = [at(0), at(10), at(20), at(60)];
    const { withoutCharge } = walkCharges(uses, { count: 2, cooldown: 60 });

    expect(withoutCharge.map((u) => u.s)).toEqual([20]);
  });

  it("finds every use with a charge when they are far enough apart", () => {
    // charges come back one at a time: 1:00 for the first, 2:00 for the second
    const uses = [at(0), at(30), at(60), at(120)];
    expect(walkCharges(uses, { count: 2, cooldown: 60 }).withoutCharge).toEqual([]);
  });

  it("starts from the initial count when the ability starts with fewer charges", () => {
    const uses = [at(0), at(10)];
    const { withoutCharge } = walkCharges(uses, { count: 2, initialCount: 1, cooldown: 60 });

    expect(withoutCharge.map((u) => u.s)).toEqual([10]);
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
    const buffed = adloquiumOn("WAR", jobs.SCH("0:03", "Fey Illumination"));

    expect(base).toBeGreaterThan(0);
    expect(buffed / base).toBeCloseTo(1.1, 1);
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
    controller.party.addJob(job, job);
    const oblation = holders.abilities.getByParentAndAbility(job, name);
    const use = (seconds: number) =>
      controller.uses.addClassAbility(
        "",
        oblation,
        Utils.getDateFromOffset(seconds),
        false
      );
    const addAttack = (seconds: number) => {
      controller.attacks.addBossAttack("", {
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
      return usagesWithoutCharge(check.holders)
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

    const without = new Set(usagesWithoutCharge(fightLine.holders));
    const warnings = fightLine.holders.itemUsages
      .getAll()
      .sort((a, b) => a.startAsNumber - b.startAsNumber)
      .map((u) => without.has(u));
    expect(warnings).toEqual([false, false, false, true]);
  });
});
