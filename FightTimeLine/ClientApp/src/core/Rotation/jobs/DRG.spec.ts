import { loadRotationJob } from "./index";
import { expectedHitFactor, hitFactor } from "../formulas";
import { POSITIONAL, RawJob, RotationJob } from "../model";
import { ownBuffs, partyBuffsFor } from "../partyBuffs";
import { PlacedStep, simulate, SimResult } from "../simulate";
import { exampleOf, rotationOf } from "../testing";
import data from "../data/DRG.json";

const A = {
  trueThrust: 75, raiden: 16479, barrage: 36954, heavens: 25771, fang: 3554, spiral: 36955, chaotic: 25772, wheeling: 3556,
  drakesbane: 36952, talon: 90, lanceCharge: 85, litany: 3557, lifeSurge: 83, highJump: 16478, mirage: 7399, dragonfire: 96,
  rise: 36953, geirskogul: 3555, nastrond: 7400, stardiver: 16480, starcross: 36956, wyrmwind: 25773, elusive: 94,
};

describe("Dragoon rotation data", () => {
  let job: RotationJob;
  const tooltip = (id: number) => (data as RawJob).actions.find((a) => a.id === id).description;
  const play = (steps: number[], change?: (doc: ReturnType<typeof rotationOf>) => void): SimResult => {
    const doc = rotationOf(job, steps);
    change?.(doc);
    return simulate(job, doc);
  };
  const at = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action.id === id)[n];
  const first = [A.trueThrust, A.barrage, A.heavens, A.fang, A.drakesbane];
  const second = [A.spiral, A.chaotic, A.wheeling, A.drakesbane];

  beforeAll(async () => {
    job = await loadRotationJob("DRG");
  });

  it("says in its tooltips what the model says", () => {
    expect(tooltip(A.spiral)).toContain("Power Surge Effect: Increases damage dealt by 10%");
    expect(tooltip(A.lanceCharge)).toContain("Increases damage dealt by 10%");
    expect(tooltip(A.litany)).toContain("Increases critical hit rate of self and nearby party members by 10%");
    expect(tooltip(A.geirskogul)).toContain("Life of the Dragon Effect: Increases damage dealt by 15%");
    expect(tooltip(A.geirskogul)).toContain("Grants Nastrond Ready");
    expect(tooltip(A.lifeSurge)).toContain("Ensures critical damage for first weaponskill used while Life Surge is active");
    expect(tooltip(A.lifeSurge)).toContain("Maximum Charges: 2");
    expect(tooltip(A.wyrmwind)).toContain("Firstminds' Focus Cost: 2");
    expect(tooltip(A.raiden)).toContain("Sharpens the Firstminds' Focus by 1");
    expect(tooltip(A.raiden)).toContain("Can only be executed while under the effect of Draconian Fire");
    expect(tooltip(A.stardiver)).toContain("Can only be executed while under the effect of Life of the Dragon");
    expect(tooltip(A.stardiver)).toContain("Effect ends when Life of the Dragon expires");
    expect(tooltip(A.highJump)).toContain("Grants Dive Ready");
    expect(tooltip(A.dragonfire)).toContain("Grants Dragon's Flight");
    expect(tooltip(A.elusive)).toContain("Grants Enhanced Piercing Talon");
    const status = (id: string) => job.statuses.find((s) => s.id === id);
    expect(status("powerSurge")).toMatchObject({ duration: 30, damage: 1.1, upkeep: true });
    expect(status("lanceCharge")).toMatchObject({ duration: 20, damage: 1.1 });
    expect(status("battleLitany")).toMatchObject({ duration: 20, critical: 0.1 });
    expect(status("lifeOfTheDragon")).toMatchObject({ duration: 20, damage: 1.15 });
    expect(job.byId.get(A.lifeSurge)).toMatchObject({ charges: 2, recast: 40 });
    expect(job.def).toMatchObject({ role: "other", mainStat: "Strength", jobMod: 115 });
  });

  it("ties each weaponskill to the one its tooltip names, not to what that one was at a lower level", () => {
    expect(tooltip(A.barrage)).toContain("Combo Action: True Thrust or Raiden Thrust");
    expect(tooltip(A.spiral)).toContain("Combo Action: True Thrust or Raiden Thrust");
    expect(tooltip(A.heavens)).toContain("Combo Action: Lance Barrage");
    expect(tooltip(A.fang)).toContain("Combo Action: Heavens' Thrust");
    expect(tooltip(A.chaotic)).toContain("Combo Action: Spiral Blow");
    expect(tooltip(A.wheeling)).toContain("Combo Action: Chaotic Spring");
    expect(tooltip(A.drakesbane)).toContain("Combo Action: Wheeling Thrust or Fang and Claw");
    const from = (id: number) => job.byId.get(id).comboFrom;
    expect([A.barrage, A.spiral, A.heavens, A.fang, A.chaotic, A.wheeling, A.drakesbane].map(from)).toEqual([
      A.trueThrust, A.trueThrust, A.barrage, A.heavens, A.spiral, A.chaotic, A.fang,
    ]);
    // one combo for the job: every weaponskill of the two lines is in it
    expect(new Set([...first, ...second, A.raiden].map((id) => job.byId.get(id).chain)).size).toBe(1);
  });

  it("plays both lines to Drakesbane, Raiden Thrust in the place of True Thrust", () => {
    const result = play([...first, A.raiden, ...second, A.raiden, A.barrage]);
    expect(result.errors).toBe(0);
    // Chaotic Spring at 17.5 s: four of its ticks land before the rotation ends at 30 s
    expect(result.placed.map((p) => p.potency)).toEqual([230, 340, 460, 340, 460, 320, 300, 340 + 45 * 4, 340, 460, 320, 340]);
    expect(result.placed.every((p) => !p.comboMissed)).toBe(true);
    // each Raiden Thrust sharpens the Firstminds' Focus
    expect(result.series[0][result.series[0].length - 1][1]).toBe(2);
  });

  it("takes Drakesbane only after Fang and Claw or Wheeling Thrust landed as a combo", () => {
    expect(tooltip(A.drakesbane)).toContain("Can only be executed after successfully landing Wheeling Thrust or Fang and Claw as a combo action");
    expect(play([A.trueThrust, A.drakesbane]).placed[1].error).toEqual({ code: "combo", from: A.fang });
    expect(play([A.fang, A.drakesbane]).placed[1].error).toEqual({ code: "combo", from: A.fang });
    expect(play([A.trueThrust, A.spiral, A.chaotic, A.wheeling, A.drakesbane]).errors).toBe(0);
  });

  it("shows Raiden Thrust in the place of True Thrust while Draconian Fire is up", () => {
    const fire = job.statuses.find((s) => s.id === "draconianFire").index;
    const result = play([...first, A.trueThrust]);
    expect(at(result, A.trueThrust, 1).error).toEqual({ code: "status", status: fire, stacks: 0, not: true });
    expect(play([A.raiden]).placed[0].error).toEqual({ code: "status", status: fire, stacks: 0 });
    // Wyrmwind Thrust takes the focus of two Raiden Thrusts
    expect(play([...first, A.raiden, A.wyrmwind]).placed[6].error).toMatchObject({ code: "resource", amount: 2, has: 1 });
    expect(play([...first, A.raiden, ...second, A.raiden, A.wyrmwind]).errors).toBe(0);
  });

  it("deals the rear and flank potency unless the step says the side was missed", () => {
    expect(tooltip(A.chaotic)).toContain("180 when executed from a target's rear");
    expect(tooltip(A.chaotic)).toContain("Rear Combo Potency: 340");
    expect(tooltip(A.fang)).toContain("180 when executed from a target's flank");
    expect(tooltip(A.fang)).toContain("Flank Combo Potency: 340");
    expect(job.byId.get(A.fang).options).toEqual([{ key: POSITIONAL, label: "rotation.option.flank", default: true }]);
    expect(job.byId.get(A.wheeling).options).toEqual([{ key: POSITIONAL, label: "rotation.option.rear", default: true }]);
    expect(play([A.fang]).placed[0].potency).toBe(180);
    const missed = play([A.trueThrust, A.barrage, A.heavens, A.fang, A.fang], (doc) => {
      doc.steps[3].o = { [POSITIONAL]: false };
      doc.steps[4].o = { [POSITIONAL]: false };
    });
    expect(missed.placed[3].potency).toBe(300);
    expect(missed.placed[4].potency).toBe(140);
  });

  it("puts Chaotic Spring's damage over time on the enemy only as a combo", () => {
    expect(tooltip(A.chaotic)).toContain("Combo Bonus: Damage over time");
    expect(tooltip(A.chaotic)).toContain("Potency: 45");
    expect(play([A.chaotic]).events.filter((e) => e.kind === "dot").length).toBe(0);
    const comboed = play([A.trueThrust, A.spiral, A.chaotic, A.trueThrust, A.trueThrust, A.trueThrust, A.trueThrust, A.trueThrust, A.trueThrust, A.trueThrust, A.trueThrust, A.trueThrust]);
    expect(comboed.events.filter((e) => e.kind === "dot").map((e) => e.potency)).toEqual(new Array(8).fill(45));
  });

  it("makes the weaponskill after Life Surge a critical hit, and only that one", () => {
    const plain = play([A.trueThrust, A.barrage, A.heavens]);
    const surged = play([A.trueThrust, A.barrage, A.lifeSurge, A.heavens, A.fang]);
    expect(surged.errors).toBe(0);
    const scale = surged.cfg.scale;
    const sure = hitFactor(scale, 0, 0, true, false) / expectedHitFactor(scale);
    expect(at(surged, A.heavens).damage / at(plain, A.heavens).damage).toBeCloseTo(sure, 6);
    expect(sure).toBeGreaterThan(1.3);
    expect(at(surged, A.fang).factor).toBeCloseTo(1, 6);
  });

  it("adds ten points of critical hit rate under its own Battle Litany, and does not take the party's on top", () => {
    const result = play([A.trueThrust, A.litany, A.trueThrust]);
    const scale = result.cfg.scale;
    expect(at(result, A.trueThrust, 1).factor).toBeCloseTo(expectedHitFactor(scale, 0.1) / expectedHitFactor(scale), 6);
    expect(ownBuffs(job)).toEqual(["DRG.litany"]);
    expect(partyBuffsFor(job).some((b) => b.key === "DRG.litany")).toBe(false);
    expect(partyBuffsFor(undefined).some((b) => b.key === "DRG.litany")).toBe(true);
    const twice = play([A.trueThrust, A.litany, A.trueThrust], (doc) => {
      doc.settings.party = [{ buff: "DRG.litany", first: 0 }];
    });
    expect(twice.total.damage).toBeCloseTo(result.total.damage, 6);
    // another job's buff still counts
    const chained = play([A.trueThrust, A.litany, A.trueThrust], (doc) => {
      doc.settings.party = [{ buff: "SCH.chain", first: 0 }];
    });
    expect(at(chained, A.trueThrust, 1).factor).toBeCloseTo(expectedHitFactor(scale, 0.2) / expectedHitFactor(scale), 6);
  });

  it("stacks Lance Charge, Power Surge and Life of the Dragon", () => {
    const result = play([A.trueThrust, A.spiral, A.lanceCharge, A.geirskogul, A.chaotic]);
    expect(at(result, A.chaotic).factor).toBeCloseTo(1.1 * 1.1 * 1.15, 6);
    // Geirskogul itself comes before its own Life of the Dragon
    expect(at(result, A.geirskogul).factor).toBeCloseTo(1.1 * 1.1, 6);
  });

  it("has room for nothing beside Stardiver, and for two with High Jump", () => {
    // Stardiver locks 1.6 s: at the default lock of 0.5 s nothing fits beside it in 2.5 s,
    // neither after it (0.5 + 1.6 + 0.5) nor before it (0.5 + 0.5 + 1.6)
    expect(job.byId.get(A.stardiver).lock).toBe(1.6);
    const beside = play([A.trueThrust, A.geirskogul, A.trueThrust, A.stardiver, A.nastrond]);
    expect(at(beside, A.stardiver).ok).toBe(true);
    expect(at(beside, A.nastrond).error).toEqual({ code: "noRoom" });
    const before = play([A.trueThrust, A.geirskogul, A.trueThrust, A.nastrond, A.stardiver]);
    expect(at(before, A.stardiver).error).toEqual({ code: "noRoom" });
    const jump = play([A.trueThrust, A.highJump, A.mirage, A.trueThrust]);
    expect(jump.errors).toBe(0);
    expect(jump.idle).toBeCloseTo(0, 6);
    expect(play([A.trueThrust, A.mirage]).placed[1].error.code).toBe("status");
  });

  it("needs Life of the Dragon for Stardiver, and still up for Starcross", () => {
    const life = job.statuses.find((s) => s.id === "lifeOfTheDragon").index;
    expect(play([A.trueThrust, A.stardiver]).placed[1].error).toEqual({ code: "status", status: life, stacks: 0 });
    const filler = new Array(7).fill(A.trueThrust);
    // Geirskogul at 0.5 s: Life of the Dragon to 20.5 s. Stardiver at 18 s, Starcross at 20.5 s is too late
    const late = play([A.trueThrust, A.geirskogul, ...filler, A.stardiver, A.trueThrust, A.starcross]);
    expect(at(late, A.stardiver).ok).toBe(true);
    expect(at(late, A.starcross).error).toEqual({ code: "status", status: life, stacks: 0 });
    const inTime = play([A.trueThrust, A.geirskogul, A.trueThrust, A.stardiver, A.trueThrust, A.starcross, A.starcross]);
    expect(at(inTime, A.starcross, 0).potency).toBe(1000);
    expect(at(inTime, A.starcross, 1).error.code).toBe("status");
  });

  it("deals more with Piercing Talon after Elusive Jump", () => {
    expect(tooltip(A.talon)).toContain("Enhanced Piercing Talon Potency: 350");
    const result = play([A.talon, A.elusive, A.talon, A.talon]);
    expect(result.placed.filter((p) => p.action.id === A.talon).map((p) => p.potency)).toEqual([200, 350, 200]);
  });

  it("plays The Balance's opener with every buff where the chart has it", () => {
    const result = simulate(job, exampleOf(job));
    expect(result.errors).toBe(0);
    // Life Surge is spent on Drakesbane and on Heavens' Thrust
    const sure = hitFactor(result.cfg.scale, 0.1, 0, true, false) / expectedHitFactor(result.cfg.scale);
    expect(at(result, A.drakesbane).factor / at(result, A.drakesbane, 1).factor).toBeGreaterThan(1.2);
    expect(at(result, A.heavens).factor).toBeGreaterThan(sure);
    // eleven weaponskills at 2.5 s
    expect(at(result, A.raiden, 1).at).toBeCloseTo(25, 6);
    expect(at(result, A.wyrmwind).ok).toBe(true);
  });
});
