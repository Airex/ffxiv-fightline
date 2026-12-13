import { loadRotationJob } from "./index";
import { emptyRotation, POTION, RawJob, RotationJob } from "../model";
import { expectedHitFactor, hitFactor } from "../formulas";
import { fill } from "../optimize";
import { partyBuffsFor } from "../partyBuffs";
import { PlacedStep, simulate, SimResult } from "../simulate";
import { rotationOf } from "../testing";
import data from "../data/DNC.json";

const A = {
  cascade: 15989, fountain: 15990, reverse: 15991, fountainfall: 15992, saber: 16005, dawn: 36985, tillana: 25790, lastDance: 36983,
  starfall: 25792, standardStep: 15997, standardFinish: 16192, finishingMove: 36984, technicalStep: 15998, technicalFinish: 16196,
  fanDance: 16007, fanDance2: 16008, fanDance3: 16009, fanDance4: 25791, flourish: 16013, devilment: 16011, closedPosition: 16006,
  peloton: 7557,
};

describe("Dancer rotation data", () => {
  let job: RotationJob;
  /** The tooltip of an action, its lines joined by " / ". */
  const tooltip = (id: number) => (data as RawJob).actions.find((a) => a.id === id).description.split("\n").join(" / ");
  const status = (id: string) => job.statuses.find((s) => s.id === id);
  const resource = (id: string) => job.resources.find((r) => r.id === id).index;
  const play = (steps: number[], prepull: { a: number; at: number }[] = [], speed?: number): SimResult => {
    const doc = rotationOf(job, steps);
    doc.prepull = prepull;
    if (speed) {
      doc.settings.stats = { ...doc.settings.stats, speed };
    }
    return simulate(job, doc);
  };
  const at = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action?.id === id)[n];
  const gauge = (result: SimResult, id: string, time: number) => result.series[resource(id)].filter(([t]) => t <= time + 1e-6).pop()[1];
  const spans = (result: SimResult, id: string) => result.spans.filter((s) => s.status === status(id).index).map((s) => [+s.from.toFixed(6), +s.to.toFixed(6)]);
  /** When a status was granted, and how long it lasts. */
  const granted = (result: SimResult, id: string) => [...spans(result, id).map(([from]) => from), status(id).duration];
  const ups = (result: SimResult, time: number) => result.spans.filter((s) => s.from <= time + 1e-6 && s.to > time + 1e-6).map((s) => job.statuses[s.status].id);
  /** Cascade, Fountain twice: a Silken Symmetry and a Silken Flow, then Reverse Cascade and Fountainfall, which make a feather. */
  const feather = [A.cascade, A.fountain, A.cascade, A.fountain, A.reverse, A.fountainfall];

  beforeAll(async () => {
    job = await loadRotationJob("DNC");
  });

  it("grants Silken Symmetry on every second Cascade and Silken Flow on every second comboed Fountain", () => {
    expect(tooltip(A.cascade)).toContain("Additional Effect: 50% chance of granting Silken Symmetry / Duration: 30s");
    expect(tooltip(A.fountain)).toContain("Combo Bonus: 50% chance of granting Silken Flow / Duration: 30s");
    expect(job.byId.get(A.cascade).grant).toMatchObject([{ status: status("silkenSymmetry").index, chance: 0.5 }]);
    expect(job.byId.get(A.fountain).comboGrant).toMatchObject([{ status: status("silkenFlow").index, chance: 0.5 }]);
    // one counter for each status, shared with the twins for several enemies
    expect(job.procs.filter((p) => p.startsWith("grant:")).sort()).toEqual(["grant:silkenFlow", "grant:silkenSymmetry", "grant:threefoldFanDance"]);
    const symmetry = play([A.cascade, A.cascade, A.reverse, A.reverse]);
    expect(spans(symmetry, "silkenSymmetry")).toEqual([[2.5, 5]]);
    expect(symmetry.placed.map((p) => p.ok)).toEqual([true, true, true, false]);
    // a Fountain that does not continue the combo has no chance
    const flow = play([A.fountain, A.fountain, A.cascade, A.fountain, A.cascade, A.fountain, A.fountainfall]);
    expect(spans(flow, "silkenFlow")).toEqual([[12.5, 15]]);
    // a proc that comes while its status is up only grants it again: one Reverse Cascade for four Cascades
    const wasted = play([A.cascade, A.cascade, A.cascade, A.cascade, A.reverse, A.reverse]);
    expect(spans(wasted, "silkenSymmetry")).toEqual([[2.5, 10]]);
    expect(at(wasted, A.reverse, 1).ok).toBe(false);
  });

  it("needs a Symmetry for Reverse Cascade and a Flow for Fountainfall, spends the Silken one first, and makes a feather on every second", () => {
    expect(tooltip(A.reverse)).toContain("Can only be executed while under the effect of Silken Symmetry or Flourishing Symmetry");
    expect(tooltip(A.fountainfall)).toContain("Can only be executed while under the effect of Silken Flow or Flourishing Flow");
    for (const id of [A.reverse, A.fountainfall, 15995, 15996]) {
      expect(tooltip(id), String(id)).toContain("Additional Effect: 50% chance of granting a Fourfold Feather");
    }
    expect(job.procs.filter((p) => p.startsWith(`gain:${resource("feathers")}:`)).length).toBe(1);
    expect(play([A.reverse, A.fountainfall]).placed.map((p) => p.error?.code)).toEqual(["status", "status"]);
    // Silken Symmetry at 2.5 s, Flourish's at 3 s: the first Reverse Cascade spends the Silken one
    const both = play([A.cascade, A.cascade, A.flourish, A.reverse, A.reverse, A.reverse]);
    expect(both.placed.map((p) => p.ok)).toEqual([true, true, true, true, true, false]);
    expect(spans(both, "silkenSymmetry")).toEqual([[2.5, 5]]);
    expect(spans(both, "flourishingSymmetry")).toEqual([[3, 7.5]]);
    // a feather on the second of them
    const one = play(feather);
    expect(one.series[resource("feathers")].map(([t, v]) => [t, v])).toEqual([[0, 0], [12.5, 1]]);
    // four is the most: the fifth is lost
    expect(job.resources[resource("feathers")].max).toBe(4);
    const five = play([...feather, ...feather, ...feather, ...feather, ...feather]);
    expect(five.errors).toBe(0);
    expect(gauge(five, "feathers", 80)).toBe(4);
    expect(five.wasted[resource("feathers")]).toBe(1);
  });

  it("dances Standard Step as one step of 3.5 s that speed does not shorten, and then only its finish", () => {
    const step = tooltip(A.standardStep);
    expect(step).toContain("Begin dancing, granting yourself Standard Step. / Duration: 15s");
    expect(step).toContain("Only Standard Finish, En Avant, Curing Waltz, Shield Samba, step actions, role actions, Sprint, and Limit Break can be performed while dancing");
    expect(tooltip(A.standardFinish)).toContain("2 Steps: 850");
    expect(tooltip(A.standardFinish)).toContain("2 Steps: 5% / Duration: 60s / Additional Effect: Grants Last Dance Ready / Duration: 30s");
    for (const speed of [420, 2000]) {
      const result = play([A.standardStep, A.standardFinish, A.cascade], [], speed);
      expect(result.errors).toBe(0);
      expect(result.placed.map((p) => p.at)).toEqual([0, 3.5, 5]);
    }
    const result = play([A.cascade, A.standardStep, A.standardFinish, A.cascade]);
    expect(at(result, A.standardFinish).potency).toBe(850);
    expect(spans(result, "standardStep")).toEqual([[2.5, 6]]);
    expect(granted(result, "standardFinish")).toEqual([6, 60]);
    expect(granted(result, "lastDanceReady")).toEqual([6, 30]);
    expect(ups(result, 7)).toContain("esprit");
    // Standard Finish: 5% more damage, not on the finish itself
    expect(at(result, A.cascade, 1).factor / at(result, A.cascade, 0).factor).toBeCloseTo(1.05, 6);
    expect(at(result, A.standardFinish).factor).toBeCloseTo(at(result, A.cascade, 0).factor, 6);
    // while dancing: no other weaponskill, no damage ability; a role action and the potion are fine
    const dancing = play([A.standardStep, A.devilment, A.peloton, POTION, A.cascade, A.standardFinish]);
    expect(dancing.placed.map((p) => p.error?.code ?? "ok")).toEqual(["ok", "status", "ok", "ok", "status", "ok"]);
    expect(at(dancing, A.devilment).error).toEqual({ code: "status", status: status("standardStep").index, stacks: 0, not: true });
    expect(play([A.standardFinish]).placed[0].error.code).toBe("status");
    // a dance started 15 s before the pull is finished at the pull, the moment it ends; not later
    const pulled = play([A.standardFinish], [{ a: A.standardStep, at: -15 }]);
    expect(pulled.errors).toBe(0);
    expect(at(pulled, A.standardFinish)).toMatchObject({ at: 0, potency: 850 });
    expect(at(play([A.standardFinish], [{ a: A.standardStep, at: -15.1 }]), A.standardFinish).error?.code).toBe("status");
  });

  it("dances Technical Step as one step of 5.5 s, whose finish grants Technical Finish, Esprit, Flourishing Finish and Dance of the Dawn Ready", () => {
    expect(tooltip(A.technicalStep)).toContain("Begin dancing, granting yourself Technical Step. / Duration: 15s");
    const finish = tooltip(A.technicalFinish);
    expect(finish).toContain("4 Steps: 1,300");
    expect(finish).toContain("4 Steps: 5% / Duration: 20s / Additional Effect: Grants Flourishing Finish / Duration: 30s / Additional Effect: Grants Dance of the Dawn Ready / Duration: 30s");
    expect(job.byId.get(A.technicalStep).recast).toBe(120);
    const result = play([A.technicalStep, A.technicalFinish, A.cascade]);
    expect(result.errors).toBe(0);
    expect(result.placed.map((p) => p.at)).toEqual([0, 5.5, 7]);
    expect(at(result, A.technicalFinish).potency).toBe(1300);
    expect(granted(result, "technicalFinish")).toEqual([5.5, 20]);
    expect(granted(result, "flourishingFinish")).toEqual([5.5, 30]);
    expect(granted(result, "danceOfTheDawnReady")).toEqual([5.5, 30]);
    expect(ups(result, 6)).toContain("esprit");
    expect(at(result, A.cascade).factor / play([A.cascade]).placed[0].factor).toBeCloseTo(1.05, 6);
  });

  it("fills Esprit from the Dancer's weaponskills only under Esprit, and from the party at its average rate while it is up", () => {
    // (the Esprit and Enhanced Esprit traits say so; the data file has no traits: lookup.mjs traits DNC)
    // the finishes grant Esprit
    expect(tooltip(A.standardFinish)).toContain("Grants Standard Finish and Esprit to self");
    expect(tooltip(A.technicalFinish)).toContain("Grants Technical Finish and Esprit to self");
    // without Esprit: nothing
    const none = play([A.cascade, A.cascade, A.reverse, A.fountain]);
    expect(none.series[resource("esprit")]).toEqual([[0, 0]]);
    // under it: 5 for Cascade and Fountain, 10 for Reverse Cascade and Fountainfall
    const own = play([A.standardStep, A.standardFinish, A.cascade, A.cascade, A.reverse]);
    expect([gauge(own, "esprit", 5), gauge(own, "esprit", 7.5), gauge(own, "esprit", 10)]).toEqual([5, 10, 20]);
    // the party: 10 at every 2.5 s tick its 40% chance fills the counter at, from the finish at 3.5 s
    // (ticks at 6, 8.5, 11, 13.5 and 16 s: 0.4, 0.8, 1.2, 0.6, 1.0; Cascades from 5 s add their 5)
    expect(status("esprit").tick).toMatchObject({ every: 2.5, chance: 0.4 });
    const party = play([A.standardStep, A.standardFinish, ...new Array(6).fill(A.cascade)]);
    expect([10.9, 11.1, 15.9, 16.1].map((t) => gauge(party, "esprit", t))).toEqual([15, 25, 35, 45]);
  });

  it("spends 50 Esprit on Saber Dance, and on Dance of the Dawn, which needs Dance of the Dawn Ready; Tillana adds 50", () => {
    expect(tooltip(A.saber)).toContain("Esprit Gauge Cost: 50");
    expect(tooltip(A.dawn)).toContain("Esprit Gauge Cost: 50 / Can only be executed while under the effect of Dance of the Dawn Ready");
    expect(tooltip(A.tillana)).toContain("Additional Effect: Increases Esprit Gauge by 50 / Can only be executed while under the effect of Flourishing Finish");
    expect(play([A.saber]).placed[0].error).toEqual({ code: "resource", resource: resource("esprit"), amount: 50, has: 0 });
    // Tillana: 50, whether Esprit is up or not
    const tillana = play([A.technicalStep, A.technicalFinish, A.tillana, A.dawn]);
    expect(tillana.errors).toBe(0);
    expect(gauge(tillana, "esprit", 7)).toBe(50);
    expect(at(tillana, A.dawn).potency).toBe(1000);
    expect(gauge(tillana, "esprit", 9.5)).toBe(0);
    // Dance of the Dawn needs 50 as well; Saber Dance is not there while it is ready
    expect(play([A.technicalStep, A.technicalFinish, A.dawn]).placed[2].error.code).toBe("resource");
    expect(at(play([A.technicalStep, A.technicalFinish, A.tillana, A.saber]), A.saber).error).toEqual({
      code: "status", status: status("danceOfTheDawnReady").index, stacks: 0, not: true,
    });
    expect(play([A.dawn]).placed[0].error.code).toBe("status");
    // Saber Dance with what the Dancer's weaponskills and the party gave
    const saber = play([A.standardStep, A.standardFinish, ...new Array(10).fill(A.cascade), A.saber]);
    expect(saber.errors).toBe(0);
    const before = gauge(saber, "esprit", at(saber, A.saber).at - 1e-3);
    expect(before).toBeGreaterThanOrEqual(50);
    expect(gauge(saber, "esprit", at(saber, A.saber).at)).toBe(before - 50);
    expect(at(saber, A.saber).potency).toBe(540);
    // Tillana's 2.5 s are not shortened by speed
    expect(job.byId.get(A.tillana).fixed).toBe(true);
  });

  it("uses Finishing Move only when it is ready, in Standard Step's place and on its recast", () => {
    const move = tooltip(A.finishingMove);
    expect(move).toContain("Can only be executed while under the effect of Finishing Move Ready");
    expect(move).toContain("Shares a recast timer with Standard Step");
    expect(move).toContain("Increases damage dealt by 5% / Duration: 60s / Additional Effect: Grants Last Dance Ready / Duration: 30s");
    expect(play([A.finishingMove]).placed[0].error.code).toBe("status");
    const used = play([A.cascade, A.flourish, A.finishingMove, A.standardStep, A.lastDance]);
    expect(at(used, A.finishingMove).ok).toBe(true);
    expect(at(used, A.finishingMove).potency).toBe(850);
    expect(at(used, A.standardStep).error.code).toBe("notReady");
    expect(at(used, A.lastDance).ok).toBe(true);
    expect(granted(used, "standardFinish")).toEqual([2.5, 60]);
    expect(ups(used, 3)).toContain("esprit");
    // while Finishing Move is ready the game shows it in Standard Step's place
    expect(at(play([A.cascade, A.flourish, A.standardStep]), A.standardStep).error).toEqual({
      code: "status", status: status("finishingMoveReady").index, stacks: 0, not: true,
    });
  });

  it("uses Flourish only in combat, for its five statuses", () => {
    expect(tooltip(A.flourish)).toContain(
      "Grants you the effects of Flourishing Symmetry, Flourishing Flow, Threefold Fan Dance, Fourfold Fan Dance, and Finishing Move Ready. / Duration: 30s / Can only be executed while in combat"
    );
    expect(play([A.cascade], [{ a: A.flourish, at: -1 }]).placed[0].error).toEqual({ code: "combat" });
    const result = play([A.cascade, A.flourish, A.cascade]);
    expect(ups(result, 1).sort()).toEqual(["finishingMoveReady", "flourishingFlow", "flourishingSymmetry", "fourfoldFanDance", "threefoldFanDance"]);
    expect(granted(result, "fourfoldFanDance")).toEqual([0.5, 30]);
  });

  it("spends a feather on Fan Dance, which grants Threefold Fan Dance on every second; Fan Dance III and IV need theirs", () => {
    expect(tooltip(A.fanDance)).toContain("Additional Effect: 50% chance of granting Threefold Fan Dance / Duration: 30s / Can only be executed while in possession of Fourfold Feathers");
    expect(tooltip(A.fanDance3)).toContain("Can only be executed while under the effect of Threefold Fan Dance");
    expect(tooltip(A.fanDance4)).toContain("Can only be executed while under the effect of Fourfold Fan Dance");
    expect(play([A.cascade, A.fanDance]).placed[1].error).toEqual({ code: "resource", resource: resource("feathers"), amount: 1, has: 0 });
    expect(play([A.cascade, A.fanDance3, A.fanDance4]).placed.slice(1).map((p) => p.error?.code)).toEqual(["status", "status"]);
    const result = play([...feather, ...feather, A.fanDance, A.cascade, A.fanDance, A.cascade, A.fanDance3, A.fanDance3]);
    expect(at(result, A.fanDance, 1).ok).toBe(true);
    expect(gauge(result, "feathers", 40)).toBe(0);
    expect(at(result, A.fanDance3).ok).toBe(true);
    expect(at(result, A.fanDance3).potency).toBe(220);
    expect(at(result, A.fanDance3, 1).ok).toBe(false);
    expect(spans(result, "threefoldFanDance").length).toBe(1);
    const four = play([A.cascade, A.flourish, A.fanDance4, A.cascade, A.fanDance3]);
    expect(four.errors).toBe(0);
    expect(at(four, A.fanDance4).potency).toBe(460);
  });

  it("raises critical and direct hit rates by 20% with Devilment, under which Starfall Dance is a sure critical direct hit", () => {
    expect(tooltip(A.devilment)).toContain("Increases critical hit rate and direct hit rate by 20%. / Duration: 20s");
    expect(tooltip(A.devilment)).toContain("Grants Flourishing Starfall / Duration: 20s");
    expect(tooltip(A.starfall)).toContain("Delivers a critical direct hit");
    expect(tooltip(A.starfall)).toContain("Can only be executed while under the effect of Flourishing Starfall");
    expect(status("devilment")).toMatchObject({ duration: 20, critical: 0.2, directHit: 0.2 });
    const result = play([A.cascade, A.devilment, A.starfall, A.cascade]);
    expect(result.errors).toBe(0);
    const scale = result.cfg.scale;
    const plain = expectedHitFactor(scale);
    expect(at(result, A.cascade, 1).factor).toBeCloseTo(expectedHitFactor(scale, 0.2, 0.2) / plain, 6);
    expect(at(result, A.starfall).factor).toBeCloseTo(hitFactor(scale, 0.2, 0.2, true, true) / plain, 6);
    expect(at(result, A.starfall).potency).toBe(600);
    expect(play([A.starfall]).placed[0].error.code).toBe("status");
  });

  it("gives Technical Finish, Standard Finish and Devilment itself: the catalogue's are not offered", () => {
    const keys = partyBuffsFor(job).map((b) => b.key);
    for (const key of ["DNC.technical", "DNC.standard", "DNC.devilment"]) {
      expect(keys).not.toContain(key);
    }
  });

  it("uses Technical Step, Standard Step and Finishing Move in Fill as soon as they can be, the first first", () => {
    expect(job.onRecast).toEqual([A.technicalStep, A.standardStep, A.finishingMove]);
  });

  it("lets Fill dance on the recasts, weave Devilment right after Quadruple Technical Finish, and lose no feather", () => {
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    const looped = fill(job, opener.doc, { part: "loop", length: 120 });
    const played = simulate(job, looped.doc);
    expect(played.errors).toBe(0);
    // a loop of two minutes, or one weaponskill more: Technical Step comes round then
    expect(played.loop.period).toBeGreaterThanOrEqual(120);
    expect(played.loop.period).toBeLessThanOrEqual(122.5 + 1e-6);
    const used = played.placed.filter((p) => p.ok);
    const times = (id: number) => used.filter((p) => p.action.id === id).map((p) => p.at);
    // Technical Step on its recast, at most a weaponskill late
    const technical = times(A.technicalStep);
    technical.slice(1).forEach((t, i) => expect(t - technical[i]).toBeLessThanOrEqual(122.5 + 1e-6));
    // in each pass of the loop two Standard Steps and two Finishing Moves, and Flourish each minute
    const passes = new Set(used.filter((p) => p.part === "loop").map((p) => p.pass));
    for (const pass of passes) {
      const whole = used.filter((p) => p.part === "loop" && p.pass === pass);
      // (the last pass may be cut short by the end of the fight)
      if (whole[0].at + played.loop.period <= played.end + 1e-6) {
        expect(whole.filter((p) => p.action.id === A.standardStep).length).toBe(2);
        expect(whole.filter((p) => p.action.id === A.finishingMove).length).toBe(2);
      }
    }
    const flourish = times(A.flourish);
    flourish.slice(1).forEach((t, i) => expect(t - flourish[i]).toBeLessThanOrEqual(62.5 + 1e-6));
    const finishes = used.filter((p) => p.action.id === A.technicalFinish);
    const devilments = used.filter((p) => p.action.id === A.devilment);
    expect(devilments.length).toBe(finishes.length);
    devilments.forEach((d, i) => expect(d.at - finishes[i].at).toBeCloseTo(0.5, 6));
    expect(played.wasted[resource("feathers")]).toBe(0);
    // Esprit pooled for the burst overflows a little while Technical Step is danced and with Tillana
    expect(played.wasted[resource("esprit")]).toBeLessThanOrEqual(100);
    // no ability for several enemies on one
    expect(used.some((p) => [15993, 15994, 15995, 15996, A.fanDance2].includes(p.action.id))).toBe(false);
  }, 60000);
});
