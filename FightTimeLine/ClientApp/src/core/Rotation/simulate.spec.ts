import { loadRotationJob } from "./jobs";
import { POTION, RotationDoc, RotationJob } from "./model";
import { buildConfig, evaluate, PlacedStep, simulate, SimResult, targetFactor } from "./simulate";
import { DRK as A, exampleOf, rotationOf } from "./testing";

describe("rotation simulation", () => {
  let job: RotationJob;
  const play = (doc: RotationDoc): SimResult => simulate(job, doc);
  const named = (result: SimResult, name: string, n = 0): PlacedStep => result.placed.filter((p) => p.action?.name.en === name)[n];
  const blood = (result: SimResult, time: number) => valueAt(result.series[0], time);
  const mp = (result: SimResult, time: number) => valueAt(result.series[1], time);
  const valueAt = (points: [number, number][], time: number) => points.filter(([at]) => at <= time + 1e-6).pop()[1];

  beforeAll(async () => {
    job = await loadRotationJob("DRK");
  });

  describe("the usual opener", () => {
    let result: SimResult;
    beforeAll(() => {
      result = play(exampleOf(job));
    });

    it("can be used as it is, with no weaponskill late", () => {
      expect(result.errors).toBe(0);
      expect(result.idle).toBeCloseTo(0, 6);
      expect(result.placed.every((p) => p.ok && p.clip < 1e-6)).toBe(true);
    });

    it("starts each weaponskill on the global cooldown and weaves abilities between", () => {
      expect(named(result, "Unmend").at).toBe(-1);
      // the potion's animation is long: Edge of Shadow comes after it, still before Hard Slash
      expect(named(result, "Edge of Shadow").at).toBeCloseTo(0.8, 6);
      expect(named(result, "Hard Slash").at).toBeCloseTo(1.5, 6);
      expect(named(result, "Living Shadow").at).toBeCloseTo(2.15, 6);
      expect(named(result, "Syphon Strike").at).toBeCloseTo(4, 6);
      expect(named(result, "Bloodspiller").at).toBeCloseTo(19, 6);
      expect(result.end).toBeCloseTo(21.5, 6);
    });

    it("counts combos, Blood Weapon and Dark Arts", () => {
      expect(named(result, "Syphon Strike").comboed).toBe(true);
      expect(named(result, "Souleater").potency).toBe(480);
      // Souleater 20, then 10 from each of the three Blood Weapon stacks
      expect(blood(result, 18)).toBe(50);
      expect(blood(result, 19.5)).toBe(0);
      // The Blackest Night at -3 costs 3,000, a tick before the pull gives 600 back
      expect(mp(result, 0)).toBe(7600);
      // the second Edge of Shadow is paid by Dark Arts: MP does not drop for it
      const second = named(result, "Edge of Shadow", 1);
      expect(mp(result, second.at + 0.01)).toBeGreaterThanOrEqual(mp(result, second.at - 0.01));
      // and the last one only fits because of that
      expect(mp(result, 21)).toBeLessThan(3000);
    });

    it("gives hits Darkside and the potion, the shadow's only the potion", () => {
      // the Edge of Shadow that grants Darkside does not have it itself
      expect(named(result, "Edge of Shadow").factor).toBeCloseTo(result.cfg.scale.action[1] / result.cfg.scale.action[0], 6);
      expect(named(result, "Hard Slash").factor).toBeCloseTo((1.1 * result.cfg.scale.action[1]) / result.cfg.scale.action[0], 6);
      const shadow = named(result, "Living Shadow");
      expect(shadow.potency).toBe(2450);
      const hits = result.events.filter((e) => e.kind === "pet");
      expect(hits.map((e) => +e.at.toFixed(2))).toEqual([8.95, 13.31, 15.49, 17.67, 19.85]);
      expect(hits[0].damage).toBeCloseTo(420 * result.cfg.scale.pet[1] * result.cfg.baseHit, 3);
    });

    it("keeps Darkside up and ticks Salted Earth while the fight lasts", () => {
      expect(result.down).toEqual([{ status: 0, seconds: 0 }]);
      expect(named(result, "Salted Earth").potency).toBe(200);
      expect(result.events.filter((e) => e.kind === "auto").length).toBe(8);
    });

    it("adds up to the opener's damage", () => {
      expect(result.total.potency).toBeGreaterThan(15000);
      expect(result.total.potency).toBeLessThan(16000);
      expect(result.total.dps).toBeCloseTo(result.total.damage / 21.5, 6);
      expect(result.total.pps).toBeCloseTo(result.total.dps / result.cfg.perPotency, 6);
      expect(result.opener).toEqual(result.total);
      expect(result.loop).toBeUndefined();
      expect(evaluate(exampleOf(job), buildConfig(job, exampleOf(job).settings)).damage).toBeCloseTo(result.total.damage, 3);
    });
  });

  describe("abilities never make a weaponskill late", () => {
    it("fits two abilities between two weaponskills and marks a third", () => {
      const result = play(rotationOf(job, [A.hardSlash, A.rampart, A.reprisal, A.oblation, A.syphon]));
      expect(result.placed.map((p) => p.ok)).toEqual([true, true, true, false, true]);
      expect(result.placed[3].error).toEqual({ code: "noRoom" });
      expect(named(result, "Syphon Strike").at).toBeCloseTo(2.5, 6);
      expect(result.idle).toBe(0);
    });

    it("fits a potion and one ability, not two", () => {
      const fits = play(rotationOf(job, [A.hardSlash, POTION, A.rampart, A.syphon]));
      expect(fits.errors).toBe(0);
      const tooMany = play(rotationOf(job, [A.hardSlash, A.rampart, A.reprisal, POTION, A.syphon]));
      expect(tooMany.placed.map((p) => p.ok)).toEqual([true, true, true, false, true]);
    });

    it("marks an ability before the first weaponskill: it belongs before the pull", () => {
      const result = play(rotationOf(job, [A.edge, A.hardSlash]));
      expect(result.placed[0].error).toEqual({ code: "noRoom" });
      expect(named(result, "Hard Slash").at).toBe(0);
    });

    it("lets an ability wait for its recast while it still fits, and marks it when it does not", () => {
      // Edge of Shadow has a recast of 1 s: the second waits 0.35 s and is over in time
      const twice = play(rotationOf(job, [A.hardSlash, A.edge, A.edge, A.syphon]));
      expect(twice.errors).toBe(0);
      expect(twice.placed[2].at).toBeCloseTo(1.65, 6);
      expect(twice.placed[2].wait).toBeCloseTo(0.35, 6);
      expect(twice.placed[3].at).toBeCloseTo(2.5, 6);
      // Carve and Spit again after one weaponskill: 57 s left
      const early = play(rotationOf(job, [A.hardSlash, A.carve, A.syphon, A.carve]));
      expect(early.placed[3].error.code).toBe("notReady");
      expect((early.placed[3].error as { wait: number }).wait).toBeCloseTo(57.5, 1);
    });

    it("counts only the time a potion before the pull takes from the first weaponskill", () => {
      const doc = rotationOf(job, [A.hardSlash]);
      doc.prepull = [{ a: POTION, at: -0.3 }];
      const result = play(doc);
      expect(named(result, "Hard Slash").at).toBeCloseTo(0.8, 6);
      expect(named(result, "Hard Slash").clip).toBeCloseTo(0.8, 6);
      expect(result.idle).toBeCloseTo(0.8, 6);
    });
  });

  describe("what an action needs", () => {
    it("marks a weaponskill without its gauge and goes on without it", () => {
      const result = play(rotationOf(job, [A.hardSlash, A.bloodspiller, A.syphon]));
      expect(result.placed[1].error).toEqual({ code: "resource", resource: 0, amount: 50, has: 0 });
      expect(result.placed[2].at).toBeCloseTo(2.5, 6);
      expect(result.placed[2].comboed).toBe(true);
    });

    it("marks an action without its status", () => {
      const result = play(rotationOf(job, [A.hardSlash, A.shadowbringer, A.disesteem]));
      expect(result.placed[1].error.code).toBe("status");
      expect(result.placed[2].error.code).toBe("status");
    });

    it("takes the Delirium weaponskills in their order only", () => {
      const result = play(rotationOf(job, [A.hardSlash, A.delirium, A.comeuppance, A.scarlet, A.comeuppance, A.torcleaver, A.scarlet]));
      expect(result.placed.map((p) => p.ok)).toEqual([true, true, false, true, true, true, false]);
    });

    it("breaks a combo with a weaponskill that is not in it, and tells the next one", () => {
      const broken = play(rotationOf(job, [A.hardSlash, A.hardSlash, A.souleater]));
      expect(broken.placed[2].comboMissed).toBe(true);
      expect(broken.placed[2].potency).toBe(260);
      // Unmend leaves the combo as it is
      const kept = play(rotationOf(job, [A.hardSlash, A.unmend, A.syphon]));
      expect(kept.placed[2].comboed).toBe(true);
    });

    it("tells what a gauge loses over its cap", () => {
      const steps = [A.hardSlash, A.syphon, A.souleater];
      const result = play(rotationOf(job, [...steps, ...steps, ...steps, ...steps, ...steps, ...steps]));
      expect(result.wasted[0]).toBe(20);
      expect(result.placed[17].wasted).toEqual([{ resource: 0, amount: 20 }]);
    });

    it("leaves a step with an unknown action out", () => {
      const result = play(rotationOf(job, [A.hardSlash, 999999, A.syphon]));
      expect(result.placed[1].error).toEqual({ code: "unknown" });
      expect(result.errors).toBe(1);
      expect(result.placed[2].comboed).toBe(true);
    });

    it("does not give Dark Arts when the shield does not break", () => {
      // three Edges of Shadow in six seconds: MP pays for two, Dark Arts for one
      const doc = rotationOf(job, [A.hardSlash, A.edge, A.syphon, A.edge, A.souleater, A.edge]);
      doc.prepull = [{ a: A.tbn, at: -3 }];
      expect(play(doc).errors).toBe(0);
      doc.prepull = [{ a: A.tbn, at: -3, o: { breaks: false } }];
      expect(play(doc).errors).toBe(1);
    });
  });

  describe("the loop", () => {
    const combo = [A.hardSlash, A.syphon, A.souleater];

    it("repeats to the end of the fight", () => {
      const doc = rotationOf(job, [A.hardSlash, A.syphon, A.souleater, ...combo], 3);
      doc.settings.fight = 60;
      const result = play(doc);
      expect(result.loop).toEqual({ at: 7.5, period: 7.5, passes: 7 });
      expect(result.end).toBe(60);
      expect(result.placed.filter((p) => p.part === "opener").length).toBe(3);
      expect(result.placed.filter((p) => p.part === "loop" && p.pass === 0).length).toBe(3);
      expect(Math.max(...result.placed.map((p) => p.pass))).toBe(6);
      expect(result.opener.to).toBe(7.5);
      expect(result.looped.from).toBe(7.5);
      expect(result.opener.damage + result.looped.damage).toBeCloseTo(result.total.damage, 3);
    });

    it("stops when a pass can use nothing", () => {
      const doc = rotationOf(job, [A.bloodspiller], 0);
      doc.settings.fight = 30;
      const result = play(doc);
      expect(result.loop).toBeUndefined();
      expect(result.placed.length).toBe(1);
    });

    it("shows what goes wrong in a later pass", () => {
      // Living Shadow every 7.5 s: ready in the first pass only
      const doc = rotationOf(job, [...combo, A.livingShadow], 0);
      doc.settings.fight = 30;
      const result = play(doc);
      const shadows = result.placed.filter((p) => p.action.id === A.livingShadow);
      expect(shadows.map((p) => p.ok)).toEqual([true, false, false, false]);
      expect(shadows[1].pass).toBe(1);
    });
  });

  describe("the fight", () => {
    it("deals nothing while the boss cannot be targeted, and waits with what hits it", () => {
      const doc = rotationOf(job, [A.hardSlash, A.syphon, A.souleater, A.hardSlash]);
      doc.settings.downtime = [[4, 14]];
      const result = play(doc);
      expect(named(result, "Syphon Strike").at).toBeCloseTo(2.5, 6);
      expect(named(result, "Souleater").at).toBeCloseTo(14, 6);
      expect(named(result, "Souleater").wait).toBeCloseTo(9, 6);
      // waiting for the boss is not time lost
      expect(result.idle).toBe(0);
      expect(result.events.some((e) => e.at >= 4 && e.at < 14)).toBe(false);
    });

    it("lets a defensive be used during downtime", () => {
      const doc = rotationOf(job, [A.hardSlash, A.rampart, A.reprisal, A.oblation, A.syphon]);
      doc.settings.downtime = [[1, 20]];
      const result = play(doc);
      // the next weaponskill cannot start before 20 s: a third ability delays nothing
      expect(result.errors).toBe(0);
      expect(named(result, "Syphon Strike").at).toBe(20);
    });

    it("ends with the fight", () => {
      const doc = rotationOf(job, [A.hardSlash, A.syphon, A.souleater], 0);
      doc.settings.fight = 12;
      const result = play(doc);
      expect(result.end).toBe(12);
      expect(result.placed.every((p) => p.at < 12)).toBe(true);
      expect(result.events.every((e) => e.at < 12)).toBe(true);
    });

    it("deals more with a party buff up, by what the buff gives", () => {
      const plain = play(rotationOf(job, [A.hardSlash]));
      const doc = rotationOf(job, [A.hardSlash]);
      doc.settings.party = [{ buff: "AST.divination", first: 0 }];
      const buffed = play(doc);
      expect(named(buffed, "Hard Slash").damage / named(plain, "Hard Slash").damage).toBeCloseTo(1.06, 6);
      doc.settings.party = [{ buff: "SCH.chain", first: 0 }];
      const critical = play(doc);
      const scale = critical.cfg.scale;
      const expected = (1 + (scale.criticalRate + 0.1) * (scale.criticalMultiplier - 1)) / (1 + scale.criticalRate * (scale.criticalMultiplier - 1));
      expect(named(critical, "Hard Slash").damage / named(plain, "Hard Slash").damage).toBeCloseTo(expected, 6);
    });

    it("counts an action that hits every enemy for each of them", () => {
      expect(targetFactor(undefined, 3)).toBe(1);
      expect(targetFactor("all", 3)).toBe(3);
      expect(targetFactor(25, 3)).toBe(2.5);
      expect(targetFactor(25, 1)).toBe(1);
      const doc = rotationOf(job, [A.hardSlash, A.livingShadow, A.syphon, A.souleater, A.disesteem]);
      doc.settings.targets = 3;
      expect(named(play(doc), "Disesteem").potency).toBe(2500);
    });

    it("gives a slower fight the same rotation at another speed", () => {
      const doc = rotationOf(job, [A.hardSlash, A.syphon]);
      doc.settings.stats = { ...doc.settings.stats, speed: 837 };
      expect(named(play(doc), "Syphon Strike").at).toBeCloseTo(2.45, 6);
    });
  });
});
