import { loadRotationJob } from "./index";
import { POSITIONAL, RawJob, RotationJob } from "../model";
import { ownBuffs } from "../partyBuffs";
import { PlacedStep, simulate, SimResult } from "../simulate";
import { exampleOf, rotationOf } from "../testing";
import data from "../data/RPR.json";

const A = {
  slice: 24373, waxing: 24374, infernal: 24375, shadowOfDeath: 24378, soulSlice: 24380, gibbet: 24382, gallows: 24383,
  executionersGibbet: 36970, executionersGallows: 36971, plentifulHarvest: 24385, harvestMoon: 24388, harpe: 24386, soulsow: 24387,
  voidReaping: 24395, crossReaping: 24396, communio: 24398, perfectio: 36973, lemuresSlice: 24399, sacrificium: 36969,
  bloodStalk: 24389, unveiledGibbet: 24390, unveiledGallows: 24391, gluttony: 24393, enshroud: 24394, arcaneCircle: 24405,
};
const SOUL = 0;
const SHROUD = 1;
const LEMURE = 2;
const VOID = 3;

describe("Reaper rotation data", () => {
  let job: RotationJob;
  const tooltip = (id: number) => (data as RawJob).actions.find((a) => a.id === id).description;
  const play = (steps: number[], change?: (doc: ReturnType<typeof rotationOf>) => void): SimResult => {
    const doc = rotationOf(job, steps);
    change?.(doc);
    return simulate(job, doc);
  };
  const at = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action.id === id)[n];
  const gauge = (result: SimResult, resource: number, time = Infinity) => result.series[resource].filter(([t]) => t <= time + 1e-6).pop()[1];
  const status = (id: string) => job.statuses.find((s) => s.id === id);
  const combo = [A.slice, A.waxing, A.infernal];

  beforeAll(async () => {
    job = await loadRotationJob("RPR");
  });

  it("says in its tooltips what the model says", () => {
    expect(tooltip(A.slice)).toContain("Increases Soul Gauge by 10");
    expect(tooltip(A.soulSlice)).toContain("Increases Soul Gauge by 50");
    expect(tooltip(A.soulSlice)).toContain("Maximum Charges: 2");
    expect(tooltip(A.soulSlice)).toContain("Recast timer cannot be affected by status effects or gear attributes");
    expect(tooltip(A.shadowOfDeath)).toContain("increasing damage you deal target by 10%");
    expect(tooltip(A.shadowOfDeath)).toContain("Extends duration of Death's Design by 30s to a maximum of 60s");
    expect(status("deathsDesign")).toMatchObject({ duration: 30, maxDuration: 60, damage: 1.1 });
    expect(tooltip(A.bloodStalk)).toContain("Soul Gauge Cost: 50");
    expect(tooltip(A.bloodStalk)).toContain("Grants Soul Reaver");
    expect(tooltip(A.bloodStalk)).toContain("Effect cannot be stacked with Executioner");
    expect(tooltip(A.gluttony)).toContain("Grants 2 stacks of Executioner");
    expect(tooltip(A.gibbet)).toContain("Enhanced Gibbet Potency: 560");
    expect(tooltip(A.gibbet)).toContain("Flank Enhanced Potency: 620");
    expect(tooltip(A.gibbet)).toContain("Grants Enhanced Gallows");
    expect(tooltip(A.gibbet)).toContain("Increases Shroud Gauge by 10");
    expect(tooltip(A.gallows)).toContain("Rear Enhanced Potency: 620");
    expect(tooltip(A.executionersGibbet)).toContain("Flank Enhanced Potency: 820");
    expect(tooltip(A.executionersGallows)).toContain("Rear Enhanced Potency: 820");
    expect(tooltip(A.enshroud)).toContain("Shroud Gauge Cost: 50");
    expect(tooltip(A.enshroud)).toContain("Grants Oblatio");
    expect(tooltip(A.voidReaping)).toContain("Lemure Shroud Cost: 1");
    expect(tooltip(A.voidReaping)).toContain("Grants Enhanced Cross Reaping");
    expect(tooltip(A.voidReaping)).toContain("Grants Void Shroud");
    expect(tooltip(A.voidReaping)).toContain("Recast timer cannot be affected by status effects or gear attributes");
    expect(tooltip(A.lemuresSlice)).toContain("Void Shroud Cost: 2");
    expect(tooltip(A.communio)).toContain("Enshrouded effect expires upon execution");
    expect(tooltip(A.communio)).toContain("Requires at least one stack of Lemure Shroud");
    expect(tooltip(A.communio)).toContain("Grants Perfectio Parata when executed while Perfectio Occulta is active");
    expect(tooltip(A.plentifulHarvest)).toContain("Grants Ideal Host");
    expect(tooltip(A.plentifulHarvest)).toContain("Cannot be executed while under the effect of Bloodsown Circle");
    expect(tooltip(A.arcaneCircle)).toContain("Increases damage dealt by self and nearby party members by 3%");
    expect(tooltip(A.arcaneCircle)).toContain("Grants Bloodsown Circle to self");
    expect(tooltip(A.soulsow)).toContain("Cast time is instant when used outside of battle");
    expect(job.byId.get(A.soulSlice)).toMatchObject({ gcd: true, charges: 2, recast: 30, global: 2.5 });
    expect(job.byId.get(A.voidReaping)).toMatchObject({ gcd: true, fixed: true, global: 1.5, cd: -1 });
    expect(ownBuffs(job)).toEqual(["RPR.circle"]);
  });

  it("fills the Soul Gauge with the combo and Soul Slice, whose recast speed does not shorten", () => {
    const result = play([...combo, A.soulSlice, A.soulSlice, A.soulSlice], (doc) => {
      doc.settings.stats = { ...doc.settings.stats, speed: 837 };
    });
    expect(result.placed.slice(0, 3).map((p) => p.potency)).toEqual([420, 500, 600]);
    expect(gauge(result, SOUL)).toBe(100);
    expect(result.wasted[SOUL]).toBe(30);
    // two charges; the third use waits for the first to come back, 30 s after it whatever the speed
    expect(at(result, A.soulSlice, 2).error.code).toBe("notReady");
    const first = at(result, A.soulSlice, 0).at;
    const third = at(result, A.soulSlice, 2).at;
    expect((at(result, A.soulSlice, 2).error as { wait: number }).wait).toBeCloseTo(first + 30 - third, 6);
  });

  it("readies Gibbet and Gallows with Blood Stalk, each stronger after the other and from its side", () => {
    const reaver = status("soulReaver").index;
    expect(play([A.slice, A.gibbet]).placed[1].error).toEqual({ code: "status", status: reaver, stacks: 0 });
    const result = play([A.soulSlice, A.bloodStalk, A.gibbet, A.soulSlice, A.unveiledGallows, A.gallows, A.gallows]);
    expect(at(result, A.bloodStalk).potency).toBe(340);
    expect(at(result, A.gibbet).potency).toBe(560);
    expect(at(result, A.unveiledGallows).potency).toBe(440);
    expect(at(result, A.gallows, 0).potency).toBe(620);
    // Soul Reaver is spent
    expect(at(result, A.gallows, 1).error.code).toBe("status");
    expect(gauge(result, SHROUD)).toBe(20);
    // not from its side: 60 less
    const missed = play([A.soulSlice, A.bloodStalk, A.gibbet], (doc) => {
      doc.steps[2].o = { [POSITIONAL]: false };
    });
    expect(at(missed, A.gibbet).potency).toBe(500);
  });

  it("shows Unveiled Gibbet or Gallows in the place of Blood Stalk once one of them is ready", () => {
    const result = play([A.soulSlice, A.bloodStalk, A.gibbet, A.soulSlice, A.bloodStalk, A.unveiledGibbet, A.unveiledGallows]);
    expect(at(result, A.bloodStalk, 1).error).toMatchObject({ code: "status", status: status("enhancedGallows").index, not: true });
    expect(at(result, A.unveiledGibbet).error).toMatchObject({ code: "status", status: status("enhancedGibbet").index });
    expect(at(result, A.unveiledGallows).ok).toBe(true);
  });

  it("ends Soul Reaver with any other weaponskill, and Executioner too, which it shuts out", () => {
    const lost = play([A.soulSlice, A.bloodStalk, A.slice, A.gibbet]);
    expect(at(lost, A.gibbet).error.code).toBe("status");
    const two = play([A.soulSlice, A.gluttony, A.executionersGibbet, A.executionersGallows, A.executionersGibbet]);
    expect([at(two, A.executionersGibbet, 0).potency, at(two, A.executionersGallows).potency]).toEqual([760, 820]);
    expect(at(two, A.executionersGibbet, 1).error.code).toBe("status");
    expect(at(two, A.gluttony).potency).toBe(560);
    // Blood Stalk after Gluttony: Soul Reaver takes the place of Executioner
    const both = play([A.soulSlice, A.gluttony, A.soulSlice, A.bloodStalk, A.executionersGibbet, A.soulSlice]);
    expect(at(both, A.executionersGibbet).error.code).toBe("status");
  });

  it("holds Lemure Shroud and Void Shroud only while Enshrouded lasts, in reapings of 1.5 s", () => {
    // Plentiful Harvest pays for the Enshroud
    const steps = [A.slice, A.arcaneCircle, A.waxing, A.infernal, A.slice, A.plentifulHarvest];
    const result = play([...steps, A.enshroud, A.voidReaping, A.crossReaping, A.lemuresSlice, A.voidReaping, A.crossReaping, A.lemuresSlice, A.communio, A.voidReaping, A.slice]);
    expect(result.placed.filter((p) => !p.ok).map((p) => p.action.name.en)).toEqual(["Void Reaping"]);
    const times = [0, 1].map((n) => at(result, A.voidReaping, n).at);
    expect(at(result, A.crossReaping, 0).at - times[0]).toBeCloseTo(1.5, 6);
    // the first reaping is plain, the others each stronger after the other one
    expect([at(result, A.voidReaping, 0).potency, at(result, A.crossReaping, 0).potency, at(result, A.voidReaping, 1).potency]).toEqual([580, 640, 640]);
    expect(at(result, A.lemuresSlice, 1).potency).toBe(280);
    // Communio takes the last Lemure Shroud and ends Enshrouded: nothing is left of either gauge
    expect(at(result, A.communio).potency).toBe(1100);
    expect(at(result, A.voidReaping, 2).error.code).toBe("status");
    expect([gauge(result, LEMURE), gauge(result, VOID)]).toEqual([0, 0]);
    // without Ideal Host it takes 50 of the Shroud Gauge
    expect(play([A.slice, A.enshroud]).placed[1].error).toMatchObject({ code: "resource", resource: SHROUD, amount: 50, has: 0 });
    expect(play([A.slice, A.lemuresSlice]).placed[1].error).toMatchObject({ code: "resource", resource: VOID });
  });

  it("gives Plentiful Harvest six seconds after Arcane Circle, and with it a free Enshroud and Perfectio", () => {
    const sacrifice = status("immortalSacrifice").index;
    const early = play([A.slice, A.arcaneCircle, A.waxing, A.plentifulHarvest]);
    expect(at(early, A.plentifulHarvest).error).toEqual({ code: "status", status: sacrifice, stacks: 0 });
    const result = play([A.slice, A.arcaneCircle, A.waxing, A.infernal, A.slice, A.plentifulHarvest, A.enshroud, A.voidReaping, A.sacrificium, A.communio, A.perfectio, A.perfectio]);
    expect(at(result, A.plentifulHarvest).potency).toBe(1000);
    expect(at(result, A.plentifulHarvest).factor).toBeCloseTo(1.03, 6);
    expect(at(result, A.enshroud).ok).toBe(true);
    expect(at(result, A.sacrificium).potency).toBe(700);
    expect(at(result, A.perfectio, 0).potency).toBe(1300);
    expect(at(result, A.perfectio, 1).error.code).toBe("status");
    // without Plentiful Harvest, Communio grants no Perfectio
    expect(play([A.slice, A.perfectio]).placed[1].error.code).toBe("status");
  });

  it("keeps Death's Design up to a minute, and casts Soulsow at once only before the pull", () => {
    const result = play([A.shadowOfDeath, A.shadowOfDeath, A.shadowOfDeath, A.slice]);
    const design = result.spans.filter((s) => s.status === status("deathsDesign").index);
    // 30 s, 30 s more, then no further than 60 s from the third
    expect(design.length).toBe(1);
    expect(at(result, A.slice).factor).toBeCloseTo(1.1, 6);
    const doc = rotationOf(job, [A.harvestMoon, A.soulsow, A.slice]);
    doc.prepull = [{ a: A.soulsow, at: -5 }];
    const sown = simulate(job, doc);
    expect(sown.placed.find((p) => p.part === "prepull").cast).toBe(0);
    expect(at(sown, A.harvestMoon).potency).toBe(800);
    expect(sown.placed.filter((p) => p.action.id === A.soulsow)[1].cast).toBeCloseTo(5, 6);
  });

  it("plays the usual opener", () => {
    const result = simulate(job, exampleOf(job));
    expect(result.errors).toBe(0);
    expect(at(result, A.harpe).at).toBeCloseTo(-1.7, 6);
    expect(at(result, A.shadowOfDeath).at).toBeCloseTo(0.8, 6);
    expect([at(result, A.executionersGibbet).potency, at(result, A.executionersGallows).potency]).toEqual([760, 820]);
    expect(at(result, A.plentifulHarvest).potency).toBe(1000);
    expect(at(result, A.communio).ok).toBe(true);
    expect(at(result, A.perfectio).potency).toBe(1300);
    expect(at(result, A.gibbet).potency).toBe(620);
    expect(gauge(result, SOUL)).toBe(20);
  });
});
