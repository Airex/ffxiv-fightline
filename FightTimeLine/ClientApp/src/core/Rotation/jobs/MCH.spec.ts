import { loadRotationJob } from "./index";
import { POTION, RawJob, RotationJob } from "../model";
import { PlacedStep, simulate, SimResult } from "../simulate";
import { exampleOf, rotationOf } from "../testing";
import data from "../data/MCH.json";

const A = {
  split: 7411, slug: 7412, clean: 7413, drill: 16498, anchor: 16500, saw: 25788, excavator: 36981, field: 36982, blazing: 36978,
  scattergun: 25786, crossbow: 16497, bioblaster: 16499, reassemble: 2876, hypercharge: 17209, stabilizer: 7414, wildfire: 2878,
  detonator: 16766, doubleCheck: 36979, checkmate: 36980, queen: 16501, overdrive: 16502,
};
const COMBO = [A.split, A.slug, A.clean];

describe("Machinist rotation data", () => {
  let job: RotationJob;
  const tooltip = (id: number) => (data as RawJob).actions.find((a) => a.id === id).description;
  const status = (id: string) => job.statuses.find((s) => s.id === id);
  const resource = (id: string) => job.resources.find((r) => r.id === id).index;
  const play = (steps: number[], speed = 420, prepull: { a: number; at: number }[] = []): SimResult => {
    const doc = rotationOf(job, steps);
    doc.settings.stats = { ...doc.settings.stats, speed };
    doc.prepull = prepull;
    return simulate(job, doc);
  };
  const at = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action.id === id)[n];
  const gauge = (result: SimResult, id: string, time: number) => result.series[resource(id)].filter(([t]) => t <= time + 1e-6).pop()[1];
  /** The pet's hits, as [seconds after the call, potency]. */
  const queenHits = (result: SimResult) => {
    const called = at(result, A.queen).at;
    return result.events.filter((e) => e.kind === "pet").map((e) => [+(e.at - called).toFixed(2), +e.potency.toFixed(6)]);
  };

  beforeAll(async () => {
    job = await loadRotationJob("MCH");
  });

  it("continues the combo from the level 100 actions, with the Heat and Battery of the tooltips", () => {
    expect(tooltip(A.split)).toContain("Additional Effect: Increases Heat Gauge by 5");
    expect(tooltip(A.slug)).toContain("Combo Action: Heated Split Shot");
    expect(tooltip(A.slug)).toContain("Combo Bonus: Increases Heat Gauge by 5");
    expect(tooltip(A.clean)).toContain("Combo Action: Heated Slug Shot");
    expect(tooltip(A.clean)).toContain("Combo Bonus: Increases Battery Gauge by 10");
    expect(job.byId.get(A.slug).comboFrom).toBe(A.split);
    expect(job.byId.get(A.clean).comboFrom).toBe(A.slug);
    const result = play(COMBO);
    expect(result.placed.map((p) => p.potency)).toEqual([220, 320, 420]);
    expect(gauge(result, "heat", 6)).toBe(15);
    expect(gauge(result, "battery", 6)).toBe(10);
  });

  it("fills 20 Battery with Air Anchor, Chain Saw and Excavator, which needs Excavator Ready", () => {
    for (const id of [A.anchor, A.saw, A.excavator]) {
      expect(tooltip(id), String(id)).toContain("Increases Battery Gauge by 20");
    }
    expect(tooltip(A.saw)).toContain("Grants Excavator Ready");
    expect(tooltip(A.saw)).toContain("Duration: 30s");
    expect(tooltip(A.excavator)).toContain("Can only be executed while under the effect of Excavator Ready");
    expect(job.byId.get(A.anchor)).toMatchObject({ gcd: true, recast: 40 });
    expect(job.byId.get(A.saw)).toMatchObject({ gcd: true, recast: 60 });
    const result = play([A.anchor, A.saw, A.excavator, A.excavator]);
    expect(gauge(result, "battery", 6)).toBe(60);
    expect(at(result, A.excavator, 1).error).toEqual({ code: "status", status: status("excavatorReady").index, stacks: 0 });
    expect(play([A.excavator]).placed[0].error.code).toBe("status");
  });

  it("gives Drill and Bioblaster two charges on one recast", () => {
    expect(tooltip(A.drill)).toContain("Maximum Charges: 2");
    expect(tooltip(A.drill)).toContain("Shares a recast timer with Bioblaster");
    expect(job.byId.get(A.drill).cd).toBe(job.byId.get(A.bioblaster).cd);
    expect(job.byId.get(A.drill)).toMatchObject({ charges: 2, recast: 20 });
    const result = play([A.drill, A.bioblaster, A.drill]);
    expect(result.placed.map((p) => p.ok)).toEqual([true, true, false]);
  });

  it("makes the next weaponskill a critical direct hit under Reassembled, but not Full Metal Field", () => {
    expect(tooltip(A.reassemble)).toContain("Guarantees that next weaponskill is a critical direct hit");
    expect(tooltip(A.reassemble)).toContain("Duration: 5s");
    expect(tooltip(A.reassemble)).toContain("Maximum Charges: 2");
    expect(tooltip(A.field)).toContain("This action is not affected by Reassemble");
    const sure = play([A.split, A.reassemble, A.drill, A.drill]);
    expect(at(sure, A.drill).factor / at(sure, A.split).factor).toBeGreaterThan(1.5);
    // spent by the first: the second is an ordinary hit
    expect(at(sure, A.drill, 1).factor).toBeCloseTo(at(sure, A.split).factor, 6);
    // Full Metal Field leaves it for the next weaponskill
    const field = play([A.split, A.stabilizer, A.reassemble, A.field, A.drill]);
    expect(field.errors).toBe(0);
    expect(at(field, A.drill).factor).toBeCloseTo(at(sure, A.drill).factor, 6);
  });

  it("keeps Reassembled from 5 s before the pull for the weaponskill at the pull, the moment it ends", () => {
    const pulled = play([A.anchor, A.drill], 420, [{ a: A.reassemble, at: -5 }]);
    expect(pulled.errors).toBe(0);
    expect(at(pulled, A.anchor).at).toBe(0);
    expect(at(pulled, A.anchor).factor / at(pulled, A.drill).factor).toBeGreaterThan(1.5);
    // a moment later it is over
    const late = play([A.anchor], 420, [{ a: A.reassemble, at: -5.1 }]);
    expect(at(late, A.anchor).factor).toBeCloseTo(at(pulled, A.drill).factor, 6);
  });

  it("takes 50 Heat for Hypercharge, or Hypercharged, and grants five Overheated", () => {
    const text = tooltip(A.hypercharge);
    expect(text).toContain("Heat Gauge Cost: 50");
    expect(text).toContain("Grants 5 stacks of Overheated");
    expect(text).toContain("Duration: 10s");
    expect(tooltip(A.stabilizer)).toContain("Grants Hypercharged");
    expect(status("overheated")).toMatchObject({ stacks: 5, duration: 10 });
    // three combos are 45 Heat: not enough; a fourth makes 60
    const short = play([...COMBO, ...COMBO, ...COMBO, A.hypercharge]);
    expect(short.placed[9].error).toEqual({ code: "resource", resource: resource("heat"), amount: 50, has: 45 });
    const paid = play([...COMBO, ...COMBO, ...COMBO, ...COMBO, A.hypercharge, A.blazing]);
    expect(paid.errors).toBe(0);
    expect(gauge(paid, "heat", 31)).toBe(10);
    // Hypercharged pays, and is spent; Hypercharge cannot be used while Overheated is up
    const free = play([A.split, A.stabilizer, A.hypercharge, A.blazing, A.blazing, A.blazing, A.blazing, A.blazing, A.blazing]);
    expect(free.placed.map((p) => p.ok)).toEqual([true, true, true, true, true, true, true, true, false]);
    expect(gauge(free, "heat", 10)).toBe(5);
    expect(free.spans.filter((s) => s.status === status("hypercharged").index)[0].to).toBeCloseTo(at(free, A.hypercharge).at, 6);
    // (its recast is as long as Overheated lasts: the game shows Blazing Shot's button in its place then)
    expect(job.byId.get(A.hypercharge).requires).toMatchObject([{ status: status("overheated").index, not: true }]);
  });

  it("takes 1.5 s for Blazing Shot, whatever the speed, with 20 potency more and 15 s off Double Check and Checkmate", () => {
    const text = tooltip(A.blazing);
    expect(text).toContain("Can only be executed when firearm is Overheated");
    expect(text).toContain("Reduces the recast time of both Double Check and Checkmate by 15s");
    expect(tooltip(A.hypercharge)).toContain("Overheated Effect: Increases the potency of single-target weaponskills by 20");
    expect(play([A.blazing]).placed[0].error.code).toBe("status");
    for (const speed of [420, 837]) {
      const result = play([A.split, A.stabilizer, A.hypercharge, A.blazing, A.blazing, A.split], speed);
      expect(at(result, A.blazing, 1).at - at(result, A.blazing).at).toBeCloseTo(1.5, 6);
      expect(at(result, A.blazing).potency).toBe(260);
    }
    // three charges of each at 30 s: the fourth is back 15 s sooner for each Blazing Shot
    const checks = [A.doubleCheck, A.checkmate];
    const three = [A.split, ...checks, A.split, ...checks, A.split, ...checks];
    const without = play([...three, A.split, A.stabilizer, A.hypercharge, A.split, A.split, ...checks]);
    expect(at(without, A.doubleCheck, 3).error.code).toBe("notReady");
    expect(at(without, A.checkmate, 3).error.code).toBe("notReady");
    const shortened = play([...three, A.split, A.stabilizer, A.hypercharge, A.blazing, A.blazing, ...checks]);
    expect(shortened.errors).toBe(0);
  });

  it("adds Overheated's 20 to a weaponskill that hits one enemy, not to one that hits all", () => {
    const result = play([A.split, A.stabilizer, A.hypercharge, A.drill, A.scattergun]);
    expect(at(result, A.drill).potency).toBe(680);
    expect(at(result, A.scattergun).potency).toBe(130);
  });

  it("counts six weaponskills under Wildfire and deals 240 for each when it ends, or at once with Detonator", () => {
    const text = tooltip(A.wildfire);
    expect(text).toContain("Potency is increased by 240 for each of your own weaponskills you land prior to the end of the effect");
    expect(text).toContain("Can be stacked up to 6 times");
    expect(text).toContain("Duration: 10s");
    expect(tooltip(A.detonator)).toContain("Ends the effect of Wildfire, dealing damage to the target");
    expect(status("wildfire")).toMatchObject({ duration: 10, detonate: { potency: 240, max: 6 } });
    // four Blazing Shots, Drill and Air Anchor land in its ten seconds: the seventh does not count
    const full = play([A.split, A.stabilizer, A.hypercharge, A.blazing, A.wildfire, A.blazing, A.blazing, A.blazing, A.blazing, A.drill, A.anchor, A.split]);
    expect(full.errors).toBe(0);
    expect(at(full, A.anchor).at).toBeLessThan(at(full, A.wildfire).at + 10);
    expect(at(full, A.wildfire).potency).toBe(1440);
    const fire = full.events.filter((e) => e.src === full.placed.indexOf(at(full, A.wildfire)));
    expect(fire.map((e) => e.at)).toEqual([at(full, A.wildfire).at + 10]);
    const early = play([A.split, A.wildfire, A.slug, A.clean, A.detonator, A.split]);
    expect(early.errors).toBe(0);
    expect(at(early, A.wildfire).potency).toBe(480);
    expect(early.spans.find((s) => s.status === status("wildfire").index).to).toBeCloseTo(at(early, A.detonator).at, 6);
    expect(play([A.split, A.detonator]).placed[1].error.code).toBe("status");
  });

  it("counts the Blazing Shot that lands as Wildfire ends: the opener's window gets six", () => {
    const result = simulate(job, exampleOf(job));
    expect(result.errors).toBe(0);
    const fire = at(result, A.wildfire);
    const shots = result.placed.filter((p) => p.action.id === A.blazing && p.at > fire.at && p.at <= fire.at + 10 + 1e-6);
    expect(shots.length).toBe(5);
    expect(shots[4].at).toBeCloseTo(fire.at + 10, 6);
    // Full Metal Field and the five Blazing Shots
    expect(fire.potency).toBe(1440);
  });

  it("deals Wildfire with the buffs of the moment it ends, as damage over time and never a critical or direct hit", () => {
    const plain = play([A.split, A.wildfire, A.slug, A.clean, A.split, A.slug, A.clean]);
    const fire = (result: SimResult) => result.events.find((e) => e.src === result.placed.indexOf(at(result, A.wildfire)));
    expect(fire(plain).kind).toBe("dot");
    expect(fire(plain).damage).toBeCloseTo(fire(plain).potency * plain.cfg.scale.dot[0], 6);
    // the potion taken after Wildfire, up when it ends, counts
    const potion = play([A.split, A.wildfire, A.slug, POTION, A.clean, A.split, A.slug, A.clean]);
    expect(fire(potion).damage).toBeCloseTo(fire(potion).potency * potion.cfg.scale.dot[1], 6);
  });

  it("cannot use Barrel Stabilizer before the pull", () => {
    expect(tooltip(A.stabilizer)).toContain("Can only be executed while in combat");
    expect(play([A.split], 420, [{ a: A.stabilizer, at: -2 }]).placed[0].error).toEqual({ code: "combat" });
    expect(play([A.split, A.stabilizer]).errors).toBe(0);
  });

  it("calls the Queen with all the Battery, at least 50, her hits growing in a straight line to twice at 100", () => {
    const text = tooltip(A.queen);
    expect(text).toContain("Battery Gauge Cost: 50");
    expect(text).toContain("Consumes Battery Gauge upon execution");
    expect(tooltip(16504)).toContain("potency of 120");
    expect(tooltip(16504)).toContain("up to a maximum of 240");
    expect(tooltip(16503)).toContain("potency of 340");
    expect(tooltip(16503)).toContain("up to a maximum of 680");
    expect(tooltip(25787)).toContain("potency of 390");
    expect(tooltip(25787)).toContain("up to a maximum of 780");
    expect(job.byId.get(A.queen).hits.map((h) => h.potency)).toEqual([120, 120, 120, 120, 120, 340, 390]);
    expect(play([A.anchor, A.saw, A.queen]).placed[2].error).toEqual({ code: "resource", resource: resource("battery"), amount: 50, has: 40 });
    const tools = [A.anchor, A.saw, A.excavator];
    const fifty = play([...tools, A.queen, A.split, A.split, A.split, A.split, A.split, A.split, A.split]);
    expect(gauge(fifty, "battery", 8)).toBe(0);
    // 60 Battery: a fifth of the way from 50 to 100
    expect(queenHits(fifty)).toEqual([[5.6, 144], [7.1, 144], [8.6, 144], [10.1, 144], [11.6, 144], [13.6, 408], [16.1, 468]]);
    const full = play([...tools, ...COMBO, ...COMBO, ...COMBO, ...COMBO, A.queen, A.split, A.split, A.split, A.split, A.split, A.split, A.split]);
    expect(gauge(full, "battery", 37)).toBe(0);
    expect(queenHits(full).map(([, potency]) => potency)).toEqual([240, 240, 240, 240, 240, 680, 780]);
    // she is out until her last hit, and not called again before (16 s: no Battery for her comes so soon)
    expect(job.byId.get(A.queen).requires).toMatchObject([{ status: status("queen").index, not: true }]);
    expect(status("queen").duration).toBe(16.1);
    expect(fifty.spans.find((s) => s.status === status("queen").index).to - at(fifty, A.queen).at).toBeCloseTo(16.1, 6);
  });

  it("drops the Queen's Arm Punches still to come with Queen Overdrive and brings Pile Bunker and Crowned Collider forward", () => {
    expect(tooltip(A.overdrive)).toContain("Orders the Automaton Queen to use Pile Bunker");
    const result = play([A.anchor, A.saw, A.excavator, A.queen, A.split, A.split, A.split, A.overdrive, A.split, A.split]);
    expect(result.errors).toBe(0);
    const cut = at(result, A.overdrive).at - at(result, A.queen).at;
    expect(queenHits(result)).toEqual([[5.6, 144], [7.1, 144], [+cut.toFixed(2), 408], [+(cut + 2.5).toFixed(2), 468]]);
    expect(result.spans.find((s) => s.status === status("queen").index).to).toBeCloseTo(at(result, A.overdrive).at + 2.5, 6);
    expect(play([A.split, A.overdrive]).placed[1].error.code).toBe("status");
  });

  it("leaves out what level 100 replaced, and what only moves damage", () => {
    for (const id of [2866, 2868, 2873, 2872, 7410, 2874, 2890, 2864, 7415]) {
      expect(job.byId.get(id), String(id)).toBeUndefined();
    }
    for (const id of [A.detonator, A.overdrive, 7418]) {
      expect(job.byId.get(id).utility, String(id)).toBe(true);
    }
  });
});
