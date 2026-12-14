import { loadRotationJob } from "./index";
import { expectedHitFactor, hitFactor } from "../formulas";
import { RawJob, RotationJob } from "../model";
import { ownBuffs } from "../partyBuffs";
import { PlacedStep, simulate, SimResult } from "../simulate";
import { exampleOf, rotationOf } from "../testing";
import data from "../data/MNK.json";

const A = {
  dragonKick: 74, leapingOpo: 36945, twinSnakes: 61, risingRaptor: 36946, demolish: 66, pouncingCoeurl: 36947, elixirBurst: 36948,
  risingPhoenix: 25768, celestial: 25765, phantomRush: 25769, windsReply: 36949, firesReply: 36950, perfectBalance: 69,
  riddleOfFire: 7395, brotherhood: 7396, riddleOfWind: 25766, forbiddenChakra: 3547, formShift: 4262, sixSidedStar: 16476,
};

describe("Monk rotation data", () => {
  let job: RotationJob;
  const tooltip = (id: number) => (data as RawJob).actions.find((a) => a.id === id).description;
  const play = (steps: number[], formShift = false): SimResult => {
    const doc = rotationOf(job, steps);
    if (formShift) {
      doc.prepull = [{ a: A.formShift, at: -5 }];
    }
    return simulate(job, doc);
  };
  const at = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action.id === id)[n];
  const resource = (id: string) => job.resources.find((r) => r.id === id).index;
  const gauge = (result: SimResult, id: string, time = Infinity) => result.series[resource(id)].filter(([t]) => t <= time + 1e-6).pop()[1];
  const status = (id: string) => job.statuses.find((s) => s.id === id);
  const cycle = [A.dragonKick, A.twinSnakes, A.demolish];

  beforeAll(async () => {
    job = await loadRotationJob("MNK");
  });

  it("says in its tooltips what the model says", () => {
    expect(tooltip(A.dragonKick)).toContain("Opo-opo Form Bonus: Grants a stack of Opo-opo's Fury");
    expect(tooltip(A.dragonKick)).toContain("Increases potency of Leaping Opo by 200");
    expect(tooltip(A.leapingOpo)).toContain("Opo-opo's Fury Potency: 460");
    expect(tooltip(A.leapingOpo)).toContain("Opo-opo Form Bonus: Guarantees a critical hit");
    expect(tooltip(A.twinSnakes)).toContain("Grants a stack of Raptor's Fury");
    expect(tooltip(A.twinSnakes)).toContain("Can only be executed when in raptor form");
    expect(tooltip(A.risingRaptor)).toContain("Raptor's Fury Potency: 540");
    expect(tooltip(A.demolish)).toContain("Grants 2 stacks of Coeurl's Fury");
    expect(tooltip(A.demolish)).toContain("Increases potency of Pouncing Coeurl by 150");
    expect(tooltip(A.pouncingCoeurl)).toContain("Flank Coeurl's Fury Potency: 520");
    expect(tooltip(A.pouncingCoeurl)).toContain("Can only be executed when in coeurl form");
    expect(tooltip(A.perfectBalance)).toContain("Grants 3 stacks of Perfect Balance");
    expect(tooltip(A.perfectBalance)).toContain("Changing to Raptor Form grants Opo-opo Chakra");
    expect(tooltip(A.perfectBalance)).toContain("when not under the effect of any Beast Chakra");
    expect(tooltip(A.perfectBalance)).toContain("Maximum Charges: 2");
    expect(tooltip(A.elixirBurst)).toContain("three of the same Beast Chakra");
    expect(tooltip(A.elixirBurst)).toContain("Opens the Lunar Nadi");
    expect(tooltip(A.risingPhoenix)).toContain("three distinct Beast Chakra");
    expect(tooltip(A.risingPhoenix)).toContain("Opens the Solar Nadi");
    expect(tooltip(A.phantomRush)).toContain("under the effect of Lunar Nadi and Solar Nadi, as well as three Beast Chakra");
    expect(tooltip(A.elixirBurst)).toContain("Grants Formless Fist");
    expect(tooltip(A.firesReply)).toContain("Grants Formless Fist");
    expect(tooltip(A.riddleOfFire)).toContain("Increases damage dealt by 15%");
    expect(tooltip(A.riddleOfFire)).toContain("Grants Fire's Rumination");
    expect(tooltip(A.riddleOfWind)).toContain("Reduces auto-attack delay by 50%");
    expect(tooltip(A.brotherhood)).toContain("Increases damage dealt by 5%");
    expect(tooltip(A.brotherhood)).toContain("Allows the opening of up to ten chakra");
    expect(tooltip(A.brotherhood)).toContain("Chance is 100% when you successfully land a weaponskill");
    expect(tooltip(A.forbiddenChakra)).toContain("under the effect of five Chakra");
    expect(tooltip(A.sixSidedStar)).toContain("Potency increases by 80 for each Chakra open");
    expect(status("riddleOfFire")).toMatchObject({ duration: 20, damage: 1.15 });
    expect(status("brotherhood")).toMatchObject({ duration: 20, damage: 1.05 });
    expect(status("riddleOfWind")).toMatchObject({ duration: 15, autoHaste: 50 });
    expect(job.resources[resource("chakra")]).toMatchObject({ max: 5, start: 5, maxWith: { max: 10 } });
    expect(job.def.haste).toBe(20);
    expect(ownBuffs(job)).toEqual(["MNK.brotherhood"]);
  });

  it("shortens the global cooldown and auto-attacks by a fifth, and auto-attacks by half more under Riddle of Wind", () => {
    const result = play([A.dragonKick, A.twinSnakes, A.riddleOfWind, A.demolish, ...cycle, ...cycle, ...cycle, ...cycle]);
    const gcds = result.placed.filter((p) => p.action.gcd).map((p) => p.at);
    expect(gcds[1] - gcds[0]).toBeCloseTo(2, 6);
    const autos = result.events.filter((e) => e.kind === "auto").map((e) => e.at);
    expect(autos[1] - autos[0]).toBeCloseTo(2.56 * 0.8, 6);
    // Riddle of Wind at 2.5 s, for 15 s
    const during = autos.filter((t) => t > 3.5 && t < 17);
    expect(during[2] - during[1]).toBeCloseTo(2.56 * 0.8 * 0.5, 6);
    const after = autos.filter((t) => t > 18.8);
    expect(after[1] - after[0]).toBeCloseTo(2.56 * 0.8, 6);
  });

  it("needs the raptor form for Twin Snakes and the coeurl form for Demolish", () => {
    const raptor = status("raptorForm").index;
    const coeurl = status("coeurlForm").index;
    expect(play([A.twinSnakes]).placed[0].error).toEqual({ code: "status", status: raptor, stacks: 0 });
    expect(play([A.dragonKick, A.demolish]).placed[1].error).toEqual({ code: "status", status: coeurl, stacks: 0 });
    const result = play([...cycle, ...cycle]);
    expect(result.errors).toBe(0);
    // each form ends the one before it
    const spans = (id: string) => result.spans.filter((s) => s.status === status(id).index).map((s) => [s.from, s.to]);
    expect(spans("raptorForm")[0]).toEqual([0, 2]);
    expect(spans("coeurlForm")[0]).toEqual([2, 4]);
    expect(spans("opoForm")[0]).toEqual([4, 6]);
  });

  it("lets any weaponskill come next under Formless Fist, with the bonus of its form", () => {
    const shifted = play([A.demolish, A.dragonKick], true);
    expect(shifted.errors).toBe(0);
    // Formless Fist is spent by the first: the second is in the opo-opo form Demolish left
    expect(gauge(shifted, "opoFury")).toBe(1);
    // without a form Dragon Kick grants no Fury
    expect(gauge(play([A.dragonKick]), "opoFury")).toBe(0);
    expect(gauge(play([A.dragonKick], true), "opoFury")).toBe(1);
  });

  it("makes Leaping Opo a critical hit in its form, and 200 stronger with Opo-opo's Fury", () => {
    const plain = play([A.leapingOpo]);
    expect(plain.placed[0].potency).toBe(260);
    expect(plain.placed[0].factor).toBeCloseTo(1, 6);
    const result = play([...cycle, A.leapingOpo, A.twinSnakes, A.demolish, A.leapingOpo], true);
    expect(at(result, A.leapingOpo, 0).potency).toBe(460);
    expect(at(result, A.leapingOpo, 1).potency).toBe(260);
    const sure = hitFactor(result.cfg.scale, 0, 0, true, false) / expectedHitFactor(result.cfg.scale);
    expect(at(result, A.leapingOpo, 1).factor).toBeCloseTo(sure, 6);
  });

  it("spends a Fury of the raptor and of the coeurl on the weaponskill its tooltip names", () => {
    const result = play([...cycle, A.dragonKick, A.risingRaptor, A.pouncingCoeurl, A.dragonKick, A.risingRaptor, A.pouncingCoeurl, A.dragonKick, A.twinSnakes, A.pouncingCoeurl]);
    expect(result.errors).toBe(0);
    expect([0, 1].map((n) => at(result, A.risingRaptor, n).potency)).toEqual([540, 340]);
    // from the flank: 370, and 150 more for each of the two stacks Demolish gave
    expect([0, 1, 2].map((n) => at(result, A.pouncingCoeurl, n).potency)).toEqual([520, 520, 370]);
    expect(at(result, A.demolish).potency).toBe(420);
  });

  it("opens a Beast Chakra with each weaponskill under Perfect Balance, whatever the form", () => {
    const same = play([A.dragonKick, A.perfectBalance, A.leapingOpo, A.dragonKick, A.leapingOpo, A.elixirBurst, A.twinSnakes], true);
    expect(same.errors).toBe(0);
    expect(at(same, A.elixirBurst).potency).toBe(900);
    expect(gauge(same, "lunar")).toBe(1);
    expect(gauge(same, "opoChakra", 6.5)).toBe(3);
    expect(gauge(same, "opoChakra")).toBe(0);
    // the blitz grants Formless Fist: Twin Snakes needs no raptor form after it
    expect(at(same, A.twinSnakes).ok).toBe(true);
    // under Perfect Balance the form does not change, and Leaping Opo is a critical hit
    expect(at(same, A.leapingOpo, 0).factor).toBeGreaterThan(1.3);
  });

  it("shows the blitz of the Beast Chakra that are open", () => {
    const three = [A.twinSnakes, A.demolish, A.leapingOpo];
    const distinct = play([A.dragonKick, A.perfectBalance, ...three, A.elixirBurst, A.risingPhoenix], true);
    expect(at(distinct, A.elixirBurst).error).toMatchObject({ code: "resource", amount: 1, has: 3 });
    expect(at(distinct, A.risingPhoenix).potency).toBe(900);
    expect(gauge(distinct, "solar")).toBe(1);
    const two = play([A.dragonKick, A.perfectBalance, A.twinSnakes, A.demolish, A.demolish, A.risingPhoenix, A.celestial], true);
    expect(at(two, A.risingPhoenix).error).toMatchObject({ code: "resource", amount: 3, has: 2 });
    expect(at(two, A.celestial).potency).toBe(600);
    // no blitz without three Beast Chakra
    expect(play([A.dragonKick, A.elixirBurst]).placed[1].error).toMatchObject({ code: "resource", amount: 3, has: 0 });
  });

  it("does not take Perfect Balance while a Beast Chakra is open", () => {
    const result = play([A.dragonKick, A.perfectBalance, A.leapingOpo, A.dragonKick, A.leapingOpo, A.perfectBalance, A.elixirBurst, A.perfectBalance], true);
    expect(at(result, A.perfectBalance, 1).error).toEqual({ code: "gauge", resource: resource("beast") });
    expect(at(result, A.perfectBalance, 2).ok).toBe(true);
  });

  it("shows Phantom Rush once both Nadi are open, in the place of the other blitzes", () => {
    const opo = [A.leapingOpo, A.dragonKick, A.leapingOpo];
    const three = [A.twinSnakes, A.demolish, A.leapingOpo];
    const filler = [A.dragonKick, A.twinSnakes, A.demolish, A.dragonKick, A.twinSnakes, A.demolish, A.dragonKick, A.twinSnakes, A.demolish, A.dragonKick];
    const steps = [
      A.dragonKick, A.perfectBalance, ...opo, A.elixirBurst, A.phantomRush, A.perfectBalance, ...three, A.risingPhoenix,
      ...filler, ...filler, A.perfectBalance, ...opo, A.elixirBurst, A.phantomRush, A.dragonKick,
    ];
    const result = play(steps, true);
    // only the Lunar Nadi is open: no Phantom Rush yet
    expect(at(result, A.phantomRush, 0).error).toMatchObject({ code: "resource", resource: resource("beast") });
    expect(at(result, A.risingPhoenix).ok).toBe(true);
    expect(at(result, A.elixirBurst, 1).error).toEqual({ code: "gauge", resource: resource("lunar"), full: true });
    expect(at(result, A.phantomRush, 1).potency).toBe(1500);
    expect([gauge(result, "lunar"), gauge(result, "solar")]).toEqual([0, 0]);
  });

  it("opens a chakra on a critical hit, and one more with each weaponskill under Brotherhood", () => {
    const rate = simulate(job, rotationOf(job, [])).cfg.scale.criticalRate;
    const start = play([A.dragonKick, A.forbiddenChakra, A.twinSnakes, A.demolish, A.forbiddenChakra]);
    // five at the pull; Dragon Kick's chance of one is lost over the cap
    expect(at(start, A.forbiddenChakra, 0).ok).toBe(true);
    expect(gauge(start, "chakra", 2.5)).toBeCloseTo(rate, 6);
    expect(at(start, A.forbiddenChakra, 1).error).toMatchObject({ code: "resource", amount: 5 });
    // Leaping Opo in its form always opens one
    const opo = play([A.dragonKick, A.forbiddenChakra, A.twinSnakes, A.demolish, A.leapingOpo]);
    expect(gauge(opo, "chakra")).toBeCloseTo(2 * rate + 1, 6);
    // under Brotherhood: one for each weaponskill, half a chakra a second from the party, and room for ten
    const brothers = play([A.dragonKick, A.forbiddenChakra, A.brotherhood, A.twinSnakes, A.demolish, A.dragonKick, A.twinSnakes, A.demolish, A.dragonKick, A.twinSnakes]);
    // Brotherhood at 1 s: by 2.1 s Twin Snakes has opened one and its chance of one, the party half a chakra
    expect(gauge(brothers, "chakra", 2.1)).toBeCloseTo(1.5 + rate, 6);
    expect(gauge(brothers, "chakra", 15.5)).toBeGreaterThan(9.9);
    expect(gauge(brothers, "chakra", 15.5)).toBeLessThanOrEqual(10);
  });

  it("deals 80 more with Six-sided Star for each chakra, and closes them all", () => {
    const result = play([A.sixSidedStar, A.dragonKick]);
    expect(result.placed[0].potency).toBe(780 + 5 * 80);
    expect(gauge(result, "chakra", 1)).toBe(0);
    // its recast of 5 s, a fifth shorter, holds every weaponskill
    expect(result.placed[1].at).toBeCloseTo(4, 6);
  });

  it("gives Wind's Reply and Fire's Reply once for each Riddle", () => {
    const result = play([A.dragonKick, A.riddleOfFire, A.riddleOfWind, A.windsReply, A.firesReply, A.windsReply, A.demolish]);
    expect(at(result, A.windsReply, 0).potency).toBe(1040);
    expect(at(result, A.firesReply).potency).toBe(1400);
    expect(at(result, A.firesReply).factor).toBeCloseTo(1.15, 6);
    expect(at(result, A.windsReply, 1).error.code).toBe("status");
    // Fire's Reply grants Formless Fist
    expect(at(result, A.demolish).ok).toBe(true);
  });

  it("plays The Balance's four openers, each with its first blitz", () => {
    const names = job.def.openers.map((o) => o.name);
    expect(names).toEqual(["Double Lunar, buffs at 5 s", "Double Lunar, buffs at 7 s", "Solar Lunar, buffs at 5 s", "Solar Lunar, buffs at 7 s"]);
    const played = names.map((_, i) => simulate(job, exampleOf(job, i)));
    played.forEach((result) => expect(result.errors).toBe(0));
    const blitzes = (result: SimResult) => result.placed.filter((p) => [A.elixirBurst, A.risingPhoenix].includes(p.action.id)).map((p) => p.action.id);
    expect(blitzes(played[0])).toEqual([A.elixirBurst, A.elixirBurst]);
    expect(blitzes(played[2])).toEqual([A.risingPhoenix, A.elixirBurst]);
    // Brotherhood before the 4th weaponskill, or before the 5th
    expect(at(played[0], A.brotherhood).at).toBeLessThan(6);
    expect(at(played[1], A.brotherhood).at).toBeGreaterThan(6);
    expect(at(played[1], A.brotherhood).at).toBeLessThan(8);
    // every Dragon Kick grants Opo-opo's Fury, every Leaping Opo spends it as a critical hit
    played.forEach((result) => {
      result.placed.filter((p) => p.action.id === A.leapingOpo).forEach((p) => expect(p.potency).toBe(460));
    });
  });
});
