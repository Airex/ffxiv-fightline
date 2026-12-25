import _ from "lodash";
import { addCheckpoint, aoe, boss, damage, hp, job, jobs, magical, notHealed, placeUse, play, shieldsCarryOver, slots } from "../tests/testFunctions";
import { visibleFrameTemplate } from "./Frame";
import { IdGenerator } from "./Generators";
import {
  calculateMitigationForAllAttacks,
  defsAt,
  followUpProblems,
  getAvailableRangesForAbility,
  getTimeGoodAbilityToUse,
  isAbilityAvailableForAttack,
  unavailableReason,
  usagesInsideRecast,
  usagesWithoutCharge,
  walkCharges,
} from "./Defensives/functions";
import { guaranteedCriticalBy } from "./Defensives/critical";
import { TimeOffset } from "./Models";
import { autoPlan } from "./Survival/AutoPlan";
import { abilityKey, defaultAutoPlanSettings } from "./Survival/AutoPlanSettings";
import { cooldownUse } from "./Survival/CooldownUse";
import { deathFixes } from "./Survival/FixSuggestions";
import { healingNeeded } from "./Survival/HealingNeeded";
import { mitigationCurve } from "./Survival/MitigationCurve";
import { wastedUses } from "./Survival/Wasted";
import { Utils } from "./Utils";

// What a checkpoint resets in the checks of a plan, and what it leaves alone. The checkpoint is at 6:00.

type Plan = ReturnType<typeof play>;
const at = (offset: string) => Utils.getDateFromOffset(offset);
const ability = (p: Plan, jobName: string, name: string) => p.holders.abilities.getByParentAndAbility(jobName, name);
const attack = (p: Plan, name: string) => p.holders.bossAttacks.getByName(name)[0];
const usesOf = (p: Plan, jobName: string, name: string) =>
  p.holders.itemUsages
    .getByAbility(ability(p, jobName, name).id)
    .sort((a, b) => a.startAsNumber - b.startAsNumber)
    .map((u) => u.offset);
const item = (p: Plan, id: string) => (p.holders.itemUsages.get(id) as any).item;
const endOf = (p: Plan, id: string) => Utils.formatTime(p.holders.itemUsages.get(id).end);

afterEach(() => localStorage.clear());

describe("recasts across a checkpoint", () => {
  it("are back: the same ability just before and just after is allowed, without a warning", () => {
    const p = play(job("WAR"), jobs.WAR("5:55", "Rampart"));
    // without the checkpoint the second is refused
    expect(placeUse(p, "WAR", "Rampart", "6:05")).toBeUndefined();

    addCheckpoint(p, "5:30", "6:00");

    expect(placeUse(p, "WAR", "Rampart", "6:05")).toBeDefined();
    expect(placeUse(p, "WAR", "Rampart", "6:10")).toBeUndefined();
    expect(usagesInsideRecast(p.holders)).toEqual([]);
  });

  it("are back for a use at the checkpoint itself, and one may be placed before a use after it", () => {
    const p = play(job("WAR"));
    addCheckpoint(p, "5:30", "6:00");

    expect(placeUse(p, "WAR", "Rampart", "6:00")).toBeDefined();
    expect(placeUse(p, "WAR", "Rampart", "5:59")).toBeDefined();
    expect(placeUse(p, "WAR", "Rampart", "5:40")).toBeUndefined();
  });

  it("are back for an ability that shares its recast", () => {
    const p = play(job("WAR"), jobs.WAR("5:55", "Upheaval"));
    expect(placeUse(p, "WAR", "Orogeny", "6:05")).toBeUndefined();
    addCheckpoint(p, "5:30", "6:00");

    expect(placeUse(p, "WAR", "Orogeny", "6:05")).toBeDefined();
    expect(usagesInsideRecast(p.holders)).toEqual([]);
  });

  it("are not back for Medicine, the only ability that keeps its own", () => {
    const p = play(job("WAR"), jobs.WAR("5:55", "Medicine"));
    addCheckpoint(p, "5:30", "6:00");

    expect(placeUse(p, "WAR", "Medicine", "6:05")).toBeUndefined();
    expect(placeUse(p, "WAR", "Medicine", "10:26")).toBeDefined();
    const id = p.holders.itemUsages.getByAbility(ability(p, "WAR", "Medicine").id)[0].id;
    expect(endOf(p, id)).toBe("10:25");

    const keeping = p.holders.abilities.getAll().filter((a) => a.ability?.keepsRecastAtCheckpoint);
    expect(keeping.map((a) => a.ability.name)).toEqual(["Medicine"]);
  });

  it("give every charge back", () => {
    const uses = ["5:50", "5:52", "6:05", "6:06", "6:07"].map((o) => ({ start: at(o) }));
    const charges = { count: 2, initialCount: 1, cooldown: 60 };
    const { empty, withoutCharge } = walkCharges(uses, charges, [at("6:00").valueOf()]);

    // one charge at the pull, both after the checkpoint
    expect(withoutCharge.map((u) => Utils.formatTime(u.start))).toEqual(["05:52", "06:07"]);
    expect(empty.map((r) => [Utils.formatTime(r.start), Utils.formatTime(r.end)])).toEqual([
      ["05:50", "06:00"],
      ["06:06", "07:05"],
    ]);
  });

  it("do not warn of a use without a charge after it", () => {
    const p = play(job("SCH"));
    const consolation = ability(p, "SCH", "Consolation");
    expect(consolation.ability.charges.count).toBe(2);
    ["5:50", "5:51", "6:05", "6:06"].forEach((o) => placeUse(p, "SCH", "Consolation", o as TimeOffset));
    expect(usagesWithoutCharge(p.holders)).toHaveLength(2);

    addCheckpoint(p, "5:30", "6:00");
    expect(usagesWithoutCharge(p.holders)).toEqual([]);
  });

  it("do not carry a follow-up's window across", () => {
    const p = play(job("WHM"), jobs.WHM("5:55", "Temperance"), jobs.WHM("6:05", "Divine Caress"));
    expect(followUpProblems(p.holders)).toEqual([]);

    addCheckpoint(p, "5:30", "6:00");
    expect(followUpProblems(p.holders).map((f) => f.kind)).toEqual(["outside"]);

    expect(placeUse(p, "WHM", "Temperance", "6:02")).toBeDefined();
    expect(followUpProblems(p.holders)).toEqual([]);
  });
});

describe("availability across a checkpoint", () => {
  it("is free from the checkpoint on, and up to it", () => {
    const p = play(job("WAR"), jobs.WAR("5:55", "Rampart"), boss("6:10", "After"), boss("5:58", "Before"));
    addCheckpoint(p, "5:30", "6:00");
    const rampart = ability(p, "WAR", "Rampart");

    const ranges = getAvailableRangesForAbility(p.holders)(rampart).map((r) => [Utils.formatTime(r.data.start), Utils.formatTime(r.data.end)]);
    expect(ranges).toEqual([
      ["-00:30", "04:25"],
      ["06:00", "30:20"],
    ]);
    expect(isAbilityAvailableForAttack(p.holders, rampart, attack(p, "After"))).toBe(true);
  });

  it("offers a use after the checkpoint for a hit after it, not one before", () => {
    const p = play(job("WAR"), boss("6:05", "After"));
    addCheckpoint(p, "5:30", "6:00");
    // Rampart lasts 20 s: without the checkpoint it would be used at 5:47
    expect(Utils.formatTime(getTimeGoodAbilityToUse(p.holders, ability(p, "WAR", "Rampart"), attack(p, "After")))).toBe("06:00");
  });

  it("does not take an ability free only before the checkpoint for one that can cover a hit after it", () => {
    const p = play(job("WAR"), boss("6:05", "After"));
    addCheckpoint(p, "5:30", "6:00");
    // used right after the hit: free up to the checkpoint, and not from it on
    placeUse(p, "WAR", "Rampart", "6:06");
    expect(isAbilityAvailableForAttack(p.holders, ability(p, "WAR", "Rampart"), attack(p, "After"))).toBe(false);
  });

  it("says ready at the checkpoint, when that is sooner", () => {
    const p = play(job("WAR"), jobs.WAR("5:20", "Rampart"), boss("5:50", "Before"));
    const ready = () => Utils.formatTime(unavailableReason(p.holders, ability(p, "WAR", "Rampart"), attack(p, "Before")).readyAt);
    expect(ready()).toBe("06:50");

    addCheckpoint(p, "5:30", "6:00");
    expect(ready()).toBe("06:00");
  });

  it("has every charge free after it", () => {
    const p = play(job("SCH"), boss("6:05", "After"));
    ["5:50", "5:51"].forEach((o) => placeUse(p, "SCH", "Consolation", o as TimeOffset));
    const consolation = ability(p, "SCH", "Consolation");
    expect(isAbilityAvailableForAttack(p.holders, consolation, attack(p, "After"))).toBe(false);

    addCheckpoint(p, "5:30", "6:00");
    expect(isAbilityAvailableForAttack(p.holders, consolation, attack(p, "After"))).toBe(true);
    const ranges = getAvailableRangesForAbility(p.holders)(consolation);
    expect(ranges.some((r) => r.data.start.valueOf() === at("6:00").valueOf())).toBe(true);
  });
});

describe("a use drawn before a checkpoint", () => {
  it("ends at it, and follows every change of the phase, each one step to undo", () => {
    const p = play(job("WAR"), jobs.WAR("5:30", "Rampart"));
    const id = p.holders.itemUsages.getAll()[0].id;
    expect(endOf(p, id)).toBe("07:00");

    const phase = addCheckpoint(p, "5:00", "6:00");
    expect(endOf(p, id)).toBe("06:00");

    p.controller.downtimes.notifyTimeChanged("end6:00", at("6:20"));
    expect(endOf(p, id)).toBe("06:20");
    p.controller.history.undo();
    expect(endOf(p, id)).toBe("06:00");

    p.controller.downtimes.setDownTimeCheckpoint(phase, false);
    expect(endOf(p, id)).toBe("07:00");
    p.controller.history.undo();
    expect(endOf(p, id)).toBe("06:00");

    p.controller.downtimes.removeDownTime(phase);
    expect(endOf(p, id)).toBe("07:00");
    p.controller.history.undo();
    expect(endOf(p, id)).toBe("06:00");
    expect(p.holders.bossDownTime.get(phase).checkpoint).toBe(true);
  });

  it("has its whole recast again when it is moved away from it", () => {
    const p = play(job("WAR"), jobs.WAR("1:40", "Rampart"), jobs.WAR("5:50", "Rampart"));
    addCheckpoint(p, "5:30", "6:00");
    const [first, last] = p.holders.itemUsages.getAll();
    const { start, end } = item(p, last.id);
    const move = (offset: string) => {
      const from = at(offset);
      return p.controller.items.canMove(
        { id: last.id, group: last.ability.id, start: from, end: new Date(from.valueOf() + (end - start)), content: "" },
        [last.id]
      );
    };

    // 10 s long as it is drawn, but 90 s where it would be
    expect(move("1:00")).toBe(false);
    expect(move("3:20")).toBe(true);
    expect(first.offset).toBe("01:40");
  });

  it("draws its effect as long as before, up to it", () => {
    const p = play(job("WAR"), jobs.WAR("5:50", "Rampart"));
    const use = p.holders.itemUsages.getAll()[0];
    // the widths in the frame, in percent of the bar
    const widths = () =>
      visibleFrameTemplate(new IdGenerator(), p.holders, {} as never, { statusesAsRows: false, colorfulDurations: false, endMark: false, endHandle: false }, {
        id: use.id, group: use.ability.id, content: "", start: use.start,
      })
        .match(/width:\s*[\d.]+%/g)
        .map((w) => Math.round(parseFloat(w.slice(6))));
    expect(widths()).toContain(22);
    addCheckpoint(p, "5:30", "6:00");
    // the effect lasts 20 s, the bar 10 s: it fills the bar and no more
    expect(widths().every((w) => w === 100 || w === 0)).toBe(true);
  });
});

describe("statuses, shields and HP across a checkpoint", () => {
  it("a status from before does not count at it or after it", () => {
    const p = play(job("WAR", hp(100000)), jobs.WAR("5:55", "Rampart"), boss("5:59", "Before", damage(1000)), boss("6:00", "At", damage(1000)), boss("6:01", "After", damage(1000)));
    const mitigation = (name: string) => p.mitigate(name).mitigations[0].mitigation;
    expect([mitigation("Before"), mitigation("At"), mitigation("After")]).toEqual([0.2, 0.2, 0.2]);

    addCheckpoint(p, "5:30", "6:00");
    expect([mitigation("Before"), mitigation("At"), mitigation("After")]).toEqual([0.2, 0, 0]);
    expect(defsAt(p.holders, at("6:01"))).toEqual([]);
  });

  it("nor does a debuff on the boss", () => {
    const p = play(job("WAR", hp(100000)), jobs.WAR("5:55", "Reprisal"), boss("6:01", "After", damage(1000)));
    expect(p.mitigate("After").mitigations[0].mitigation).toBe(0.1);
    addCheckpoint(p, "5:30", "6:00");
    expect(p.mitigate("After").mitigations[0].mitigation).toBe(0);
  });

  it("nor does a shield, with shields carrying over or not", () => {
    for (const setting of [[], [shieldsCarryOver]]) {
      const p = play(
        job("WAR", hp(100000)),
        jobs.WAR("5:55", "Shake It Off"),
        boss("5:58", "Before", aoe, damage(1000)),
        boss("6:01", "After", aoe, damage(1000)),
        ...setting
      );
      expect(p.mitigate("After").mitigations[0].absorb).toBeGreaterThan(0);
      addCheckpoint(p, "5:30", "6:00");
      expect(p.mitigate("Before").mitigations[0].absorb).toBeGreaterThan(0);
      expect(p.mitigate("After").mitigations[0].absorb).toBe(0);
    }
  });

  it("a hit not healed before starts from full HP, and the next one from what it left", () => {
    const p = play(
      job("WAR", hp(100000)),
      boss("5:58", "Before", aoe, damage(60000)),
      boss("6:01", "After", aoe, damage(30000), notHealed("WAR")),
      boss("6:03", "Next", aoe, damage(30000), notHealed("WAR"))
    );
    const startHp = (name: string) => [
      p.mitigate(name).mitigations[0].startHp,
      calculateMitigationForAllAttacks(p.holders).get(p.attackId(name)).mitigations[0].startHp,
    ];
    expect(startHp("After")).toEqual([40000, 40000]);

    addCheckpoint(p, "5:30", "6:00");
    expect(startHp("After")).toEqual([100000, 100000]);
    expect(startHp("Next")).toEqual([70000, 70000]);
  });

  it("asks for no healing of what the hits before it took", () => {
    const p = play(
      job("WAR", hp(100000)),
      boss("5:50", "One", aoe, damage(30000)),
      boss("5:55", "Two", aoe, damage(30000), notHealed("WAR")),
      boss("6:05", "After", aoe, damage(10000))
    );
    const needed = () => healingNeeded(p.holders, calculateMitigationForAllAttacks(p.holders)).size;
    expect(needed()).toBe(1);
    addCheckpoint(p, "5:30", "6:00");
    expect(needed()).toBe(0);
  });

  it("ends the mitigation curve's step there", () => {
    const p = play(job("WAR", hp(100000)), jobs.WAR("5:55", "Reprisal"), boss("6:30", "Hit", damage(1000)));
    addCheckpoint(p, "5:30", "6:00");
    const step = mitigationCurve(p.holders).steps.find((s) => s.physical > 0);
    expect([Utils.formatTime(new Date(step.start)), Utils.formatTime(new Date(step.end))]).toEqual(["05:55", "06:00"]);
  });

  it("ends Recitation, and finds a use wasted that only the hit after it would have needed", () => {
    const p = play(job("SCH", hp(100000)), job("WAR", hp(100000)), jobs.SCH("5:55", "Recitation"), jobs.SCH("6:01", "Adloquium"), jobs.WAR("5:55", "Reprisal"), boss("6:02", "After", aoe, magical, damage(95000)));
    const adloquium = p.holders.itemUsages.getByAbility(ability(p, "SCH", "Adloquium").id)[0];
    const reprisal = p.holders.itemUsages.getByAbility(ability(p, "WAR", "Reprisal").id)[0];
    const wasted = () => wastedUses(p.holders, 0.1).find((w) => w.usageId === reprisal.id)?.kind;
    expect(guaranteedCriticalBy(p.holders, adloquium)).toBeDefined();
    expect(wasted()).toBeUndefined();

    addCheckpoint(p, "5:30", "6:00");
    expect(guaranteedCriticalBy(p.holders, adloquium)).toBeUndefined();
    expect(wasted()).toBe("noHit");
  });
});

describe("Cooldown use by parts", () => {
  // Rampart, 90 s: from the pull to 6:00 there is room for 4 (0:00, 1:30, 3:00, 4:30), from 6:00 to 7:00 for 1
  const planned = (...uses: string[]) => {
    const p = play(job("WAR"), boss("7:00", "Last"));
    addCheckpoint(p, "5:30", "6:00");
    uses.forEach((o) => placeUse(p, "WAR", "Rampart", o as TimeOffset));
    return { p, use: cooldownUse(p.holders, ability(p, "WAR", "Rampart")) };
  };

  it("counts what fits in each part and sums it", () => {
    expect(planned().use).toMatchObject({ used: 0, possible: 5 });
    const without = play(job("WAR"), boss("7:00", "Last"));
    expect(cooldownUse(without.holders, ability(without, "WAR", "Rampart")).possible).toBe(5);
    const later = play(job("WAR"), boss("7:40", "Last"));
    expect(cooldownUse(later.holders, ability(later, "WAR", "Rampart")).possible).toBe(6);
    addCheckpoint(later, "5:30", "6:00");
    // 4 before, and 6:00 and 7:30 after
    expect(cooldownUse(later.holders, ability(later, "WAR", "Rampart")).possible).toBe(6);
    const early = play(job("WAR"), boss("7:00", "Last"));
    addCheckpoint(early, "5:00", "5:10");
    // 4 before 5:10, and 5:10 and 6:40 after: one more than without it
    expect(cooldownUse(early.holders, ability(early, "WAR", "Rampart")).possible).toBe(6);
  });

  it("does not call a use drifted because of the part before it", () => {
    const { use } = planned("0:00", "1:30", "3:00", "4:30", "6:20");
    expect(use).toMatchObject({ used: 5, possible: 5, drifted: [] });
  });

  it("still finds the drift within a part", () => {
    const { p, use } = planned("1:30", "3:00", "4:30");
    expect(use.drifted.map((d) => [p.holders.itemUsages.get(d.usageId).offset, d.lost])).toEqual([["01:30", 1]]);
  });

  it("counts Medicine over the whole fight", () => {
    const { p } = planned();
    const medicine = cooldownUse(p.holders, ability(p, "WAR", "Medicine"));
    expect(medicine.possible).toBe(2);
  });
});

describe("Auto-plan and suggested defensives across a checkpoint", () => {
  // Rampart alone keeps WAR alive, and it was used just before the checkpoint
  const deadly = () => {
    const p = play(job("WAR", hp(100000)), jobs.WAR("5:50", "Rampart"), boss("6:10", "After", damage(110000)));
    return p;
  };
  const suggested = (p: Plan) =>
    [...deathFixes(p.holders, calculateMitigationForAllAttacks(p.holders), 50).values()]
      .flat()
      .map((f) => [p.holders.abilities.get(f.abilityId).ability.name, Utils.formatTime(f.at)]);

  it("suggests an ability used just before it, at a time after it", () => {
    const p = deadly();
    // without the checkpoint the use at 5:50 covers the hit
    p.controller.items.handleDelete(p.holders.itemUsages.getIds());
    placeUse(p, "WAR", "Rampart", "5:40");
    expect(suggested(p).map(([name]) => name)).not.toContain("Rampart");

    addCheckpoint(p, "5:30", "6:00");
    expect(suggested(p)).toContainEqual(["Rampart", "06:00"]);
  });

  it("auto-plans it there", () => {
    const p = play(job("WAR", hp(100000)), jobs.WAR("5:40", "Rampart"), boss("6:10", "After", damage(100000)));
    // only Rampart may be used
    const others = p.holders.abilities.filter((a) => a.isDef && a.ability.name !== "Rampart");
    const abilities = Object.fromEntries(others.map((a) => [abilityKey("WAR", a.ability.name), false]));
    const run = () =>
      autoPlan(p.holders, {
        settings: { ...defaultAutoPlanSettings(), existing: "keep", abilities },
        scope: { kind: "all" },
        excludedPlayers: [],
      })
        .add.map((u) => [p.holders.abilities.get(u.abilityId).ability.name, Utils.formatTime(u.at)]);
    expect(run()).toEqual([]);

    addCheckpoint(p, "5:30", "6:00");
    expect(run()).toEqual([["Rampart", "06:00"]]);
  });
});

describe("what else reads the plan across a checkpoint", () => {
  it("places a follow-up within the window the checkpoint leaves", () => {
    const p = play(job("WHM"));
    addCheckpoint(p, "5:30", "6:00");
    const settings = (p.controller as any).ctx.settingsService;
    const load = settings.load.bind(settings);
    settings.load = () => _.merge(load(), { main: { addFollowUps: true } });

    placeUse(p, "WHM", "Temperance", "5:50");
    // the middle of the 10 s that are left, not of the 30 s
    expect(usesOf(p, "WHM", "Divine Caress")).toEqual(["05:55"]);
  });

  it("carries uses on both sides of it when the job is changed", () => {
    const p = play(job("WAR"));
    addCheckpoint(p, "5:30", "6:00");
    placeUse(p, "WAR", "Rampart", "5:55");
    placeUse(p, "WAR", "Rampart", "6:05");

    expect(p.controller.party.changeJob("WAR", "PLD", { Rampart: "Rampart" })).toEqual({ carried: 2, leftOut: 0 });
    expect(usesOf(p, "WAR", "Rampart")).toEqual(["05:55", "06:05"]);
  });

  it("resets a role slot's stand-ins too, and not its Medicine", () => {
    const p = play(slots.Tank("5:55", "Rampart"));
    addCheckpoint(p, "5:30", "6:00");
    expect(placeUse(p, "Tank", "Rampart", "6:05")).toBeDefined();
  });
});
