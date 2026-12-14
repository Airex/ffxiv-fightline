import { loadRotationJob } from "./index";
import { emptyRotation, RawJob, RotationJob } from "../model";
import { fill } from "../optimize";
import { PlacedStep, simulate, SimResult } from "../simulate";
import { exampleOf, rotationOf } from "../testing";
import data from "../data/VPR.json";

const A = {
  steelFangs: 34606, reavingFangs: 34607, huntersSting: 34608, swiftskinsSting: 34609, flanksting: 34610, flanksbane: 34611,
  hindsting: 34612, hindsbane: 34613, deathRattle: 34634, vicewinder: 34620, huntersCoil: 34621, swiftskinsCoil: 34622,
  twinfangBite: 34636, twinbloodBite: 34637, uncoiledFury: 34633, uncoiledTwinfang: 34644, uncoiledTwinblood: 34645,
  reawaken: 34626, first: 34627, second: 34628, third: 34629, fourth: 34630, firstLegacy: 34640, secondLegacy: 34641,
  ouroboros: 34631, serpentsIre: 34647, slither: 34646, vicepit: 34623, huntersDen: 34624, swiftskinsDen: 34625,
  twinfangThresh: 34638, twinbloodThresh: 34639,
};
const OFFERINGS = 0;
const COIL = 1;
const TRIBUTE = 2;

describe("Viper rotation data", () => {
  let job: RotationJob;
  const tooltip = (id: number) => (data as RawJob).actions.find((a) => a.id === id).description;
  const play = (steps: number[]): SimResult => simulate(job, rotationOf(job, steps));
  const at = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action.id === id)[n];
  const gauge = (result: SimResult, resource: number, time = Infinity) => result.series[resource].filter(([t]) => t <= time + 1e-6).pop()[1];
  const status = (id: string) => job.statuses.find((s) => s.id === id);

  beforeAll(async () => {
    job = await loadRotationJob("VPR");
  });

  it("says in its tooltips what the model says", () => {
    expect(tooltip(A.steelFangs)).toContain("Honed Steel Potency: 300");
    expect(tooltip(A.steelFangs)).toContain("Grants Honed Reavers");
    expect(tooltip(A.steelFangs)).toContain("Effect cannot be stacked with Honed Steel");
    expect(tooltip(A.huntersSting)).toContain("Hunter's Instinct Effect: Increases damage dealt by 10%");
    expect(tooltip(A.huntersSting)).toContain("Can only be executed after successfully landing Steel Fangs or Reaving Fangs");
    expect(tooltip(A.swiftskinsSting)).toContain("auto-attack delay by 15%");
    expect(status("huntersInstinct")).toMatchObject({ duration: 40, damage: 1.1 });
    expect(status("swiftscaled")).toMatchObject({ duration: 40, haste: 15 });
    expect(tooltip(A.flanksting)).toContain("Potencies are increased by 100 while under the effect of Flankstung Venom");
    expect(tooltip(A.flanksting)).toContain("Grants Hindstung Venom");
    expect(tooltip(A.flanksting)).toContain("Effect cannot be stacked with other viper venom effects");
    expect(tooltip(A.flanksting)).toContain("Increases Serpent Offerings Gauge by 10");
    expect(tooltip(A.flanksting)).toContain("Can only be executed after successfully landing Hunter's Sting");
    expect(tooltip(A.hindsbane)).toContain("Can only be executed after successfully landing Swiftskin's Sting");
    expect(tooltip(A.hindsbane)).toContain("Grants Flankstung Venom");
    expect(tooltip(A.deathRattle)).toContain("after successfully landing Flanksting Strike, Flanksbane Fang, Hindsting Strike, or Hindsbane Fang");
    expect(tooltip(A.vicewinder)).toContain("Grants a Rattling Coil, up to a maximum of 3");
    expect(tooltip(A.vicewinder)).toContain("Maximum Charges: 2");
    expect(tooltip(A.huntersCoil)).toContain("Increases potency of Twinfang Bite by 50");
    expect(tooltip(A.huntersCoil)).toContain("Increases Serpent Offerings Gauge by 5");
    expect(tooltip(A.twinfangBite)).toContain("Grants Swiftskin's Venom when executed after Hunter's Coil");
    expect(tooltip(A.uncoiledFury)).toContain("Rattling Coil Cost: 1");
    expect(tooltip(A.uncoiledFury)).toContain("Grants Poised for Twinfang");
    expect(tooltip(A.reawaken)).toContain("Grants 5 stacks of Anguine Tribute");
    expect(tooltip(A.reawaken)).toContain("Serpent Offerings Gauge Cost: 50");
    expect(tooltip(A.first)).toContain("Potency is increased to 680 when executed after Reawaken");
    expect(tooltip(A.second)).toContain("Potency is increased to 680 when executed after First Generation");
    expect(tooltip(A.first)).toContain("Anguine Tribute Cost: 1");
    expect(tooltip(A.firstLegacy)).toContain("Can only be executed after successfully landing First Generation");
    expect(tooltip(A.ouroboros)).toContain("Reawakened effect expires upon execution");
    expect(tooltip(A.serpentsIre)).toContain("Grants one stack of Rattling Coil");
    expect(tooltip(A.serpentsIre)).toContain("Grants Ready to Reawaken");
    // the global cooldowns of other lengths are the game data's
    expect([A.reawaken, A.first, A.huntersCoil, A.ouroboros, A.uncoiledFury].map((id) => job.byId.get(id).global)).toEqual([2.2, 2, 3, 3, 3.5]);
    expect(job.byId.get(A.vicewinder)).toMatchObject({ gcd: true, global: 3, charges: 2, recast: 40 });
  });

  it("plays the combo of the two blades from either first step, each step only in its place", () => {
    const result = play([A.steelFangs, A.huntersSting, A.flanksting, A.reavingFangs, A.swiftskinsSting, A.hindsting, A.steelFangs, A.huntersSting, A.flanksbane]);
    expect(result.errors).toBe(0);
    // Reaving Fangs after Steel Fangs has Honed Reavers; each last step has the venom the one before it granted
    expect(result.placed.map((p) => p.potency)).toEqual([200, 300, 400, 300, 300, 500, 300, 300, 500]);
    expect(gauge(result, OFFERINGS)).toBe(30);
    expect(play([A.huntersSting]).placed[0].error).toEqual({ code: "combo", from: A.steelFangs });
    expect(play([A.steelFangs, A.flanksting]).placed[1].error).toEqual({ code: "combo", from: A.huntersSting });
    expect(play([A.steelFangs, A.huntersSting, A.hindsting]).placed[2].error).toEqual({ code: "combo", from: A.swiftskinsSting });
  });

  it("keeps one venom, and one of Honed Steel and Honed Reavers, at a time", () => {
    const result = play([A.steelFangs, A.huntersSting, A.flanksting, A.reavingFangs, A.huntersSting, A.flanksbane]);
    const up = (id: string) => result.spans.filter((s) => s.status === status(id).index).map((s) => [+s.from.toFixed(2), +s.to.toFixed(2)]);
    // Hindstung Venom from Flanksting Strike at 5 s ends when Flanksbane Fang grants Hindsbane Venom
    expect(up("hindstungVenom")).toEqual([[5, at(result, A.flanksbane).at]]);
    expect(up("honedReavers")[0]).toEqual([0, at(result, A.reavingFangs).at]);
  });

  it("readies Death Rattle with a last step of the combo, once", () => {
    const result = play([A.steelFangs, A.deathRattle, A.huntersSting, A.flanksting, A.deathRattle, A.deathRattle]);
    expect(at(result, A.deathRattle, 0).error).toEqual({ code: "combo", from: A.flanksting });
    expect(at(result, A.deathRattle, 1).potency).toBe(280);
    expect(at(result, A.deathRattle, 2).error.code).toBe("combo");
  });

  it("readies both Coils with Vicewinder, and Twinfang Bite and Twinblood Bite with each Coil", () => {
    expect(play([A.steelFangs, A.huntersCoil]).placed[1].error).toEqual({ code: "combo", from: A.vicewinder });
    const result = play([A.steelFangs, A.vicewinder, A.huntersCoil, A.twinfangBite, A.twinbloodBite, A.swiftskinsCoil, A.twinbloodBite, A.twinfangBite, A.huntersCoil, A.huntersSting, A.twinfangBite]);
    expect(result.placed.slice(0, 8).every((p) => p.ok)).toBe(true);
    // each Bite has the venom of the Coil, then the one the other Bite granted
    expect([3, 4, 6, 7].map((i) => result.placed[i].potency)).toEqual([170, 170, 170, 170]);
    expect([at(result, A.huntersCoil, 0).potency, at(result, A.swiftskinsCoil).potency]).toEqual([680, 680]);
    // a Coil once for each Vicewinder; the combo of the two blades goes on around them
    expect(at(result, A.huntersCoil, 1).error).toEqual({ code: "combo", from: A.vicewinder });
    expect(at(result, A.huntersSting).ok).toBe(true);
    expect(at(result, A.twinfangBite, 2).error).toEqual({ code: "combo", from: A.huntersCoil });
    // a Bite that was not woven is gone with the next weaponskill
    const late = play([A.steelFangs, A.vicewinder, A.huntersCoil, A.twinfangBite, A.swiftskinsCoil, A.twinbloodBite, A.twinfangBite, A.steelFangs, A.twinbloodBite]);
    expect(late.placed.slice(0, 7).every((p) => p.ok)).toBe(true);
    expect(late.placed[8].error).toEqual({ code: "combo", from: A.huntersCoil });
    expect(gauge(result, COIL)).toBe(1);
    expect(gauge(result, OFFERINGS)).toBe(10);
    // the wrong Bite first has no venom
    const wrong = play([A.steelFangs, A.vicewinder, A.huntersCoil, A.twinbloodBite, A.twinfangBite]);
    expect([3, 4].map((i) => wrong.placed[i].potency)).toEqual([120, 170]);
  });

  it("lets a Coil's two Bites be either one twice, two in all", () => {
    expect(tooltip(A.huntersCoil)).toContain("These actions can be executed a total of two times following Hunter's Coil");
    expect(tooltip(A.swiftskinsCoil)).toContain("These actions can be executed a total of two times following Swiftskin's Coil");
    expect(tooltip(A.uncoiledFury)).toContain("These actions can be executed a total of two times");
    const huntersDen = 34624;
    expect(tooltip(huntersDen)).toContain("These actions can be executed a total of two times following Hunter's Den");
    // one follow-up of two uses, for both Bites
    const bites = job.byId.get(A.twinfangBite).needsReady;
    expect(job.byId.get(A.twinbloodBite).needsReady).toBe(bites);
    expect(job.byId.get(A.huntersCoil).readies).toEqual([bites, bites]);
    expect(job.byId.get(A.uncoiledTwinfang).needsReady).toBe(job.byId.get(A.uncoiledTwinblood).needsReady);
    expect(job.byId.get(34638).needsReady).toBe(job.byId.get(34639).needsReady);
    // Twinfang Bite twice after Hunter's Coil, as a log has it: the second without Hunter's Venom
    const twice = play([A.steelFangs, A.vicewinder, A.huntersCoil, A.twinfangBite, A.twinfangBite, A.steelFangs]);
    expect(twice.errors).toBe(0);
    expect([at(twice, A.twinfangBite, 0).potency, at(twice, A.twinfangBite, 1).potency]).toEqual([170, 120]);
    // a third is one too many: a log's, which takes no room in the weave, would be refused for it
    const doc = rotationOf(job, [A.steelFangs, A.vicewinder, A.swiftskinsCoil, A.twinbloodBite, A.twinfangBite, A.twinbloodBite]);
    const t = +(simulate(job, doc).placed[4].at + 1.05).toFixed(2);
    const third = simulate(job, { ...doc, steps: doc.steps.map((s, i) => (i === 5 ? { ...s, t, log: true as const } : s)) });
    expect(third.placed.slice(0, 5).every((p) => p.ok && !p.overruled)).toBe(true);
    expect(third.placed[5].overruled).toEqual({ code: "combo", from: A.huntersCoil });
  });

  describe("grants the other venom with a Bite or a Thresh only after its own Coil or Den", () => {
    const up = (result: SimResult, id: string) => result.spans.filter((s) => s.status === status(id).index).map((s) => [+s.from.toFixed(2), +s.to.toFixed(2)]);
    const potencies = (result: SimResult, ...ids: number[]) => ids.map((id) => at(result, id).potency);

    it("says so in the tooltips", () => {
      expect(tooltip(A.twinfangBite)).toContain("Grants Swiftskin's Venom when executed after Hunter's Coil");
      expect(tooltip(A.twinbloodBite)).toContain("Grants Hunter's Venom when executed after Swiftskin's Coil");
      expect(tooltip(A.twinfangThresh)).toContain("Grants Fellskin's Venom when executed after Hunter's Den");
      expect(tooltip(A.twinbloodThresh)).toContain("Grants Fellhunter's Venom when executed after Swiftskin's Den");
      expect(tooltip(A.huntersCoil)).toContain("Increases potency of Twinfang Bite by 50");
      expect(tooltip(A.swiftskinsDen)).toContain("Increases potency of Twinblood Thresh by 30");
      // which came last is a mark the page does not show, gone with the next weaponskill
      expect(status("afterHuntersCoil")).toMatchObject({ raw: 0, nameOf: A.huntersCoil, hidden: true, endsOnGcd: true });
      expect(status("afterSwiftskinsDen")).toMatchObject({ raw: 0, nameOf: A.swiftskinsDen, hidden: true, endsOnGcd: true });
    });

    it("after Swiftskin's Coil: Twinblood Bite first deals 170 and 170, Twinfang Bite first 120 and 170", () => {
      const right = play([A.steelFangs, A.vicewinder, A.swiftskinsCoil, A.twinbloodBite, A.twinfangBite]);
      expect(right.errors).toBe(0);
      expect(potencies(right, A.twinbloodBite, A.twinfangBite)).toEqual([170, 170]);
      const wrong = play([A.steelFangs, A.vicewinder, A.swiftskinsCoil, A.twinfangBite, A.twinbloodBite]);
      expect(wrong.errors).toBe(0);
      expect(potencies(wrong, A.twinfangBite, A.twinbloodBite)).toEqual([120, 170]);
      // Twinfang Bite after Swiftskin's Coil grants no Swiftskin's Venom: the Coil's is the only one
      expect(up(wrong, "swiftskinsVenom")).toEqual([[at(wrong, A.swiftskinsCoil).at, at(wrong, A.twinbloodBite).at]]);
    });

    it("after Hunter's Coil: Twinfang Bite then Twinblood Bite deal 170 and 170, and leave no Hunter's Venom", () => {
      const result = play([A.steelFangs, A.vicewinder, A.huntersCoil, A.twinfangBite, A.twinbloodBite, A.steelFangs]);
      expect(result.errors).toBe(0);
      expect(potencies(result, A.twinfangBite, A.twinbloodBite)).toEqual([170, 170]);
      // the Coil's Hunter's Venom is spent by Twinfang Bite, and Twinblood Bite grants none after Hunter's Coil
      expect(up(result, "huntersVenom")).toEqual([[at(result, A.huntersCoil).at, at(result, A.twinfangBite).at]]);
      expect(up(result, "swiftskinsVenom")).toEqual([[at(result, A.twinfangBite).at, at(result, A.twinbloodBite).at]]);
    });

    it("goes by the Coil used last: the one after it ends the mark of the one before", () => {
      const result = play([A.steelFangs, A.vicewinder, A.huntersCoil, A.swiftskinsCoil, A.twinbloodBite, A.twinfangBite]);
      expect(result.errors).toBe(0);
      expect(up(result, "afterHuntersCoil")).toEqual([[at(result, A.huntersCoil).at, at(result, A.swiftskinsCoil).at]]);
      // after Swiftskin's Coil, so Twinblood Bite grants Hunter's Venom (the first Coil's is still up too)
      expect(potencies(result, A.twinbloodBite, A.twinfangBite)).toEqual([170, 170]);
      // and the mark ends with the next weaponskill
      const next = play([A.steelFangs, A.vicewinder, A.huntersCoil, A.steelFangs]);
      expect(up(next, "afterHuntersCoil")).toEqual([[at(next, A.huntersCoil).at, at(next, A.steelFangs, 1).at]]);
    });

    it("after Hunter's Den: Twinfang Thresh then Twinblood Thresh deal 80 and 80; after Swiftskin's Den, Twinfang Thresh first 50 and 80", () => {
      const hunters = play([A.vicepit, A.huntersDen, A.twinfangThresh, A.twinbloodThresh, A.steelFangs]);
      expect(hunters.errors).toBe(0);
      expect(potencies(hunters, A.twinfangThresh, A.twinbloodThresh)).toEqual([80, 80]);
      expect(up(hunters, "fellhuntersVenom")).toEqual([[at(hunters, A.huntersDen).at, at(hunters, A.twinfangThresh).at]]);
      const swiftskins = play([A.vicepit, A.swiftskinsDen, A.twinfangThresh, A.twinbloodThresh]);
      expect(swiftskins.errors).toBe(0);
      expect(potencies(swiftskins, A.twinfangThresh, A.twinbloodThresh)).toEqual([50, 80]);
      const right = play([A.vicepit, A.swiftskinsDen, A.twinbloodThresh, A.twinfangThresh]);
      expect(potencies(right, A.twinbloodThresh, A.twinfangThresh)).toEqual([80, 80]);
    });

    it("is played so by Fill: after every Coil the Bite of its own venom first, each for 170", () => {
      const empty = emptyRotation(job);
      empty.settings.fight = 420;
      const opener = fill(job, empty, { part: "opener", length: 30 });
      const looped = fill(job, opener.doc, { part: "loop", length: 120 });
      const result = simulate(job, looped.doc);
      expect(result.errors).toBe(0);
      const placed = result.placed.filter((p) => p.ok);
      const coils = placed.filter((p) => p.action.id === A.huntersCoil || p.action.id === A.swiftskinsCoil);
      expect(coils.length).toBeGreaterThan(10);
      for (const coil of coils) {
        const after = placed.slice(placed.indexOf(coil) + 1);
        const woven = after.slice(0, Math.max(0, after.findIndex((p) => p.action.gcd)));
        const bites = woven.filter((p) => p.action.id === A.twinfangBite || p.action.id === A.twinbloodBite);
        const own = coil.action.id === A.huntersCoil ? A.twinfangBite : A.twinbloodBite;
        expect(bites[0]?.action.id, `${coil.action.name.en} at ${coil.at}`).toBe(own);
        bites.forEach((p) => expect(p.potency, `${p.action.name.en} at ${p.at}`).toBe(170));
        // two Bites, or one where the other ability of the weave is something else (Serpent's Ire on its recast)
        expect(bites.length === 2 || woven.length === 2, `${coil.action.name.en} at ${coil.at}`).toBe(true);
      }
    }, 60000);
  });

  it("starts global cooldowns of 3 s with Vicewinder and the Coils, shorter under Swiftscaled", () => {
    const result = play([A.steelFangs, A.vicewinder, A.huntersCoil, A.swiftskinsCoil, A.steelFangs, A.steelFangs]);
    const times = result.placed.map((p) => p.at);
    expect([times[2] - times[1], times[3] - times[2], times[4] - times[3]].map((t) => +t.toFixed(2))).toEqual([3, 3, 3]);
    // Swiftskin's Coil granted Swiftscaled: 2.5 s become 2.12 s
    expect(times[5] - times[4]).toBeCloseTo(2.12, 6);
  });

  it("spends a Rattling Coil on Uncoiled Fury, with its two abilities after it", () => {
    expect(play([A.steelFangs, A.uncoiledFury]).placed[1].error).toMatchObject({ code: "resource", resource: COIL, amount: 1, has: 0 });
    const result = play([A.steelFangs, A.serpentsIre, A.uncoiledFury, A.uncoiledTwinfang, A.uncoiledTwinblood, A.uncoiledTwinfang, A.steelFangs]);
    expect([at(result, A.uncoiledFury).potency, at(result, A.uncoiledTwinfang, 0).potency, at(result, A.uncoiledTwinblood).potency]).toEqual([680, 170, 170]);
    // the weave is full, and it is ready once
    expect(at(result, A.uncoiledTwinfang, 1).ok).toBe(false);
    expect(at(result, A.steelFangs, 1).at - at(result, A.uncoiledFury).at).toBeCloseTo(3.5, 6);
  });

  it("reawakens for five weaponskills of 2 s, each Generation stronger after the one before it", () => {
    expect(play([A.steelFangs, A.reawaken]).placed[1].error).toMatchObject({ code: "resource", resource: OFFERINGS, amount: 50, has: 0 });
    const steps = [A.steelFangs, A.serpentsIre, A.reawaken, A.first, A.firstLegacy, A.second, A.secondLegacy, A.fourth, A.third, A.ouroboros, A.first, A.steelFangs];
    const result = play(steps);
    expect(at(result, A.reawaken).potency).toBe(750);
    // the fourth before the third: neither follows the one before it
    expect([A.first, A.second, A.fourth, A.third].map((id) => at(result, id).potency)).toEqual([680, 680, 480, 480]);
    expect([at(result, A.firstLegacy).potency, at(result, A.secondLegacy).potency]).toEqual([320, 320]);
    expect(at(result, A.second).at - at(result, A.first, 0).at).toBeCloseTo(2, 6);
    expect(at(result, A.first, 0).at - at(result, A.reawaken).at).toBeCloseTo(2.2, 6);
    // Ouroboros takes the last Anguine Tribute and ends Reawakened
    expect(at(result, A.ouroboros).potency).toBe(1150);
    expect(at(result, A.first, 1).error.code).toBe("status");
    expect(gauge(result, TRIBUTE)).toBe(0);
    expect(play([A.steelFangs, A.firstLegacy]).placed[1].error).toEqual({ code: "combo", from: A.first });
  });

  it("plays the usual opener", () => {
    const result = simulate(job, exampleOf(job));
    expect(result.errors).toBe(0);
    expect(at(result, A.reawaken).ok).toBe(true);
    expect([A.first, A.second, A.third, A.fourth].map((id) => at(result, id).potency)).toEqual([680, 680, 680, 680]);
    expect(at(result, A.ouroboros).potency).toBe(1150);
    // the combo of the two blades goes on after Reawaken: Hindsting Strike follows Swiftskin's Sting
    expect(at(result, A.hindsting).potency).toBe(400);
    expect(at(result, A.deathRattle).potency).toBe(280);
    expect(result.placed.filter((p) => p.action.id === A.uncoiledFury).length).toBe(2);
    expect(gauge(result, COIL)).toBe(1);
  });

  it("uses Slither at the chart's time before the pull, and the first weaponskill on it", () => {
    const result = simulate(job, exampleOf(job));
    // 0.5 s before the pull: the default lock is over when Steel Fangs starts
    expect(at(result, A.slither).at).toBeCloseTo(-0.5, 6);
    expect(at(result, A.steelFangs).at).toBe(0);
    expect(at(result, A.steelFangs).clip).toBe(0);
    expect(result.idle).toBe(0);
  });
});
