import { compileJob, loadRotationJob } from "./jobs";
import { emptyRotation, JobDef, LATE_WEAVE, POTION, RawAction, RawJob, RotationDoc, RotationJob } from "./model";
import { buildConfig, evaluate, LOG_PRECISION, LOG_STATUS_SLACK, newSim, PlacedStep, run, scaledTime, simulate, SimResult, targetFactor } from "./simulate";
import { DRK as A, exampleOf, rotationOf } from "./testing";
import astData from "./data/AST.json";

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
      // the potion at -0.3 s: Edge of Shadow comes after it, still before Hard Slash
      expect(named(result, "Edge of Shadow").at).toBeCloseTo(0.2, 6);
      expect(named(result, "Hard Slash").at).toBeCloseTo(1.5, 6);
      expect(named(result, "Living Shadow").at).toBeCloseTo(2, 6);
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
      expect(hits.map((e) => +e.at.toFixed(2))).toEqual([8.8, 13.16, 15.34, 17.52, 19.7]);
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
      // Edge of Shadow has a recast of 1 s: the second waits 0.5 s and is over in time
      const twice = play(rotationOf(job, [A.hardSlash, A.edge, A.edge, A.syphon]));
      expect(twice.errors).toBe(0);
      expect(twice.placed[2].at).toBeCloseTo(1.5, 6);
      expect(twice.placed[2].wait).toBeCloseTo(0.5, 6);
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
      expect(named(result, "Hard Slash").at).toBeCloseTo(0.2, 6);
      expect(named(result, "Hard Slash").clip).toBeCloseTo(0.2, 6);
      expect(result.idle).toBeCloseTo(0.2, 6);
    });
  });

  describe("steps held to their time in a log", () => {
    const held = (doc: RotationDoc, times: Record<number, number>): RotationDoc => ({
      ...doc,
      steps: doc.steps.map((s, i) => (times[i] !== undefined ? { ...s, t: times[i] } : s)),
    });

    it("lets a held weaponskill wait for its hold, without an error, and counts the wait as idle", () => {
      const result = play(held(rotationOf(job, [A.hardSlash, A.syphon, A.souleater]), { 1: 3.2 }));
      expect(result.errors).toBe(0);
      expect(named(result, "Syphon Strike").at).toBeCloseTo(3.2, 6);
      // the wait for its own hold is no clip
      expect(named(result, "Syphon Strike").clip).toBeCloseTo(0, 6);
      expect(named(result, "Souleater").at).toBeCloseTo(5.7, 6);
      expect(result.idle).toBeCloseTo(0.7, 6);
    });

    it("uses a held ability that makes the next weaponskill late, which starts late", () => {
      const result = play(held(rotationOf(job, [A.hardSlash, A.rampart, A.reprisal, A.syphon]), { 2: 2.2 }));
      expect(result.errors).toBe(0);
      expect(named(result, "Reprisal").at).toBeCloseTo(2.2, 6);
      expect(named(result, "Reprisal").ok).toBe(true);
      expect(named(result, "Syphon Strike").at).toBeCloseTo(2.7, 6);
      expect(named(result, "Syphon Strike").clip).toBeCloseTo(0.2, 6);
      expect(result.idle).toBeCloseTo(0.2, 6);
    });

    it("uses a held third ability, which without its hold has no room", () => {
      const steps = [A.hardSlash, A.rampart, A.reprisal, A.oblation, A.syphon];
      const withHold = play(held(rotationOf(job, steps), { 3: 1.6 }));
      expect(withHold.errors).toBe(0);
      expect(named(withHold, "Oblation").at).toBeCloseTo(1.6, 6);
      expect(named(withHold, "Syphon Strike").at).toBeCloseTo(2.5, 6);
      const without = play(rotationOf(job, steps));
      expect(named(without, "Oblation").error).toEqual({ code: "noRoom" });
    });

    it("changes nothing with a hold that is past when the step comes", () => {
      const plain = exampleOf(job);
      const before = play(plain);
      const early = play({ ...plain, steps: plain.steps.map((s, i) => ({ ...s, t: Math.max(0.01, before.placed.find((p) => p.part === "opener" && p.index === i).at - 0.3) })) });
      expect(early.placed.map((p) => [p.at, p.ok, p.clip])).toEqual(before.placed.map((p) => [p.at, p.ok, p.clip]));
      expect(early.total.damage).toBeCloseTo(before.total.damage, 6);
      expect(early.idle).toBeCloseTo(before.idle, 6);
      // an ability with no room is still marked when its hold is past
      const third = play(held(rotationOf(job, [A.hardSlash, A.rampart, A.reprisal, A.oblation, A.syphon]), { 3: 0.2 }));
      expect(named(third, "Oblation").error).toEqual({ code: "noRoom" });
    });

    it("leaves what is before the pull as it is", () => {
      const doc = rotationOf(job, [A.hardSlash]);
      doc.prepull = [{ a: A.unmend, at: -1, t: 5 }];
      const result = play(doc);
      expect(named(result, "Unmend").at).toBe(-1);
      expect(named(result, "Hard Slash").at).toBeCloseTo(1.5, 6);
    });

    it("keeps the error of a held weaponskill whose own recast is not over at its hold", async () => {
      const mch = await loadRotationJob("MCH");
      const airAnchor = 16500;
      const doc = (t: number): RotationDoc => ({ ...rotationOf(mch, [airAnchor, airAnchor]), steps: [{ a: airAnchor }, { a: airAnchor, t }] });
      const early = simulate(mch, doc(5));
      expect(early.placed[1].at).toBeCloseTo(5, 6);
      expect(early.placed[1].error.code).toBe("notReady");
      const late = simulate(mch, doc(41));
      expect(late.placed[1].ok).toBe(true);
      expect(late.placed[1].at).toBeCloseTo(41, 6);
    });
  });

  describe("a late weave", () => {
    const late = { [LATE_WEAVE]: true };
    const darkside = (result: SimResult) => result.spans.find((span) => job.statuses[span.status].id === "darkside");

    it("uses an ability alone between two weaponskills as late as the next one allows", () => {
      const early = play(rotationOf(job, [A.hardSlash, A.edge, A.syphon]));
      const doc = rotationOf(job, [A.hardSlash, A.edge, A.syphon]);
      doc.steps[1] = { a: A.edge, o: late };
      const result = play(doc);
      expect(result.errors).toBe(0);
      expect(early.placed[1].at).toBeCloseTo(0.5, 6);
      expect(early.placed[1].late).toBeUndefined();
      // over just as Syphon Strike can start: at 2.5 s, less its animation lock
      expect(result.placed[1].at).toBeCloseTo(2.5 - result.cfg.lock, 6);
      expect(result.placed[1].late).toBe(true);
      expect(result.placed[1].clip).toBe(0);
      expect(named(result, "Syphon Strike").at).toBeCloseTo(2.5, 6);
      expect(named(result, "Syphon Strike").clip).toBe(0);
      expect(result.idle).toBe(0);
      // its status starts, and ends, that much later
      const moved = result.placed[1].at - early.placed[1].at;
      expect(darkside(result).from - darkside(early).from).toBeCloseTo(moved, 6);
      expect(darkside(result).from).toBeCloseTo(result.placed[1].at, 6);
    });

    it("passes over the option for an ability that is not the last before the next weaponskill", () => {
      const first = rotationOf(job, [A.hardSlash, A.edge, A.rampart, A.syphon]);
      first.steps[1] = { a: A.edge, o: late };
      const result = play(first);
      expect(result.errors).toBe(0);
      expect(result.placed[1].at).toBeCloseTo(0.5, 6);
      expect(result.placed[1].late).toBeUndefined();
      // the ability after it is used early too, right after it
      expect(result.placed[2].at).toBeCloseTo(1, 6);
      expect(result.placed[2].late).toBeUndefined();
    });

    it("uses the second of two abilities late, apart from the first, which stays early", () => {
      const doc = rotationOf(job, [A.hardSlash, A.rampart, A.edge, A.syphon]);
      doc.steps[2] = { a: A.edge, o: late };
      const result = play(doc);
      expect(result.errors).toBe(0);
      expect(result.placed[1].at).toBeCloseTo(0.5, 6);
      expect(result.placed[1].late).toBeUndefined();
      // over just as Syphon Strike can start: at 2.5 s, less its own animation lock
      const edge = result.placed[2];
      expect(edge.late).toBe(true);
      expect(edge.at).toBeCloseTo(2.5 - (job.byId.get(A.edge).lock || result.cfg.lock), 6);
      expect(edge.at).toBeGreaterThan(result.placed[1].end + 0.1);
      expect(edge.clip).toBe(0);
      expect(named(result, "Syphon Strike").at).toBeCloseTo(2.5, 6);
      expect(named(result, "Syphon Strike").clip).toBe(0);
      expect(result.idle).toBe(0);
      // a third ability is still one too many, late or not
      const third = rotationOf(job, [A.hardSlash, A.rampart, A.reprisal, A.edge, A.syphon]);
      third.steps[3] = { a: A.edge, o: late };
      const crowded = play(third);
      expect(crowded.placed[3].error).toEqual({ code: "noRoom" });
      expect(crowded.placed[3].late).toBeUndefined();
    });

    it("passes over the option for a held step, before the pull, and before the first weaponskill", () => {
      const held = rotationOf(job, [A.hardSlash, A.edge, A.syphon]);
      held.steps[1] = { a: A.edge, o: late, t: 0.8 };
      const result = play(held);
      expect(result.placed[1].at).toBeCloseTo(0.8, 6);
      expect(result.placed[1].late).toBeUndefined();

      const before = rotationOf(job, [A.hardSlash]);
      before.prepull = [{ a: A.edge, at: -2, o: late }];
      expect(named(play(before), "Edge of Shadow").at).toBe(-2);
      expect(named(play(before), "Edge of Shadow").late).toBeUndefined();

      // after Unmend cast before the pull, the ability right after the pull is not alone between two weaponskills
      const lead = rotationOf(job, [A.edge, A.hardSlash]);
      lead.prepull = [{ a: A.unmend, at: -1 }];
      lead.steps[0] = { a: A.edge, o: late };
      const led = play(lead);
      expect(led.errors).toBe(0);
      expect(named(led, "Edge of Shadow").at).toBeCloseTo(0, 6);
      expect(named(led, "Edge of Shadow").late).toBeUndefined();
    });

    it("counts the loop's first step as what comes after its last", () => {
      const steps = [A.hardSlash, A.syphon, A.souleater, A.edge];
      const looped = rotationOf(job, steps, 0);
      looped.steps[3] = { a: A.edge, o: late };
      // (short enough for its MP)
      looped.settings = { ...looped.settings, fight: 20 };
      const result = play(looped);
      expect(result.errors).toBe(0);
      const edges = result.placed.filter((p) => p.action.id === A.edge);
      expect(edges.length).toBe(2);
      edges.forEach((edge) => {
        expect(edge.late).toBe(true);
        expect(edge.at).toBeCloseTo((edge.pass + 1) * 7.5 - result.cfg.lock, 6);
      });
      // without a loop nothing comes after it: used early
      const plain = rotationOf(job, steps);
      plain.steps[3] = { a: A.edge, o: late };
      const last = play(plain).placed[3];
      expect(last.at).toBeCloseTo(5.5, 6);
      expect(last.late).toBeUndefined();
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

/**
 * The pieces of the engine a Machinist needs and others may use, on a small job of their own:
 * an action only for the fight, a pet whose hits grow with the gauge it takes and that can be
 * cut short, a status on the target that counts weaponskills, and one that adds to them.
 */
describe("rotation simulation of a job's own pieces", () => {
  const STRIKE = 1, SWEEP = 2, OPENING = 3, SUMMON = 4, DISMISS = 5, MARK = 6, BURST = 7, HEAT = 8, CHARGE = 9, PRIME = 10, FINISH = 11;
  const raw = (id: number, kind: string, group: number, recast: number): RawAction => ({
    id, name: { en: `A${id}`, de: `A${id}`, fr: `A${id}`, ja: `A${id}`, cn: `A${id}` }, level: 1, kind, recast, cast: 0, comboFrom: 0,
    group, group2: 0, charges: 0, player: true, preservesCombo: true, role: false, description: "",
  });
  const data: RawJob = {
    job: "T",
    version: "",
    actions: [
      raw(STRIKE, "Weaponskill", 58, 2.5), raw(SWEEP, "Weaponskill", 58, 2.5), raw(OPENING, "Ability", 10, 60), raw(SUMMON, "Ability", 11, 6),
      raw(DISMISS, "Ability", 12, 1), raw(MARK, "Ability", 13, 120), raw(BURST, "Ability", 14, 1), raw(HEAT, "Ability", 15, 1),
      raw(CHARGE, "Ability", 16, 1), raw(PRIME, "Ability", 17, 1), raw(FINISH, "Weaponskill", 58, 2.5),
    ],
    statuses: [900, 901, 902].map((id) => ({ id, name: { en: `S${id}`, de: "s", fr: "s", ja: "s", cn: "s" }, maxStacks: 0 })),
  };
  const def: JobDef = {
    job: "T", mainStat: "Dexterity", role: "other", melee: false, jobMod: 100, trait: 1, autoAttack: { potency: 0, delay: 3 }, speed: "sks",
    defaultStats: { weaponDamage: 150, mainStat: 5000, determination: 2000, criticalHit: 2000, directHit: 1000, speed: 420, tenacity: 420 },
    icons: "T", roleIcons: "T", pet: { mainStatOffset: 0, jobMod: 100 },
    resources: [{ id: "gauge", name: { en: "G", de: "G", fr: "G", ja: "G", cn: "G" }, max: 100, start: 0 }],
    statuses: [
      { id: "mark", raw: 900, duration: 10, detonate: { potency: 100, max: 3 } },
      { id: "hot", raw: 901, duration: 10, weaponskillPotency: 20 },
      { id: "buff", raw: 902, duration: 30, damage: 1.5 },
      { id: "out", raw: 0, nameOf: SUMMON, duration: 12 },
      { id: "primed", raw: 0, nameOf: PRIME, duration: 10 },
    ],
    actions: [
      { id: STRIKE, potency: 200 },
      { id: SWEEP, potency: 100, targets: "all" },
      { id: OPENING, inCombat: true, grant: [{ status: "buff" }] },
      {
        id: SUMMON, pet: true, requires: [{ status: "out", not: true }], grant: [{ status: "out" }],
        cost: [{ resource: "gauge", amount: 50, growHits: 2 }],
        hits: [{ delay: 5, potency: 100, cut: "drop" }, { delay: 8, potency: 100, cut: "drop" }, { delay: 10, potency: 300, cut: "finish" }, { delay: 12, potency: 400, cut: "finish" }],
      },
      { id: DISMISS, requires: [{ status: "out" }], cutsPet: { of: SUMMON, status: "out" } },
      { id: MARK, grant: [{ status: "mark" }] },
      { id: BURST, requires: [{ status: "mark" }], detonates: "mark" },
      { id: HEAT, grant: [{ status: "hot" }] },
      { id: CHARGE, gain: [{ resource: "gauge", amount: 25 }] },
      // a status granted a moment after the ability, which the weaponskill after it needs
      { id: PRIME, grant: [{ status: "primed", delay: 0.6 }] },
      { id: FINISH, potency: 300, requires: [{ status: "primed" }] },
    ],
  };
  const job = compileJob(def, data, []);
  const play = (steps: number[], prepull: RotationDoc["prepull"] = []): SimResult => simulate(job, { ...rotationOf(job, steps), prepull });
  const pet = (result: SimResult) => result.events.filter((e) => e.kind === "pet").map((e) => [e.at, e.potency]);
  /** The hits of the step that used `id`: for Mark, what it dealt when it ended. */
  const hitsOf = (result: SimResult, id: number) => {
    const src = result.placed.findIndex((p) => p.action?.id === id);
    return result.events.filter((e) => e.src === src);
  };

  it("names a status the game has no row for after an action", () => {
    expect(job.statuses[3].name.en).toBe("A4");
  });

  it("refuses an action only for the fight before the pull", () => {
    const before = play([STRIKE], [{ a: OPENING, at: -1 }]);
    expect(before.placed[0].error).toEqual({ code: "combat" });
    expect(before.errors).toBe(1);
    expect(play([STRIKE, OPENING, STRIKE]).errors).toBe(0);
  });

  it("makes a pet's hits grow with the gauge it takes, in a straight line from the least to twice at full", () => {
    const at = (charges: number) => play([STRIKE, ...new Array(charges).fill(CHARGE).flatMap((c) => [c, STRIKE]), SUMMON, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE]);
    expect(at(1).placed.find((p) => p.action.id === SUMMON).error).toEqual({ code: "resource", resource: 0, amount: 50, has: 25 });
    expect(pet(at(2)).map(([, potency]) => potency)).toEqual([100, 100, 300, 400]);
    expect(pet(at(3)).map(([, potency]) => potency)).toEqual([150, 150, 450, 600]);
    expect(pet(at(4)).map(([, potency]) => potency)).toEqual([200, 200, 600, 800]);
    // it takes all the gauge has
    expect(at(3).series[0].pop()[1]).toBe(0);
  });

  it("cuts a pet short: drops what it would still do, brings its last hits forward and ends its being out", () => {
    const steps = [STRIKE, CHARGE, STRIKE, CHARGE, SUMMON, STRIKE, STRIKE, STRIKE, DISMISS, STRIKE];
    const result = play(steps);
    expect(result.errors).toBe(0);
    const summon = result.placed.find((p) => p.action.id === SUMMON).at;
    const dismiss = result.placed.find((p) => p.action.id === DISMISS).at;
    // the first hit has landed; the second is dropped; the last two come at once, 2 s apart
    expect(pet(result)).toEqual([[summon + 5, 100], [dismiss, 300], [dismiss + 2, 400]]);
    const out = result.spans.filter((span) => span.status === 3);
    expect(out.length).toBe(1);
    expect(out[0].to).toBeCloseTo(dismiss + 2, 6);
    // and it cannot be called again while it is out
    expect(play([STRIKE, CHARGE, STRIKE, CHARGE, SUMMON, STRIKE, CHARGE, STRIKE, CHARGE, STRIKE, STRIKE, SUMMON]).placed.pop().error)
      .toEqual({ code: "status", status: 3, stacks: 0, not: true });
  });

  it("counts the weaponskills that land under a status on the target, and deals them when it ends", () => {
    const result = play([STRIKE, MARK, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE]);
    const mark = result.placed.find((p) => p.action.id === MARK);
    // four weaponskills land in its ten seconds: three count
    expect(mark.potency).toBe(300);
    expect(hitsOf(result, MARK).map((e) => [e.at, e.potency])).toEqual([[mark.at + 10, 300]]);
    expect(result.spans.find((span) => span.status === 0).to).toBeCloseTo(mark.at + 10, 6);
    // an ability that ends it deals what it has at once
    const early = play([STRIKE, MARK, STRIKE, STRIKE, BURST, STRIKE]);
    expect(early.errors).toBe(0);
    expect(early.placed.find((p) => p.action.id === MARK).potency).toBe(200);
    expect(hitsOf(early, MARK).map((e) => e.at)).toEqual([early.placed.find((p) => p.action.id === BURST).at]);
    expect(play([STRIKE, BURST]).placed[1].error.code).toBe("status");
  });

  it("deals what the status counted with the buffs of the moment it ends, never as a critical nor a direct hit", () => {
    const plain = play([STRIKE, MARK, STRIKE, STRIKE, STRIKE, STRIKE]);
    const buffed = play([STRIKE, OPENING, MARK, STRIKE, STRIKE, STRIKE, STRIKE]);
    const late = play([STRIKE, MARK, STRIKE, OPENING, STRIKE, STRIKE, STRIKE]);
    const blast = (result: SimResult) => hitsOf(result, MARK)[0];
    // a buff that is up when it ends counts, whether it came before the status or after it
    expect(blast(buffed).damage / blast(plain).damage).toBeCloseTo(1.5, 6);
    expect(blast(late).damage / blast(plain).damage).toBeCloseTo(1.5, 6);
    // the scale of damage over time, skill speed in it, times nothing for critical or direct hits
    expect(blast(plain).kind).toBe("dot");
    expect(blast(plain).damage).toBeCloseTo(300 * plain.cfg.scale.dot[0], 6);
  });

  it("counts a weaponskill that lands at the moment the status ends", () => {
    // Mark before the pull at -5 ends at 5: the weaponskills at 0, 2.5 and 5 all count
    const result = play([STRIKE, STRIKE, STRIKE, STRIKE], [{ a: MARK, at: -5 }]);
    expect(result.placed.filter((p) => p.action?.id === STRIKE).map((p) => p.at)).toEqual([0, 2.5, 5, 7.5]);
    expect(result.placed.find((p) => p.action?.id === MARK).potency).toBe(300);
    expect(hitsOf(result, MARK).map((e) => [e.at, e.potency])).toEqual([[5, 300]]);
    // and one that lands a moment after it does not
    const after = play([STRIKE, STRIKE, STRIKE], [{ a: MARK, at: -4.9 }]);
    expect(after.placed.find((p) => p.action?.id === MARK).potency).toBe(300);
    const before = play([STRIKE, STRIKE, STRIKE], [{ a: MARK, at: -5.1 }]);
    expect(before.placed.find((p) => p.action?.id === MARK).potency).toBe(200);
  });

  it("adds a status's potency to the weaponskills that hit one enemy", () => {
    const result = play([STRIKE, HEAT, STRIKE, SWEEP]);
    expect(result.placed.map((p) => p.potency)).toEqual([200, 0, 220, 100]);
  });

  it("weaves an ability late only where that leaves the next weaponskill what it needs", () => {
    const lateDoc = (next: number): RotationDoc => {
      const doc = rotationOf(job, [STRIKE, PRIME, next]);
      doc.steps[1] = { a: PRIME, o: { [LATE_WEAVE]: true } };
      return doc;
    };
    // late, its status would come 0.1 s after the weaponskill that needs it: it is used early
    const needs = simulate(job, lateDoc(FINISH));
    expect(needs.errors).toBe(0);
    expect(needs.placed[1].at).toBeCloseTo(0.5, 6);
    expect(needs.placed[1].late).toBeUndefined();
    expect(needs.placed[2].ok).toBe(true);
    // before one that does not need it, it is used late
    const free = simulate(job, lateDoc(STRIKE));
    expect(free.errors).toBe(0);
    expect(free.placed[1].at).toBeCloseTo(2, 6);
    expect(free.placed[1].late).toBe(true);
  });
});

/**
 * The pieces of the engine a Bard needs and others may use, on a small job of their own: effects
 * that come by chance at their average rate, ticks of a status that may not come, a gauge that
 * belongs to whichever song is up, haste by a count, potency by what a gauge held, statuses as
 * strong as a count, and damage over time started over.
 */
describe("rotation simulation of chances, songs and counts", () => {
  const STRIKE = 1, JAB = 2, SPEND = 3, SING_A = 4, SING_B = 5, SING_C = 6, NOTE = 7, PLAY = 8, APEX = 9, HIT = 10, FINALE = 11;
  const ENCORE = 12, BITE = 13, JAWS = 14, BUFF = 15, CHARGE = 16, CODA = 17;
  const raw = (id: number, kind: string, group: number, recast: number): RawAction => ({
    id, name: { en: `A${id}`, de: `A${id}`, fr: `A${id}`, ja: `A${id}`, cn: `A${id}` }, level: 1, kind, recast, cast: 0, comboFrom: 0,
    group, group2: 0, charges: 0, player: true, preservesCombo: true, role: false, description: "",
  });
  const ws = (id: number) => raw(id, "Weaponskill", 58, 2.5);
  const data: RawJob = {
    job: "U",
    version: "",
    actions: [
      ws(STRIKE), ws(JAB), ws(SPEND), raw(SING_A, "Ability", 10, 60), raw(SING_B, "Ability", 11, 60), raw(SING_C, "Ability", 12, 60),
      raw(NOTE, "Ability", 13, 10), raw(PLAY, "Ability", 14, 1), ws(APEX), raw(HIT, "Ability", 15, 15), raw(FINALE, "Ability", 16, 60),
      ws(ENCORE), ws(BITE), ws(JAWS), raw(BUFF, "Ability", 17, 120), raw(CHARGE, "Ability", 18, 1), raw(CODA, "Ability", 19, 1),
    ],
    statuses: [910, 911, 912, 913, 914, 915, 916, 917, 918, 919, 920].map((id) => ({ id, name: { en: `S${id}`, de: "s", fr: "s", ja: "s", cn: "s" }, maxStacks: 0 })),
  };
  const name = (en: string) => ({ en, de: en, fr: en, ja: en, cn: en });
  const def: JobDef = {
    job: "U", mainStat: "Dexterity", role: "other", melee: false, jobMod: 100, trait: 1, autoAttack: { potency: 0, delay: 3 }, speed: "sks",
    defaultStats: { weaponDamage: 150, mainStat: 5000, determination: 2000, criticalHit: 2000, directHit: 1000, speed: 420, tenacity: 420 },
    icons: "U", roleIcons: "U",
    resources: [
      { id: "note", name: name("note"), max: 3, start: 0, under: [{ status: "songA", max: 2 }, { status: "songC", max: 3 }, { status: "songB", max: 0 }] },
      { id: "power", name: name("power"), max: 100, start: 0 },
      { id: "coda1", name: name("coda1"), max: 1, start: 0, noWaste: true },
      { id: "coda2", name: name("coda2"), max: 1, start: 0, noWaste: true },
    ],
    statuses: [
      { id: "lucky", raw: 910, duration: 30 },
      { id: "songA", raw: 911, duration: 12, group: "song", tick: { every: 3, chance: 0.5, proc: "p", gain: [{ resource: "note", amount: 1 }, { resource: "power", amount: 10 }] } },
      { id: "songB", raw: 912, duration: 12, group: "song", tick: { every: 3, chance: 0.5, proc: "p", gain: [{ resource: "power", amount: 10 }], reduce: [{ action: HIT, seconds: 5 }] } },
      {
        id: "songC", raw: 913, duration: 12, group: "song", hastePer: { resource: "note", haste: 10 }, leaves: { status: "echo", stacksFrom: "note" },
        tick: { every: 3, chance: 0.5, proc: "p", gain: [{ resource: "note", amount: 1 }] },
      },
      { id: "echo", raw: 914, duration: 30, strength: true, group: "army" },
      { id: "muse", raw: 915, duration: 10, strength: true, hasteByStacks: [5, 10, 20], group: "army" },
      { id: "ready", raw: 916, duration: 10 },
      { id: "fin", raw: 917, duration: 20, strength: true, damageByStacks: [1.1, 1.2] },
      { id: "encore", raw: 918, duration: 30, strength: true },
      { id: "bite", raw: 919, duration: 15 },
      { id: "buff", raw: 920, duration: 30, damage: 1.5 },
    ],
    actions: [
      { id: STRIKE, potency: 200, grant: [{ status: "lucky", chance: 0.5 }] },
      { id: JAB, potency: 100, grant: [{ status: "lucky", chance: 0.5 }] },
      { id: SPEND, potency: 300, requires: [{ status: "lucky" }], consume: ["lucky"] },
      {
        id: SING_A, grant: [
          { status: "songA" },
          { status: "muse", whenStatus: "songC", stacksFrom: { resource: "note" } },
          { status: "muse", whenStatus: "echo", stacksFrom: { status: "echo" } },
        ],
        gain: [{ resource: "coda1", amount: 1 }],
      },
      { id: SING_B, grant: [{ status: "songB" }], gain: [{ resource: "coda2", amount: 1 }] },
      { id: SING_C, grant: [{ status: "songC" }] },
      { id: NOTE, potency: 100, ticks: ["songA", "songB", "songC"] },
      { id: PLAY, requires: [{ status: "songA" }], cost: [{ resource: "note", amount: 1, byAmount: [100, 250] }] },
      { id: APEX, potency: 100, cost: [{ resource: "power", amount: 20, growTo: 500 }], grant: [{ status: "ready", atLeast: { resource: "power", amount: 80 } }] },
      { id: HIT, potency: 100 },
      { id: FINALE, spend: { of: ["coda1", "coda2"] }, grant: [{ status: "fin", bySpend: true }, { status: "encore", bySpend: true }] },
      { id: ENCORE, requires: [{ status: "encore" }], consume: ["encore"], potencyBy: { status: "encore", potency: [300, 600] } },
      { id: BITE, potency: 50, dot: { potency: 10, duration: 15, status: "bite" } },
      { id: JAWS, potency: 50, refresh: [BITE] },
      { id: BUFF, grant: [{ status: "buff" }] },
      { id: CHARGE, gain: [{ resource: "power", amount: 30, chance: 0.5 }] },
      { id: CODA, gain: [{ resource: "coda1", amount: 1 }, { resource: "coda2", amount: 1 }] },
    ],
  };
  const job = compileJob(def, data, []);
  const index = (id: string) => job.statuses.findIndex((s) => s.id === id);
  const play = (steps: number[]): SimResult => simulate(job, rotationOf(job, steps));
  const used = (result: SimResult, id: number, n = 0) => result.placed.filter((p) => p.action?.id === id)[n];
  const gauge = (result: SimResult, id: string, time: number) =>
    result.series[job.resources.findIndex((r) => r.id === id)].filter(([t]) => t <= time + 1e-6).pop()[1];
  const spans = (result: SimResult, id: string) => result.spans.filter((s) => s.status === index(id)).map((s) => [+s.from.toFixed(6), +s.to.toFixed(6)]);
  /** Seconds between the starts of the weaponskills of a result. */
  const gaps = (result: SimResult) => {
    const at = result.placed.filter((p) => p.action?.gcd).map((p) => p.at);
    return at.slice(1).map((t, i) => +(t - at[i]).toFixed(6));
  };
  const gcd = (haste: number) => +scaledTime(buildConfig(job, emptyRotation(job).settings), 2.5, haste).toFixed(6);

  it("grants what comes by chance whole, when the counter the actions share reaches 1", () => {
    // 0.5 from Strike, 1 with Jab: Lucky comes with the second
    const result = play([STRIKE, JAB, SPEND, SPEND]);
    expect(spans(result, "lucky")).toEqual([[2.5, 5]]);
    expect(result.placed.map((p) => p.ok)).toEqual([true, true, true, false]);
    expect(play([STRIKE, SPEND]).placed[1].error.code).toBe("status");
    // one that comes while it is up only grants it again: the second Lucky is lost
    const twice = play([STRIKE, JAB, STRIKE, JAB, SPEND, SPEND]);
    expect(spans(twice, "lucky")).toEqual([[2.5, 10]]);
    expect(twice.placed.map((p) => p.ok)).toEqual([true, true, true, true, true, false]);
    // a gain by chance: 30 with the second
    const gains = play([STRIKE, CHARGE, STRIKE, CHARGE, STRIKE]);
    expect([gauge(gains, "power", 1), gauge(gains, "power", 3)]).toEqual([0, 30]);
  });

  it("ticks a status's chance every few seconds from its use while it is up, the last as it ends, on a counter songs share", () => {
    const result = play([STRIKE, SING_A, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE]);
    // ticks at 3.5, 6.5, 9.5 and 12.5 (as it ends): the second and the fourth come
    const power = result.series[job.resources.findIndex((r) => r.id === "power")];
    expect(power.map(([t, v]) => [+t.toFixed(3), v])).toEqual([[0, 0], [6.5, 10], [12.5, 20]]);
    expect(gauge(result, "note", 7)).toBe(1);
    expect(gauge(result, "note", 12.5 - 1.5e-6)).toBe(2);
    // and the gauge that belongs to it empties with it
    expect(gauge(result, "note", 15)).toBe(0);
    // another song ends it, and its ticks; the counter goes on with the ticks of B, from its use
    const swap = play([STRIKE, SING_A, STRIKE, SING_B, STRIKE, STRIKE, STRIKE, STRIKE]);
    expect(used(swap, SING_B).at).toBeCloseTo(3, 6);
    expect(spans(swap, "songA")).toEqual([[0.5, 3]]);
    expect(gauge(swap, "power", 8.9)).toBe(0);
    expect(gauge(swap, "power", 9)).toBe(10);
  });

  it("holds a gauge only up to the song's own limit, and empties it when another song is sung", () => {
    // Note gives a tick's effect for sure: under A one note each, two at most (one at 1 s, the tick at 6.5 s)
    const full = play([STRIKE, SING_A, NOTE, STRIKE, STRIKE, STRIKE, STRIKE, NOTE, STRIKE]);
    expect(used(full, NOTE, 1).wasted).toEqual([{ resource: 0, amount: 1 }]);
    // (and the tick as A ends comes on top of the two)
    expect(full.wasted[0]).toBe(2);
    const result = play([STRIKE, SING_A, NOTE, STRIKE, STRIKE, STRIKE, SING_B, NOTE, STRIKE, STRIKE, STRIKE]);
    expect(gauge(result, "note", used(result, SING_B).at - 0.01)).toBe(2);
    expect(gauge(result, "note", used(result, SING_B).at)).toBe(0);
    // under B nothing: a tick of B gives power and takes 5 s off Hit
    expect(gauge(result, "note", 30)).toBe(0);
    expect(result.wasted[0]).toBe(0);
    const hit = play([STRIKE, HIT, SING_B, STRIKE, NOTE, HIT, STRIKE]);
    expect(used(hit, HIT, 1).ok).toBe(false);
    const shorter = play([STRIKE, HIT, SING_B, STRIKE, NOTE, STRIKE, STRIKE, STRIKE, STRIKE, HIT, STRIKE]);
    // 15 s less the 5 of Note, and the tick of B at 3.5 s if it came
    expect(used(shorter, HIT, 1).ok).toBe(true);
    expect(used(shorter, HIT, 1).at).toBeLessThan(15);
  });

  it("deals the potency of a table for all a gauge held", () => {
    const one = play([STRIKE, SING_A, NOTE, STRIKE, PLAY, STRIKE]);
    expect(used(one, PLAY).potency).toBe(100);
    const two = play([STRIKE, SING_A, NOTE, STRIKE, STRIKE, STRIKE, PLAY, STRIKE]);
    expect(gauge(two, "note", used(two, PLAY).at - 0.01)).toBe(2);
    expect(used(two, PLAY).potency).toBe(250);
    expect(gauge(two, "note", used(two, PLAY).at)).toBe(0);
    expect(play([STRIKE, SING_A, PLAY]).placed[2].error.code).toBe("resource");
    expect(play([STRIKE, PLAY]).placed[1].error.code).toBe("status");
  });

  it("makes an action's potency grow with all a gauge held, and grants only from a level of it", () => {
    const apex = (charges: number) => {
      const steps = [STRIKE];
      for (let i = 0; i < charges; i++) {
        steps.push(CHARGE, CHARGE, STRIKE);
      }
      return play([...steps, APEX, STRIKE]);
    };
    // each pair of Charges is 30
    expect(apex(0).placed.find((p) => p.action.id === APEX).error).toEqual({ code: "resource", resource: 1, amount: 20, has: 0 });
    expect(used(apex(1), APEX).potency).toBe(100 + (400 * 10) / 80);
    expect(used(apex(2), APEX).potency).toBe(100 + (400 * 40) / 80);
    expect(spans(apex(2), "ready")).toEqual([]);
    expect(used(apex(3), APEX).potency).toBe(100 + (400 * 70) / 80);
    expect(spans(apex(3), "ready").length).toBe(1);
    expect(used(apex(4), APEX).potency).toBe(500);
    expect(spans(apex(4), "ready").length).toBe(1);
    expect(gauge(apex(4), "power", 60)).toBe(0);
  });

  it("shortens the global cooldown by a gauge's count, and by the stacks of a status granted with it", () => {
    // under C: 10% for each note; Note gives one for sure
    const result = play([STRIKE, SING_C, NOTE, STRIKE, STRIKE, STRIKE, STRIKE]);
    // (the first weaponskill's global cooldown started before)
    expect(gaps(result).slice(0, 3)).toEqual([2.5, gcd(10), gcd(10)]);
    // singing A while C has notes: Muse by their count, and the notes go with C
    const muse = play([STRIKE, SING_C, NOTE, STRIKE, SING_A, STRIKE, STRIKE, STRIKE]);
    expect(job.statuses[index("muse")].hasteByStacks).toEqual([5, 10, 20]);
    expect(muse.spans.filter((s) => s.status === index("muse")).length).toBe(1);
    // (Strike at 2.5 s was pressed under C with one note)
    expect(gaps(muse).slice(0, 3)).toEqual([2.5, gcd(10), gcd(5)]);
  });

  it("leaves a status with the count of its gauge when it runs out, and grants by it later", () => {
    // C at 0.5 with a sure note runs out at 12.5: Echo with one or more
    const result = play([STRIKE, SING_C, NOTE, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE, SING_A, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE]);
    const echo = spans(result, "echo");
    expect(echo.length).toBe(1);
    expect(echo[0][0]).toBeCloseTo(12.5, 6);
    // singing A grants Muse from it, and Muse ends it
    const sung = used(result, SING_A).at;
    expect(echo[0][1]).toBeCloseTo(sung, 6);
    expect(spans(result, "muse")).toEqual([[sung, sung + 10]]);
    // a song that another one ends leaves nothing
    expect(spans(play([STRIKE, SING_C, NOTE, STRIKE, SING_B, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE]), "echo")).toEqual([]);
  });

  it("grants statuses as strong as the gauges an action empties, and spends them whole", () => {
    const one = play([STRIKE, SING_A, FINALE, ENCORE, STRIKE, ENCORE]);
    expect(used(one, ENCORE).potency).toBe(300);
    expect(used(one, ENCORE, 1).ok).toBe(false);
    expect(used(one, STRIKE, 1).factor / used(one, STRIKE).factor).toBeCloseTo(1.1, 6);
    const two = play([STRIKE, CODA, FINALE, ENCORE, STRIKE]);
    expect(used(two, ENCORE).potency).toBe(600);
    expect(used(two, STRIKE, 1).factor / used(two, STRIKE).factor).toBeCloseTo(1.2, 6);
    expect(gauge(two, "coda1", 3)).toBe(0);
    expect(play([STRIKE, FINALE]).placed[1].error.code).toBe("resource");
  });

  it("starts damage over time over only while it is on the target, with the buffs of now", () => {
    const ticks = (result: SimResult) => result.events.filter((e) => e.kind === "dot");
    const once = play([BITE, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE]);
    expect(spans(once, "bite")).toEqual([[0, 15]]);
    expect(ticks(once).length).toBe(5);
    // Jaws at 7.5 replaces the ticks after it with five from then, and the status with them
    const again = play([BITE, STRIKE, BUFF, STRIKE, JAWS, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE]);
    const jaws = used(again, JAWS).at;
    expect(jaws).toBeCloseTo(7.5, 6);
    // (the tick due as it is used lands)
    expect(ticks(again).map((e) => +e.at.toFixed(6))).toEqual([1.5, 4.5, 7.5, 9, 12, 15, 18, 21]);
    expect(spans(again, "bite")).toEqual([[0, 22.5]]);
    expect(ticks(again)[3].damage / ticks(again)[0].damage).toBeCloseTo(1.5, 6);
    expect(used(again, JAWS).potency).toBe(50 + 5 * 10);
    // with nothing on the target it only hits
    const alone = play([JAWS, STRIKE, STRIKE]);
    expect(ticks(alone)).toEqual([]);
    expect(spans(alone, "bite")).toEqual([]);
    // nor once it has worn off
    const late = play([BITE, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE, JAWS, STRIKE, STRIKE]);
    expect(used(late, JAWS).at).toBeCloseTo(17.5, 6);
    expect(ticks(late).length).toBe(5);
  });
});

/**
 * The pieces of the engine the casters share, on a small job of their own: statuses that make the
 * next spell instant, grants with a count of stacks of their own, a mark the model keeps, and no
 * auto-attacks for a job whose auto-attack has no potency.
 */
describe("rotation simulation of casts", () => {
  const LONG = 1, SHORT = 2, QUICK = 3, STRIKE = 4, SWIFT = 5, TRIPLE = 6, ACCEL = 7, WEAVE = 8, GRAND = 9, ICE3 = 10, ICE1 = 11, ICE0 = 12;
  const raw = (id: number, kind: string, group: number, recast: number, cast = 0): RawAction => ({
    id, name: { en: `A${id}`, de: `A${id}`, fr: `A${id}`, ja: `A${id}`, cn: `A${id}` }, level: 1, kind, recast, cast, comboFrom: 0,
    group, group2: 0, charges: 0, player: true, preservesCombo: true, role: false, description: "",
  });
  const data: RawJob = {
    job: "C",
    version: "",
    actions: [
      raw(LONG, "Spell", 58, 2.5, 3), raw(SHORT, "Spell", 58, 2.5, 2), raw(QUICK, "Spell", 58, 2.5), raw(STRIKE, "Weaponskill", 58, 2.5, 1.5),
      raw(SWIFT, "Ability", 10, 40), raw(TRIPLE, "Ability", 11, 60), raw(ACCEL, "Ability", 12, 1), raw(WEAVE, "Ability", 13, 1),
      raw(GRAND, "Spell", 58, 2.5, 2.8), raw(ICE3, "Ability", 14, 1), raw(ICE1, "Ability", 15, 1), raw(ICE0, "Ability", 16, 1),
    ],
    statuses: [930, 931, 932, 933, 934].map((id) => ({ id, name: { en: `S${id}`, de: "s", fr: "s", ja: "s", cn: "s" }, maxStacks: 0 })),
  };
  const def: JobDef = {
    job: "C", mainStat: "Intelligence", role: "other", melee: false, jobMod: 115, trait: 1.3, autoAttack: { potency: 0, delay: 3 }, speed: "sps",
    defaultStats: { weaponDamage: 150, mainStat: 5000, determination: 2000, criticalHit: 2000, directHit: 1000, speed: 420, tenacity: 420 },
    icons: "C", roleIcons: "C",
    resources: [],
    statuses: [
      { id: "swift", raw: 930, duration: 10, swift: true },
      { id: "triple", raw: 931, duration: 15, stacks: 3, swift: true },
      { id: "accel", raw: 932, duration: 20, swift: [SHORT] },
      { id: "ice", raw: 933, duration: 30, stacks: 3 },
      { id: "mark", raw: 934, duration: 0, hidden: true },
    ],
    actions: [
      { id: LONG, potency: 300 },
      { id: SHORT, potency: 200 },
      { id: QUICK, potency: 150 },
      { id: STRIKE, potency: 100 },
      { id: SWIFT, grant: [{ status: "swift" }] },
      { id: TRIPLE, grant: [{ status: "triple" }] },
      { id: ACCEL, grant: [{ status: "accel" }] },
      { id: WEAVE, utility: true },
      // a variant that names one of the statuses that make it instant: that one is spent once
      { id: GRAND, potency: 400, when: [{ status: "triple", potency: 500 }] },
      { id: ICE3, grant: [{ status: "ice" }, { status: "mark" }] },
      { id: ICE1, grant: [{ status: "ice", stacks: 1 }] },
      { id: ICE0, grant: [{ status: "ice", stacks: 0 }] },
    ],
  };
  const job = compileJob(def, data, []);
  const index = (id: string) => job.statuses.findIndex((s) => s.id === id);
  const docOf = (steps: number[], prepull: RotationDoc["prepull"] = []): RotationDoc => ({ ...rotationOf(job, steps), prepull });
  const play = (steps: number[], prepull: RotationDoc["prepull"] = []): SimResult => simulate(job, docOf(steps, prepull));
  /** The state a rotation leaves, with the stacks of each status. */
  const after = (steps: number[], prepull: RotationDoc["prepull"] = []) => {
    const doc = docOf(steps, prepull);
    const sim = newSim(buildConfig(job, doc.settings));
    run(sim, doc);
    return sim.state;
  };
  const up = (state: ReturnType<typeof after>, id: string) => state.until[index(id)] > state.now ? state.stacks[index(id)] || 1 : 0;
  const cast = (seconds: number) => scaledTime(buildConfig(job, emptyRotation(job).settings), seconds);

  it("casts a spell when nothing makes it instant", () => {
    const result = play([LONG, QUICK]);
    expect(result.placed[0].cast).toBeCloseTo(cast(3), 6);
    expect(result.events[0].at).toBeCloseTo(cast(3), 6);
    expect(result.placed[1].at).toBeCloseTo(cast(3) + 0.1, 6);
  });

  it("makes a cast under such a status instant in every way, and spends the status", () => {
    const result = play([LONG, WEAVE, QUICK], [{ a: SWIFT, at: -1 }]);
    expect(result.errors).toBe(0);
    expect(result.placed.map((p) => p.cast)).toEqual([0, 0, 0, 0]);
    // the hit lands at once, an ability fits after it, and the next spell comes on the global cooldown
    expect(result.events.map((e) => e.at)).toEqual([0, 2.5]);
    expect(result.placed[2].at).toBeCloseTo(0.5, 6);
    expect(result.placed[3].at).toBeCloseTo(2.5, 6);
    expect(result.spans.find((s) => s.status === index("swift")).to).toBe(0);
    // without it the ability has no room after a cast of 3 s
    expect(play([LONG, WEAVE, QUICK]).placed[1].error).toEqual({ code: "noRoom" });
  });

  it("spends one stack a cast: with three, one is left two casts later", () => {
    const state = after([LONG, LONG], [{ a: TRIPLE, at: -1 }]);
    expect(up(state, "triple")).toBe(1);
    expect(play([LONG, LONG], [{ a: TRIPLE, at: -1 }]).placed.slice(1).map((p) => p.cast)).toEqual([0, 0]);
    // a variant that names it spends it once, not twice
    expect(up(after([GRAND], [{ a: TRIPLE, at: -1 }]), "triple")).toBe(2);
    expect(play([GRAND], [{ a: TRIPLE, at: -1 }]).placed[1]).toMatchObject({ cast: 0, potency: 500 });
  });

  it("leaves it alone for a spell that takes no cast time, and for a weaponskill", () => {
    const instant = play([QUICK, LONG], [{ a: SWIFT, at: -1 }]);
    expect(instant.placed.map((p) => p.cast)).toEqual([0, 0, 0]);
    expect(instant.spans.find((s) => s.status === index("swift")).to).toBeCloseTo(2.5, 6);
    const strike = play([STRIKE], [{ a: SWIFT, at: -1 }]);
    expect(strike.placed[1].cast).toBeCloseTo(cast(1.5), 6);
    expect(up(after([STRIKE], [{ a: SWIFT, at: -1 }]), "swift")).toBe(1);
  });

  it("makes only the spells of its list instant, and leaves the others' casts alone", () => {
    const result = play([LONG, SHORT], [{ a: ACCEL, at: -1 }]);
    expect(result.placed[1].cast).toBeCloseTo(cast(3), 6);
    expect(result.placed[2].cast).toBe(0);
    expect(up(after([LONG], [{ a: ACCEL, at: -1 }]), "accel")).toBe(1);
    expect(up(after([LONG, SHORT], [{ a: ACCEL, at: -1 }]), "accel")).toBe(0);
  });

  it("spends the first of the job's list when two are up, and keeps the other", () => {
    // Triple is granted first; Swift is first in the list
    const state = after([LONG], [{ a: TRIPLE, at: -2 }, { a: SWIFT, at: -1 }]);
    expect(up(state, "swift")).toBe(0);
    expect(up(state, "triple")).toBe(3);
  });

  it("refuses a list that names an action the model does not have", () => {
    const wrong: JobDef = { ...def, statuses: def.statuses.map((s) => (s.id === "accel" ? { ...s, swift: [999] } : s)) };
    expect(() => compileJob(wrong, data, [])).toThrow('C: no action 999 for status "accel" to make instant');
  });

  it("grants a status with the stacks the grant names, not its own", () => {
    expect(after([QUICK, ICE3]).stacks[index("ice")]).toBe(3);
    expect(after([QUICK, ICE1]).stacks[index("ice")]).toBe(1);
    expect(job.actions.find((a) => a.id === ICE1).grant[0].stacks).toBe(1);
    // with none it is not granted
    expect(up(after([QUICK, ICE0]), "ice")).toBe(0);
  });

  it("keeps a hidden status as any other", () => {
    const result = play([QUICK, ICE3, QUICK]);
    expect(result.spans.filter((s) => s.status === index("mark")).map((s) => s.from)).toEqual([0.5]);
  });

  it("makes no auto-attacks when their potency is 0, and makes them when it is not", () => {
    expect(play([QUICK, QUICK, QUICK, QUICK]).events.filter((e) => e.kind === "auto")).toEqual([]);
    const melee = compileJob({ ...def, autoAttack: { potency: 90, delay: 3 } }, data, []);
    const autos = simulate(melee, rotationOf(melee, [QUICK, QUICK, QUICK, QUICK])).events.filter((e) => e.kind === "auto");
    expect(autos.map((e) => e.at)).toEqual([0, 3, 6, 9]);
    expect(autos.every((e) => e.potency === 90 && e.damage > 0)).toBe(true);
  });
});

/**
 * The pieces of the engine a Pictomancer brought, on a small job of their own: haste for some
 * actions only (Inspiration), a status its last stack spent grants (Rainbow Bright), a global
 * cooldown nothing shortens (a Motif's), and another global cooldown under a status (Rainbow Drip).
 */
describe("rotation simulation of a painter's pieces", () => {
  const HASTED = 1, PLAIN = 2, INSPIRE = 3, MOTIF = 4, DRIP = 5, QUICKEN = 6, END = 7;
  const raw = (id: number, kind: string, group: number, recast: number, cast = 0): RawAction => ({
    id, name: { en: `A${id}`, de: `A${id}`, fr: `A${id}`, ja: `A${id}`, cn: `A${id}` }, level: 1, kind, recast, cast, comboFrom: 0,
    group, group2: 0, charges: 0, player: true, preservesCombo: true, role: false, description: "",
  });
  const data: RawJob = {
    job: "P",
    version: "",
    actions: [
      raw(HASTED, "Spell", 58, 2.5, 1.5), raw(PLAIN, "Spell", 58, 2.5, 1.5), raw(INSPIRE, "Ability", 10, 1), raw(MOTIF, "Spell", 58, 4, 3),
      raw(DRIP, "Spell", 58, 6, 4), raw(QUICKEN, "Ability", 11, 1), raw(END, "Ability", 12, 1),
    ],
    statuses: [950, 951, 952, 953].map((id) => ({ id, name: { en: `S${id}`, de: "s", fr: "s", ja: "s", cn: "s" }, maxStacks: 0 })),
  };
  const def: JobDef = {
    job: "P", mainStat: "Intelligence", role: "other", melee: false, jobMod: 115, trait: 1.3, autoAttack: { potency: 0, delay: 3 }, speed: "sps",
    defaultStats: { weaponDamage: 150, mainStat: 5000, determination: 2000, criticalHit: 2000, directHit: 1000, speed: 420, tenacity: 420 },
    icons: "P", roleIcons: "P",
    resources: [],
    statuses: [
      { id: "inspired", raw: 950, duration: 30, stacks: 5, haste: 25, hasteFor: [HASTED, MOTIF], emptied: "bright", group: "g" },
      { id: "bright", raw: 951, duration: 30 },
      { id: "quick", raw: 952, duration: 30, haste: 20 },
      { id: "other", raw: 953, duration: 30, group: "g" },
    ],
    actions: [
      { id: HASTED, potency: 300, consume: ["inspired"] },
      { id: PLAIN, potency: 300 },
      { id: INSPIRE, grant: [{ status: "inspired" }] },
      { id: MOTIF, fixedGlobal: true, instantBefore: true },
      { id: DRIP, potency: 1000, when: [{ status: "bright", instant: true, global: 2.5 }] },
      { id: QUICKEN, grant: [{ status: "quick" }] },
      { id: END, grant: [{ status: "other" }] },
    ],
  };
  const job = compileJob(def, data, []);
  const index = (id: string) => job.statuses.findIndex((s) => s.id === id);
  const docOf = (steps: number[], prepull: RotationDoc["prepull"] = [], speed = 420): RotationDoc => {
    const doc = { ...rotationOf(job, steps), prepull };
    doc.settings = { ...doc.settings, stats: { ...doc.settings.stats, speed } };
    return doc;
  };
  const play = (steps: number[], prepull: RotationDoc["prepull"] = [], speed = 420): SimResult => simulate(job, docOf(steps, prepull, speed));
  const time = (seconds: number, haste = 0, speed = 420) => {
    const doc = docOf([], [], speed);
    return scaledTime(buildConfig(job, doc.settings), seconds, haste);
  };
  const spans = (result: SimResult, id: string) => result.spans.filter((s) => s.status === index(id));
  const inspired = [{ a: INSPIRE, at: -1 }];

  it("hastes only the actions of its list, their cast and their global cooldown", () => {
    const result = play([HASTED, PLAIN, HASTED], inspired);
    expect(result.errors).toBe(0);
    const [, hasted, plain, again] = result.placed;
    expect(hasted.cast).toBeCloseTo(time(1.5, 25), 6);
    expect(plain.at - hasted.at).toBeCloseTo(time(2.5, 25), 6);
    expect(plain.cast).toBeCloseTo(time(1.5), 6);
    expect(again.at - plain.at).toBeCloseTo(time(2.5), 6);
    expect(time(2.5, 25)).toBeLessThan(time(2.5));
    // a status that hastes everything still hastes everything
    const quick = play([PLAIN, PLAIN], [{ a: QUICKEN, at: -1 }]);
    expect(quick.placed[2].at - quick.placed[1].at).toBeCloseTo(time(2.5, 20), 6);
  });

  it("leaves the auto-attacks alone", () => {
    const melee = compileJob({ ...def, autoAttack: { potency: 90, delay: 3 } }, data, []);
    const doc = { ...rotationOf(melee, [PLAIN, PLAIN, PLAIN, PLAIN]), prepull: inspired };
    expect(simulate(melee, doc).events.filter((e) => e.kind === "auto").map((e) => e.at)).toEqual([0, 3, 6, 9]);
  });

  it("refuses a list that names an action the model does not have", () => {
    const wrong: JobDef = { ...def, statuses: def.statuses.map((s) => (s.id === "inspired" ? { ...s, hasteFor: [999] } : s)) };
    expect(() => compileJob(wrong, data, [])).toThrow('P: no action 999 for status "inspired" to haste');
  });

  it("grants a status at once when an action spends the last stack", () => {
    const fifth = play([HASTED, HASTED, HASTED, HASTED, HASTED, PLAIN], inspired);
    expect(spans(fifth, "inspired").map((s) => s.to)).toEqual([fifth.placed[5].at]);
    expect(spans(fifth, "bright").map((s) => s.from)).toEqual([fifth.placed[5].at]);
    // four are not enough
    expect(spans(play([HASTED, HASTED, HASTED, HASTED, PLAIN], inspired), "bright")).toEqual([]);
  });

  it("does not grant it when the status runs out, nor when something else ends it", () => {
    const late = play([...Array(13).fill(PLAIN), HASTED], inspired);
    expect(late.placed[14].at).toBeGreaterThan(29);
    expect(spans(late, "bright")).toEqual([]);
    const ended = play([HASTED, HASTED, HASTED, HASTED, END, HASTED], inspired);
    expect(spans(ended, "inspired")[0].to).toBeCloseTo(ended.placed[5].at, 6);
    expect(spans(ended, "bright")).toEqual([]);
  });

  it("starts another global cooldown under a status, and spends it", () => {
    const steps = [HASTED, HASTED, HASTED, HASTED, HASTED, DRIP, DRIP, PLAIN];
    const result = play(steps, inspired);
    expect(result.errors).toBe(0);
    const [first, second, after] = result.placed.slice(6);
    expect(first.cast).toBe(0);
    expect(second.at - first.at).toBeCloseTo(time(2.5), 6);
    // the second has no Rainbow Bright left: its cast and its own global cooldown
    expect(second.cast).toBeCloseTo(time(4), 6);
    expect(after.at - second.at).toBeCloseTo(time(6), 6);
    expect(spans(result, "bright").map((s) => s.to)).toEqual([first.at]);
  });

  it("starts a global cooldown that neither speed nor haste shortens, and shortens its cast", () => {
    const fast = 2000;
    expect(time(4, 0, fast)).toBeLessThan(4);
    const motif = play([PLAIN, MOTIF, PLAIN], [], fast);
    expect(motif.placed[2].at - motif.placed[1].at).toBeCloseTo(4, 6);
    expect(motif.placed[1].cast).toBeCloseTo(time(3, 0, fast), 6);
    // haste for every action, or for this one (its cast only)
    const quick = play([MOTIF, PLAIN], [{ a: QUICKEN, at: -1 }]);
    expect(quick.placed[2].at - quick.placed[1].at).toBeCloseTo(4, 6);
    expect(quick.placed[1].cast).toBeCloseTo(time(3, 20), 6);
    const hasted = play([MOTIF, PLAIN], inspired);
    expect(hasted.placed[2].at - hasted.placed[1].at).toBeCloseTo(4, 6);
    expect(hasted.placed[1].cast).toBeCloseTo(time(3, 25), 6);
    // before the pull it takes no cast, and still its 4 s
    const before = play([PLAIN], [{ a: MOTIF, at: -4 }]);
    expect(before.placed[0]).toMatchObject({ ok: true, cast: 0 });
    expect(before.placed[1].at).toBeCloseTo(0, 6);
  });
});

/**
 * The pieces of the engine a Red Mage brought, on a small job of its own: a status a spell with a
 * cast time grants (Dualcast) that only a weaponskill ends, a grant by chance made sure by the
 * status that made the cast instant or by a gauge under another, an ability that ends every combo,
 * and a status that raises magic damage only.
 */
describe("rotation simulation of a red mage's pieces", () => {
  const LONG = 1, SHORT = 2, QUICK = 3, FIN = 4, STRIKE = 5, NEXT = 6, ACCEL = 7, SWIFT = 8, MANA = 9, BUFF = 10, PHYS = 11, MAG = 12, WHITE = 13;
  const raw = (id: number, kind: string, group: number, recast: number, cast = 0, comboFrom = 0): RawAction => ({
    id, name: { en: `A${id}`, de: `A${id}`, fr: `A${id}`, ja: `A${id}`, cn: `A${id}` }, level: 1, kind, recast, cast, comboFrom,
    group, group2: 0, charges: 0, player: true, preservesCombo: false, role: false, description: "",
  });
  const data: RawJob = {
    job: "R",
    version: "",
    actions: [
      raw(LONG, "Spell", 58, 2.5, 5), raw(SHORT, "Spell", 58, 2.5, 2), raw(QUICK, "Spell", 58, 2.5), raw(FIN, "Spell", 58, 2.5),
      raw(STRIKE, "Weaponskill", 58, 2.5), raw(NEXT, "Weaponskill", 58, 2.5, 0, STRIKE), raw(ACCEL, "Ability", 10, 1), raw(SWIFT, "Ability", 11, 1),
      raw(MANA, "Ability", 12, 1), raw(BUFF, "Ability", 13, 1), raw(PHYS, "Ability", 14, 1), raw(MAG, "Ability", 15, 1), raw(WHITE, "Ability", 16, 1),
    ],
    statuses: [960, 961, 962, 963, 964].map((id) => ({ id, name: { en: `S${id}`, de: "s", fr: "s", ja: "s", cn: "s" }, maxStacks: 0 })),
  };
  const name = (en: string) => ({ en, de: en, fr: en, ja: en, cn: en });
  const def: JobDef = {
    job: "R", mainStat: "Intelligence", role: "other", melee: false, jobMod: 115, trait: 1.3, autoAttack: { potency: 0, delay: 3 }, speed: "sps",
    defaultStats: { weaponDamage: 150, mainStat: 5000, determination: 2000, criticalHit: 2000, directHit: 1000, speed: 420, tenacity: 420 },
    icons: "R", roleIcons: "R",
    resources: [
      { id: "black", name: name("black"), max: 100, start: 0 },
      { id: "white", name: name("white"), max: 100, start: 0 },
    ],
    statuses: [
      // of several up, the first is spent: Acceleration, then Dualcast, then Swiftcast
      { id: "accel", raw: 960, duration: 20, swift: [LONG] },
      { id: "dual", raw: 961, duration: 15, swift: true, afterCast: true, endsOnGcd: "weaponskill" },
      { id: "swift", raw: 962, duration: 10, swift: true },
      { id: "ready", raw: 963, duration: 30 },
      { id: "emb", raw: 964, duration: 20, damage: 1.1, magicOnly: true },
    ],
    actions: [
      { id: LONG, potency: 400, gain: [{ resource: "black", amount: 6 }], grant: [{ status: "ready", chance: 0.5, sureWith: "accel" }] },
      { id: SHORT, potency: 300 },
      { id: QUICK, potency: 500 },
      { id: FIN, potency: 600, gain: [{ resource: "black", amount: 20 }], grant: [{ status: "ready", chance: 0.2, chanceWhen: { less: "black", than: "white", chance: 1 } }] },
      { id: STRIKE, potency: 200 },
      { id: NEXT, potency: 100, combo: { potency: 400 } },
      { id: ACCEL, grant: [{ status: "accel" }] },
      { id: SWIFT, grant: [{ status: "swift" }] },
      { id: MANA, endsCombos: true },
      { id: BUFF, grant: [{ status: "emb" }] },
      { id: PHYS, potency: 100, physical: true },
      { id: MAG, potency: 100 },
      { id: WHITE, gain: [{ resource: "white", amount: 10 }] },
    ],
  };
  const job = compileJob(def, data, []);
  const index = (id: string) => job.statuses.findIndex((s) => s.id === id);
  const docOf = (steps: number[], prepull: RotationDoc["prepull"] = []): RotationDoc => ({ ...rotationOf(job, steps), prepull });
  const play = (steps: number[], prepull: RotationDoc["prepull"] = []): SimResult => simulate(job, docOf(steps, prepull));
  const after = (steps: number[], prepull: RotationDoc["prepull"] = []) => {
    const doc = docOf(steps, prepull);
    const sim = newSim(buildConfig(job, doc.settings));
    run(sim, doc);
    return sim.state;
  };
  const up = (state: ReturnType<typeof after>, id: string) => state.until[index(id)] > state.now;
  const cast = (seconds: number) => scaledTime(buildConfig(job, emptyRotation(job).settings), seconds);
  const casts = (result: SimResult) => result.placed.map((p) => +p.cast.toFixed(6));
  const proc = job.procs.indexOf(`grant:ready`);

  it("grants Dualcast with a spell that took a cast time, and makes the next spell instant with it", () => {
    expect(casts(play([SHORT, LONG, LONG]))).toEqual([+cast(2).toFixed(6), 0, +cast(5).toFixed(6)]);
    // the instant one grants none: the third is cast
    expect(up(after([SHORT, LONG]), "dual")).toBe(false);
    // a spell made instant by another status grants none either
    expect(casts(play([SHORT, LONG], [{ a: SWIFT, at: -1 }]))).toEqual([0, 0, +cast(5).toFixed(6)]);
    // before the pull a cast grants it as well, for the first spell of the fight
    expect(casts(play([LONG], [{ a: SHORT, at: -3 }]))).toEqual([+cast(2).toFixed(6), 0]);
  });

  it("leaves Dualcast for a spell without a cast time, and ends it with a weaponskill", () => {
    const quick = play([SHORT, QUICK, LONG]);
    expect(casts(quick)).toEqual([+cast(2).toFixed(6), 0, 0]);
    const strike = play([SHORT, STRIKE, LONG]);
    expect(casts(strike)).toEqual([+cast(2).toFixed(6), 0, +cast(5).toFixed(6)]);
    // (the last one, cast, grants it again)
    expect(strike.spans.filter((s) => s.status === index("dual")).map((s) => +s.to.toFixed(6))[0]).toBe(+strike.placed[1].at.toFixed(6));
  });

  it("spends Acceleration before Dualcast, and Dualcast before Swiftcast", () => {
    const accel = after([SHORT, LONG], [{ a: ACCEL, at: -1 }]);
    expect([up(accel, "accel"), up(accel, "dual")]).toEqual([false, true]);
    // (Swiftcast woven after an instant spell, with Dualcast up)
    const swift = after([SHORT, QUICK, SWIFT, LONG]);
    expect([up(swift, "dual"), up(swift, "swift")]).toEqual([false, true]);
  });

  it("makes a grant by chance sure, with no try, when the status it names made the cast instant", () => {
    // without: every second one, by the counter
    const plain = play([LONG, LONG]);
    expect(plain.spans.filter((s) => s.status === index("ready")).length).toBe(1);
    expect(after([LONG]).procs[proc]).toBeCloseTo(0.5, 9);
    // with Acceleration: at once, and the counter is left as it was
    const sure = after([LONG], [{ a: ACCEL, at: -1 }]);
    expect(up(sure, "ready")).toBe(true);
    expect(sure.procs[proc]).toBe(0);
    // Dualcast does not make it sure
    const dual = after([SHORT, LONG]);
    expect(up(dual, "ready")).toBe(false);
    expect(dual.procs[proc]).toBeCloseTo(0.5, 9);
  });

  it("takes another chance while one gauge holds less than another, before the action's own gain", () => {
    // 0 against 0: a fifth of a try
    const even = after([FIN]);
    expect(up(even, "ready")).toBe(false);
    expect(even.procs[proc]).toBeCloseTo(0.2, 9);
    // under the other: sure, and no try
    const under = after([QUICK, WHITE, FIN]);
    expect(up(under, "ready")).toBe(true);
    expect(under.procs[proc]).toBe(0);
    // the gauge before what the action gains: 20 Black after the first, 10 White, so the second takes its fifth
    const over = after([QUICK, WHITE, FIN, FIN]);
    expect(over.procs[proc]).toBeCloseTo(0.2, 9);
  });

  it("ends every combo in progress with an ability that says so", () => {
    expect(play([STRIKE, NEXT]).placed[1]).toMatchObject({ comboed: true, potency: 400 });
    expect(play([STRIKE, MANA, NEXT]).placed[2]).toMatchObject({ comboed: false, potency: 100 });
  });

  it("raises the damage of the job's magic and not that of its physical attacks", () => {
    const result = play([QUICK, PHYS, BUFF, QUICK, PHYS, MAG, LONG]);
    expect(result.errors).toBe(0);
    const [quick, phys, , again, physAgain, mag, long] = result.placed;
    expect(again.factor / quick.factor).toBeCloseTo(1.1, 6);
    expect(physAgain.factor / phys.factor).toBeCloseTo(1, 6);
    expect(mag.factor / phys.factor).toBeCloseTo(1.1, 6);
    // a cast lands under it with it
    expect(long.cast).toBeGreaterThan(0);
    expect(long.factor / quick.factor).toBeCloseTo(1.1, 6);
  });
});

/**
 * The pieces of the engine a Black Mage brought, on a small job of its own: statuses that change
 * the damage, the cast and the cost of the actions of an aspect by their stacks (Astral Fire and
 * Umbral Ice), a gauge point spent in place of a doubled cost (an Umbral Heart), a cost that takes
 * all the gauge has and one that leaves a share of it (Despair, Flare), a gain by the stacks of a
 * status (the MP of an ice spell), a grant at a count of a status (the Paradox marker) and one that
 * comes as the cast ends (Enochian).
 */
describe("rotation simulation of a black mage's pieces", () => {
  const FIRE = 1, ICE = 2, HOT = 3, COLD = 4, ONE = 5, HEART = 6, ALL = 7, SHARE = 8, MARKED = 9, QUICK = 10, NOW = 11, CHECK = 12, FREEBIE = 13, GAIN = 14;
  const raw = (id: number, kind: string, group: number, recast: number, cast = 0): RawAction => ({
    id, name: { en: `A${id}`, de: `A${id}`, fr: `A${id}`, ja: `A${id}`, cn: `A${id}` }, level: 1, kind, recast, cast, comboFrom: 0,
    group, group2: 0, charges: 0, player: true, preservesCombo: true, role: false, description: "",
  });
  const data: RawJob = {
    job: "B",
    version: "",
    actions: [
      raw(FIRE, "Spell", 58, 2.5, 2), raw(ICE, "Spell", 58, 2.5, 3), raw(HOT, "Ability", 10, 1), raw(COLD, "Ability", 11, 1), raw(ONE, "Ability", 12, 1),
      raw(HEART, "Ability", 13, 1), raw(ALL, "Spell", 58, 2.5), raw(SHARE, "Spell", 58, 2.5), raw(MARKED, "Spell", 58, 2.5, 2), raw(QUICK, "Spell", 58, 2.5),
      raw(NOW, "Spell", 58, 2.5), raw(CHECK, "Ability", 14, 1), raw(FREEBIE, "Ability", 15, 1), raw(GAIN, "Ability", 16, 1),
    ],
    statuses: [970, 971, 972, 973, 974].map((id) => ({ id, name: { en: `S${id}`, de: "s", fr: "s", ja: "s", cn: "s" }, maxStacks: 0 })),
  };
  const name = (en: string) => ({ en, de: en, fr: en, ja: en, cn: en });
  const def: JobDef = {
    job: "B", mainStat: "Intelligence", role: "other", melee: false, jobMod: 115, trait: 1.3, autoAttack: { potency: 0, delay: 3 }, speed: "sps",
    defaultStats: { weaponDamage: 150, mainStat: 5000, determination: 2000, criticalHit: 2000, directHit: 1000, speed: 420, tenacity: 420 },
    icons: "B", roleIcons: "B",
    resources: [
      { id: "mp", name: name("mp"), max: 1000, start: 1000 },
      { id: "spare", name: name("spare"), max: 3, start: 0 },
    ],
    statuses: [
      {
        id: "hot", raw: 970, duration: 0, stacks: 3, strength: true, group: "element",
        aspects: {
          fire: { damage: [1.1, 1.2, 1.5], cost: { resource: "mp", factor: [2, 2, 2], spare: "spare" } },
          ice: { damage: [0.9, 0.8, 0.5], cast: [1, 1, 0.5], cost: { resource: "mp", factor: [0, 0, 0] } },
        },
      },
      { id: "cold", raw: 971, duration: 0, stacks: 3, strength: true, group: "element", aspects: { ice: { cost: { resource: "mp", factor: [0, 0, 0] } } } },
      { id: "mark", raw: 972, duration: 0, damage: 1.2 },
      { id: "check", raw: 973, duration: 0 },
      { id: "freebie", raw: 974, duration: 30 },
    ],
    actions: [
      { id: FIRE, aspect: "fire", potency: 200, cost: [{ resource: "mp", amount: 100 }], when: [{ status: "freebie", free: true }] },
      {
        id: ICE, aspect: "ice", potency: 200, cost: [{ resource: "mp", amount: 100 }], grant: [{ status: "cold" }],
        gain: [{ resource: "mp", amount: 0, byStacks: { status: "cold", amount: [100, 200, 1000] } }],
      },
      { id: HOT, grant: [{ status: "hot" }] },
      { id: COLD, grant: [{ status: "cold" }] },
      { id: ONE, grant: [{ status: "hot", stacks: 1 }, { status: "cold", stacks: 1, whenStatus: "check" }] },
      { id: HEART, gain: [{ resource: "spare", amount: 1 }] },
      { id: ALL, aspect: "fire", potency: 100, cost: [{ resource: "mp", amount: 100, takesAll: true }] },
      { id: SHARE, aspect: "fire", potency: 100, cost: [{ resource: "mp", amount: 100, takesAll: true, leaves: { with: "spare", share: 1 / 3 } }] },
      { id: MARKED, potency: 100, grant: [{ status: "mark", landed: true }] },
      { id: QUICK, potency: 100 },
      { id: NOW, potency: 100, grant: [{ status: "mark", landed: true }] },
      { id: CHECK, grant: [{ status: "check", whenStatus: "hot", whenStacks: 3 }] },
      { id: FREEBIE, grant: [{ status: "freebie" }] },
      { id: GAIN, gain: [{ resource: "mp", amount: 150 }] },
    ],
  };
  const job = compileJob(def, data, []);
  const index = (id: string) => job.statuses.findIndex((s) => s.id === id);
  const docOf = (steps: number[], prepull: RotationDoc["prepull"] = []): RotationDoc => ({ ...rotationOf(job, steps), prepull });
  const play = (steps: number[], prepull: RotationDoc["prepull"] = []): SimResult => simulate(job, docOf(steps, prepull));
  const after = (steps: number[], prepull: RotationDoc["prepull"] = []) => {
    const doc = docOf(steps, prepull);
    const sim = newSim(buildConfig(job, doc.settings));
    run(sim, doc);
    return sim.state;
  };
  const up = (state: ReturnType<typeof after>, id: string) => state.until[index(id)] > state.now;
  const cast = (seconds: number) => scaledTime(buildConfig(job, emptyRotation(job).settings), seconds);
  /** The last step played. (A rotation starts with a spell: an ability before the first one has no room.) */
  const last = (result: SimResult) => result.placed[result.placed.length - 1];
  const [MP, SPARE] = [0, 1];

  it("changes the damage, the cast and the cost of an action of an aspect by the stacks of the status up as it is used", () => {
    const plain = play([FIRE]);
    expect(plain.placed[0].cast).toBeCloseTo(cast(2), 6);
    expect(after([FIRE]).res[MP]).toBe(900);
    // three stacks: half as much again, at double the cost; one stack: a tenth more
    const hot = play([QUICK, HOT, FIRE]);
    expect(last(hot).factor / plain.placed[0].factor).toBeCloseTo(1.5, 6);
    expect(after([QUICK, HOT, FIRE]).res[MP]).toBe(800);
    expect(last(play([QUICK, ONE, FIRE])).factor / plain.placed[0].factor).toBeCloseTo(1.1, 6);
    // the other aspect under it: half the cast, half the damage, nothing to pay
    const ice = play([QUICK, HOT, ICE]);
    expect(last(ice).cast).toBeCloseTo(cast(1.5), 6);
    expect(last(ice).factor / plain.placed[0].factor).toBeCloseTo(0.5, 6);
    expect(after([QUICK, HOT, ICE]).res[MP]).toBe(1000);
    // an action of no aspect, or under none, is as it was
    expect(last(play([QUICK, HOT, QUICK])).factor).toBeCloseTo(play([QUICK]).placed[0].factor, 6);
    expect(job.byId.get(QUICK).aspect).toBeUndefined();
  });

  it("takes the factors before the action's own grants, and a cast's hit carries them", () => {
    // ICE ends the status that halves it: it is still halved, and its hit, which lands after, too
    const ice = play([QUICK, HOT, ICE]);
    expect(ice.events[1].at).toBeCloseTo(ice.placed[2].at + cast(1.5), 6);
    expect(up(after([QUICK, HOT, ICE]), "hot")).toBe(false);
    expect(ice.placed[2].factor).toBeCloseTo(play([ICE]).placed[0].factor * 0.5, 6);
  });

  it("spends a spare point in place of the doubling, and nothing when a variant makes the use free", () => {
    const spared = after([QUICK, HOT, HEART, FIRE]);
    expect([spared.res[MP], spared.res[SPARE]]).toEqual([900, 0]);
    const free = after([QUICK, HOT, HEART, QUICK, FREEBIE, FIRE]);
    expect([free.res[MP], free.res[SPARE]]).toEqual([1000, 1]);
    // without enough for the doubled cost the action cannot be used, with a spare point it can
    expect(play([ALL, GAIN, HOT, FIRE]).placed[3].error).toEqual({ code: "resource", resource: MP, amount: 200, has: 150 });
    expect(play([ALL, GAIN, HOT, QUICK, HEART, FIRE]).errors).toBe(0);
  });

  it("takes all the gauge has, at least its amount, and is neither doubled nor spared", () => {
    expect(after([ALL]).res[MP]).toBe(0);
    expect(play([ALL, ALL]).placed[1].error).toEqual({ code: "resource", resource: MP, amount: 100, has: 0 });
    // 150 under the doubling status: enough, all of it, and the spare point is left
    const doubled = after([ALL, GAIN, HOT, QUICK, HEART, ALL]);
    expect([doubled.res[MP], doubled.res[SPARE]]).toEqual([0, 1]);
  });

  it("leaves a share of the gauge when the other one holds something, and empties that one", () => {
    // 1000 - 2 * floor(1000 / 3)
    const shared = after([QUICK, HEART, HEART, SHARE]);
    expect([shared.res[MP], shared.res[SPARE]]).toEqual([334, 0]);
    expect(after([SHARE]).res[MP]).toBe(0);
    expect(() => compileJob({ ...def, actions: [...def.actions.filter((a) => a.id !== SHARE), { id: SHARE, cost: [{ resource: "mp", amount: 1, leaves: { with: "spare", share: 0.5 } }] }] }, data, [])).toThrow(
      "a cost that leaves a share takes all"
    );
  });

  it("gains by the stacks of a status before the action's own grants, and nothing without it", () => {
    expect(after([ALL, ICE]).res[MP]).toBe(0);
    // three stacks, then one (ONE grants one of it after CHECK), though ICE grants three itself
    expect(after([ALL, COLD, ICE]).res[MP]).toBe(1000);
    expect(after([ALL, HOT, CHECK, QUICK, ONE, ICE]).res[MP]).toBe(100);
    expect(after([ALL, HOT, CHECK, QUICK, ONE, ICE]).stacks[index("cold")]).toBe(3);
  });

  it("grants only at the count of the status it names", () => {
    expect(up(after([QUICK, HOT, CHECK]), "check")).toBe(true);
    expect(up(after([QUICK, ONE, CHECK]), "check")).toBe(false);
    expect(up(after([QUICK, CHECK]), "check")).toBe(false);
    expect(() => compileJob({ ...def, actions: [...def.actions, { id: 99, grant: [{ status: "check", whenStacks: 3 }] }] }, data, [])).toThrow(
      "a grant by the stacks of a status names the status"
    );
  });

  it("grants as the cast ends, after its own hit, and at once without a cast", () => {
    const marked = play([MARKED, QUICK]);
    const plain = play([QUICK]).placed[0].factor;
    expect(marked.placed[0].factor).toBeCloseTo(plain, 6);
    expect(marked.placed[1].factor).toBeCloseTo(plain * 1.2, 6);
    expect(marked.spans.find((s) => s.status === index("mark")).from).toBeCloseTo(cast(2), 6);
    expect(play([NOW]).spans.find((s) => s.status === index("mark")).from).toBe(0);
    // before the pull: the cast's own hit is not raised, the first action at the pull is
    const before = play([QUICK], [{ a: MARKED, at: -2.1 }]);
    expect(before.placed[0].factor).toBeCloseTo(plain, 6);
    expect(before.placed[1].factor).toBeCloseTo(plain * 1.2, 6);
  });
});

/**
 * The pieces an Astrologian brought, on its own model: a status that is up when the fight starts
 * (`StatusDef.start`), one that takes seconds off a spell's cast (`StatusDef.castLess`), the hit of an
 * action that is no pet cut short (`DelayedHit.cut`, `ActionSpec.cutsPet`), and a delay that counts from
 * the use before the pull (`DelayedHit.fromUse`).
 */
describe("rotation simulation of an astrologian's pieces", () => {
  const FALL_MALEFIC = 25871, COMBUST_III = 16554, LIGHTSPEED = 3606, SWIFTCAST = 7561, ASCEND = 3603, BALANCE = 37023;
  const EARTHLY_STAR = 7439, DETONATION = 8324;
  let job: RotationJob;
  const index = (id: string) => job.statuses.findIndex((s) => s.id === id);
  const play = (steps: number[], prepull: RotationDoc["prepull"] = []): SimResult => simulate(job, { ...rotationOf(job, steps), prepull });
  const placed = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action?.id === id)[n];
  /** The state a rotation leaves. */
  const after = (steps: number[]) => {
    const doc = rotationOf(job, steps);
    const sim = newSim(buildConfig(job, doc.settings));
    run(sim, doc);
    return sim.state;
  };
  /** The hits of the step that used `id`. */
  const hitsOf = (result: SimResult, id: number) => {
    const src = result.placed.findIndex((p) => p.action?.id === id);
    return result.events.filter((e) => e.src === src).map((e) => [+e.at.toFixed(6), e.potency]);
  };

  beforeAll(async () => {
    job = await loadRotationJob("AST");
  });

  it("has a status with `start` up before anything is used, before the pull too, for good with no duration", () => {
    const sim = newSim(buildConfig(job, emptyRotation(job).settings));
    expect(sim.state.until[index("balanceDrawn")]).toBe(Infinity);
    expect(sim.state.until[index("spearDrawn")]).toBe(-Infinity);
    // the card it holds plays before the pull, and spends it
    const before = play([FALL_MALEFIC], [{ a: BALANCE, at: -1 }]);
    expect(before.errors).toBe(0);
    expect(placed(before, BALANCE).at).toBe(-1);
    // (with it spent the step names the Balance's own error)
    expect(play([COMBUST_III, BALANCE, FALL_MALEFIC, BALANCE]).placed[3].error).toEqual({ code: "status", status: index("balanceDrawn"), stacks: 0 });
  });

  it("makes a 1.5 s spell instant with `castLess`, with no 0.1 s after it, and leaves Swiftcast unspent", () => {
    const result = play([COMBUST_III, LIGHTSPEED, SWIFTCAST, FALL_MALEFIC]);
    expect(result.errors).toBe(0);
    const fall = placed(result, FALL_MALEFIC);
    expect(fall.cast).toBe(0);
    expect(fall.end - fall.at).toBeCloseTo(result.cfg.lock, 6);
    expect(after([COMBUST_III, LIGHTSPEED, SWIFTCAST, FALL_MALEFIC]).until[index("swiftcast")]).toBeGreaterThan(fall.at);
    // without it Swiftcast makes it instant, and is spent
    const swift = play([COMBUST_III, SWIFTCAST, FALL_MALEFIC]);
    expect(placed(swift, FALL_MALEFIC).cast).toBe(0);
    const state = after([COMBUST_III, SWIFTCAST, FALL_MALEFIC]);
    expect(state.until[index("swiftcast")]).toBeLessThanOrEqual(state.now);
  });

  it("shortens a longer cast by its seconds: Ascend's 8 s to 5.5", () => {
    const plain = play([ASCEND]);
    expect(placed(plain, ASCEND).cast).toBeCloseTo(scaledTime(plain.cfg, 8), 6);
    const result = play([COMBUST_III, LIGHTSPEED, ASCEND]);
    expect(result.errors).toBe(0);
    expect(placed(result, ASCEND).cast).toBeCloseTo(scaledTime(result.cfg, 8) - 2.5, 6);
  });

  it("brings forward the hit with `cut` of an action that is no pet with `cutsPet`", () => {
    expect(job.byId.get(EARTHLY_STAR).pet).toBe(false);
    const set = play([COMBUST_III, EARTHLY_STAR, ...Array(5).fill(FALL_MALEFIC), DETONATION, FALL_MALEFIC, FALL_MALEFIC]);
    expect(set.errors).toBe(0);
    const at = placed(set, DETONATION).at;
    expect(at).toBeLessThan(placed(set, EARTHLY_STAR).at + 20);
    expect(hitsOf(set, EARTHLY_STAR)).toEqual([[+at.toFixed(6), 310]]);
    // a model that cuts short an action with neither a pet nor hits that can be cut is refused
    const def = { ...job.def, actions: job.def.actions.map((a) => (a.id === EARTHLY_STAR ? { ...a, hits: a.hits.map((hit) => ({ delay: hit.delay, potency: hit.potency, targets: hit.targets, fromUse: hit.fromUse })) } : a)) };
    expect(() => compileJob(def, astData as RawJob, [])).toThrow(`no pet of action ${EARTHLY_STAR} for ${DETONATION} to cut short`);
  });

  it("counts the delay of a hit with `fromUse` from its use before the pull: placed at -4 s it lands at 16 s", () => {
    const result = play([FALL_MALEFIC, ...Array(8).fill(FALL_MALEFIC)], [{ a: EARTHLY_STAR, at: -4 }]);
    expect(result.errors).toBe(0);
    expect(hitsOf(result, EARTHLY_STAR)).toEqual([[16, 310]]);
    // never before the pull: placed at -25 s it lands with the pull
    const early = play([FALL_MALEFIC], [{ a: EARTHLY_STAR, at: -25 }]);
    expect(placed(early, EARTHLY_STAR).at).toBe(-25);
    expect(hitsOf(early, EARTHLY_STAR)).toEqual([[0, 310]]);
  });
});

// The log always wins: a step of an FFLogs log (`RotationStep.log`) is used as the player used it,
// even where the model says it cannot be, and what the model said is kept on it.
describe("rotation simulation of steps from a log", () => {
  const STRIKE = 1, FINISH = 2, SPEND = 3, OPENING = 4, BIG = 5, TWO = 6, BURST = 7, GATE = 8, CAST = 9, UNDER = 10;
  const raw = (id: number, kind: string, group: number, recast: number, extra: Partial<RawAction> = {}): RawAction => ({
    id, name: { en: `A${id}`, de: `A${id}`, fr: `A${id}`, ja: `A${id}`, cn: `A${id}` }, level: 1, kind, recast, cast: 0, comboFrom: 0,
    group, group2: 0, charges: 0, player: true, preservesCombo: true, role: false, description: "", ...extra,
  });
  const name = (en: string) => ({ en, de: en, fr: en, ja: en, cn: en });
  const data: RawJob = {
    job: "L",
    version: "",
    actions: [
      raw(STRIKE, "Weaponskill", 58, 2.5), raw(FINISH, "Weaponskill", 58, 2.5, { comboFrom: STRIKE }), raw(SPEND, "Weaponskill", 58, 2.5),
      raw(OPENING, "Ability", 10, 60), raw(BIG, "Ability", 11, 60), raw(TWO, "Ability", 12, 30, { charges: 2 }), raw(BURST, "Weaponskill", 58, 2.5),
      raw(GATE, "Ability", 13, 1), raw(CAST, "Spell", 58, 2.5, { cast: 2 }), raw(UNDER, "Weaponskill", 58, 2.5),
    ],
    statuses: [940, 941].map((id) => ({ id, name: { en: `S${id}`, de: "s", fr: "s", ja: "s", cn: "s" }, maxStacks: 0 })),
  };
  const def: JobDef = {
    job: "L", mainStat: "Strength", role: "other", melee: true, jobMod: 100, trait: 1, autoAttack: { potency: 0, delay: 3 }, speed: "sks",
    defaultStats: { weaponDamage: 150, mainStat: 5000, determination: 2000, criticalHit: 2000, directHit: 1000, speed: 420, tenacity: 420 },
    icons: "L", roleIcons: "L",
    resources: [{ id: "gauge", name: name("gauge"), max: 100, start: 0 }, { id: "mp", name: name("mp"), max: 10000, start: 10000 }],
    statuses: [
      { id: "lucky", raw: 940, duration: 30 },
      { id: "buff", raw: 941, duration: 30, damage: 1.5 },
    ],
    actions: [
      { id: STRIKE, potency: 200, grant: [{ status: "lucky", chance: 0.5 }] },
      { id: FINISH, potency: 100, mustCombo: true, combo: { potency: 400, gain: [{ resource: "gauge", amount: 20 }] } },
      { id: SPEND, potency: 300, requires: [{ status: "lucky" }], consume: ["lucky"] },
      { id: OPENING, potency: 100, inCombat: true },
      { id: BIG, potency: 150 },
      { id: TWO, potency: 50 },
      { id: BURST, potency: 500, cost: [{ resource: "gauge", amount: 50 }] },
      { id: GATE, gauges: { empty: ["gauge"] }, grant: [{ status: "buff" }] },
      { id: CAST, potency: 250, cost: [{ resource: "mp", amount: 4000 }] },
      { id: UNDER, potency: 300, requires: [{ status: "buff" }], consume: ["buff"] },
    ],
  };
  const job = compileJob(def, data, []);
  const index = (id: string) => job.statuses.findIndex((s) => s.id === id);
  type Step = number | [number, number?];
  /** The steps: an id is the planner's step, [id, hold] one of the log (a hold of undefined: none). */
  const docOf = (steps: Step[], prepull: RotationDoc["prepull"] = []): RotationDoc => ({
    ...rotationOf(job, steps.map((s) => (Array.isArray(s) ? s[0] : s))),
    steps: steps.map((s) => (Array.isArray(s) ? { a: s[0], ...(s[1] !== undefined ? { t: s[1] } : {}), log: true as const } : { a: s })),
    prepull,
  });
  const play = (steps: Step[], prepull: RotationDoc["prepull"] = []): SimResult => simulate(job, docOf(steps, prepull));
  /** The same steps, none of them the log's: holds kept. */
  const plain = (steps: Step[]): SimResult =>
    simulate(job, { ...docOf(steps), steps: docOf(steps).steps.map(({ log, ...s }) => s) });
  const gauge = (result: SimResult, id: string, time: number) =>
    result.series[job.resources.findIndex((r) => r.id === id)].filter(([t]) => t <= time + 1e-6).pop()[1];
  const lowest = (result: SimResult, id: string) => Math.min(...result.series[job.resources.findIndex((r) => r.id === id)].map(([, v]) => v));

  it("uses a step whose recast is not over, and starts its recast over from that use", () => {
    const steps: Step[] = [[STRIKE], [BIG, 0.6], [STRIKE, 2.5], [BIG, 3.1], [STRIKE, 5], [BIG, 62], [STRIKE, 62.5], [BIG, 122.5]];
    const result = play(steps);
    expect(result.errors).toBe(0);
    const bigs = result.placed.filter((p) => p.action.id === BIG);
    expect(bigs.map((p) => p.ok)).toEqual([true, true, true, true]);
    expect(bigs[1].at).toBeCloseTo(3.1, 6);
    expect(bigs[1].overruled.code).toBe("notReady");
    expect((bigs[1].overruled as { wait: number }).wait).toBeCloseTo(57.5, 6);
    expect(bigs[1].potency).toBe(150);
    expect(bigs[1].error).toBeUndefined();
    // its recast counts from 3.1 now: not over at 62; from that use on, over at 122
    expect((bigs[2].overruled as { wait: number }).wait).toBeCloseTo(1.1, 6);
    expect(bigs[3].overruled).toBeUndefined();
    const without = plain(steps);
    expect(without.placed.filter((p) => p.action.id === BIG)[1].error.code).toBe("notReady");
    expect(without.errors).toBeGreaterThan(0);
  });

  it("takes a step of the log a hair before its recast is over as ready, and starts its recast from that use", () => {
    // Big's recast is 60 s: from 0.6, over at 60.6; the log has it 0.03 s sooner, within LOG_PRECISION
    const steps: Step[] = [[STRIKE], [BIG, 0.6], [STRIKE, 2.5], [STRIKE, 60], [BIG, 60.57], [STRIKE, 62.5], [BIG, 120.53], [STRIKE, 122.5]];
    const result = play(steps);
    expect(LOG_PRECISION).toBe(0.05);
    expect(result.errors).toBe(0);
    const bigs = result.placed.filter((p) => p.action.id === BIG);
    expect(bigs.map((p) => [p.at, p.ok, p.overruled])).toEqual([[0.6, true, undefined], [60.57, true, undefined], [120.53, true, undefined]]);
    // (the third is 0.04 s before the recast of the second, counted from 60.57; from 60.6 it would be 0.07 s)
    // 0.2 s before it is more than the log's precision: the model is overruled
    const early = play([[STRIKE], [BIG, 0.6], [STRIKE, 2.5], [STRIKE, 60], [BIG, 60.4], [STRIKE, 62.5]]);
    const second = early.placed.filter((p) => p.action.id === BIG)[1];
    expect(second.overruled.code).toBe("notReady");
    expect((second.overruled as { wait: number }).wait).toBeCloseTo(0.2, 6);
    // a step of the planner 0.03 s early waits for its recast, as before
    const planned = plain(steps).placed.filter((p) => p.action.id === BIG)[1];
    expect(planned.ok).toBe(true);
    expect(planned.overruled).toBeUndefined();
    expect(planned.at).toBeCloseTo(60.6, 6);
    expect(planned.wait).toBeCloseTo(0.03, 6);
  });

  it("finds a status it needs that ended a hair before it, within LOG_STATUS_SLACK, and spends it", () => {
    // Gate's buff lasts 30 s: from 0.6, over at 30.6; the log has Under 0.1 s after that
    expect(LOG_STATUS_SLACK).toBe(0.15);
    const steps: Step[] = [[STRIKE], [GATE, 0.6], [STRIKE, 2.5], [STRIKE, 28], [UNDER, 30.7], [UNDER, 33.2]];
    const result = play(steps);
    expect(result.errors).toBe(0);
    const unders = result.placed.filter((p) => p.action.id === UNDER);
    expect(unders[0].at).toBeCloseTo(30.7, 6);
    expect(unders[0].overruled).toBeUndefined();
    expect(unders[0].potency).toBe(300);
    // spent with that use, as usual: the next one finds it gone
    expect(unders[1].overruled).toEqual({ code: "status", status: index("buff"), stacks: 0 });
    // 0.2 s after it ended is more than the slack: the model is overruled
    const late = play([[STRIKE], [GATE, 0.6], [STRIKE, 2.5], [STRIKE, 28], [UNDER, 30.8]]);
    expect(late.placed.find((p) => p.action.id === UNDER).overruled).toEqual({ code: "status", status: index("buff"), stacks: 0 });
    // a step of the planner has no slack: the same step is refused
    const planned = plain(steps).placed.filter((p) => p.action.id === UNDER)[0];
    expect(planned.ok).toBe(false);
    expect(planned.error).toEqual({ code: "status", status: index("buff"), stacks: 0 });
  });

  it("spends no charge it does not have: the next one comes a recast after a use with none", () => {
    const steps: Step[] = [[STRIKE], [TWO, 0.6], [TWO, 1.2], [TWO, 1.8], [STRIKE, 2.5], [STRIKE, 30], [TWO, 32]];
    const result = play(steps);
    expect(result.errors).toBe(0);
    const twos = result.placed.filter((p) => p.action.id === TWO);
    expect(twos[2].overruled.code).toBe("notReady");
    // used at 1.8 with no charge left: a charge is back at 31.8
    expect(twos[3].overruled).toBeUndefined();
    expect(twos[3].at).toBeCloseTo(32, 6);
  });

  it("uses an ability with no room, and the log's abilities take no room from the planner's", () => {
    const third: Step[] = [STRIKE, BIG, TWO, [TWO], STRIKE];
    const result = play(third);
    expect(result.errors).toBe(0);
    expect(result.placed[3].ok).toBe(true);
    expect(result.placed[3].overruled).toEqual({ code: "noRoom" });
    expect(plain(third).placed[3].error).toEqual({ code: "noRoom" });
    // two abilities of the log, then one of the planner's: it still has room
    const after: Step[] = [[STRIKE], [BIG, 0.6], [TWO, 1.1], TWO, [STRIKE, 2.5]];
    expect(play(after).placed[3].ok).toBe(true);
    expect(play(after).placed[3].overruled).toBeUndefined();
    expect(plain(after).placed[3].error).toEqual({ code: "noRoom" });
  });

  it("uses a step without the status it needs, consumes nothing that is not there and leaves the chances alone", () => {
    const steps: Step[] = [[STRIKE], [SPEND, 2.5], [STRIKE, 5], [SPEND, 7.5]];
    const result = play(steps);
    expect(result.errors).toBe(0);
    expect(result.placed[1].overruled).toMatchObject({ code: "status", status: index("lucky") });
    expect(result.placed[1].potency).toBe(300);
    // Strike's chance came to 0.5 and stays there: the next Strike brings Lucky, the next Spend spends it
    expect(result.spans.filter((s) => s.status === index("lucky")).map((s) => [s.from, s.to])).toEqual([[5, 7.5]]);
    expect(result.placed[3].overruled).toBeUndefined();
    expect(plain(steps).placed[1].error.code).toBe("status");
  });

  it("uses a step a gauge shuts out, and grants what it grants", () => {
    const steps: Step[] = [[STRIKE], [FINISH, 2.5], [GATE, 3.1]];
    const result = play(steps);
    expect(result.errors).toBe(0);
    expect(result.placed[2].overruled).toEqual({ code: "gauge", resource: 0 });
    expect(result.spans.some((s) => s.status === index("buff") && s.from === 3.1)).toBe(true);
    expect(plain(steps).placed[2].error.code).toBe("gauge");
  });

  it("uses a step without what it costs, which then holds nothing, never less", () => {
    const steps: Step[] = [[STRIKE], [BURST, 2.5], [CAST, 5], [CAST, 7.5], [CAST, 10]];
    const result = play(steps);
    expect(result.errors).toBe(0);
    expect(result.placed[1].overruled).toEqual({ code: "resource", resource: 0, amount: 50, has: 0 });
    expect(result.placed[1].potency).toBe(500);
    expect(lowest(result, "gauge")).toBe(0);
    // 10,000 MP pays for two casts: the third takes the 2,000 left
    expect(result.placed[4].overruled).toEqual({ code: "resource", resource: 1, amount: 4000, has: 2000 });
    expect(gauge(result, "mp", 11)).toBe(0);
    expect(lowest(result, "mp")).toBe(0);
    expect(plain(steps).errors).toBe(2);
  });

  it("uses an action that only exists in its combo as if in it, and keeps an action before the pull that needs the fight", () => {
    const combo: Step[] = [[FINISH, 1]];
    const result = play(combo);
    expect(result.errors).toBe(0);
    expect(result.placed[0].overruled).toEqual({ code: "combo", from: STRIKE });
    expect(result.placed[0].comboed).toBe(true);
    expect(result.placed[0].potency).toBe(400);
    expect(gauge(result, "gauge", 2)).toBe(20);
    expect(plain(combo).placed[0].error.code).toBe("combo");

    const before = play([[STRIKE]], [{ a: OPENING, at: -1, log: true }]);
    expect(before.errors).toBe(0);
    expect(before.placed[0].overruled).toEqual({ code: "combat" });
    expect(before.placed[0].potency).toBe(100);
    expect(simulate(job, { ...docOf([STRIKE]), prepull: [{ a: OPENING, at: -1 }] }).placed[0].error).toEqual({ code: "combat" });
  });

  it("presses a step of the log at its hold whatever the cast before it left, never before the step before it", () => {
    // the log's cast ended sooner than the model's: the next spell is where the log has it, with no clip and no idle
    const casts: Step[] = [[CAST], [CAST, 1.5], [STRIKE, 3]];
    const result = play(casts);
    expect(result.placed.map((p) => p.at)).toEqual([0, 1.5, 3]);
    expect(result.placed.every((p) => p.ok && !p.overruled && p.clip === 0)).toBe(true);
    // (from 1.5 the model's global cooldown ends at 4: the next one at 3 is not late)
    expect(result.idle).toBe(0);
    // held only, the second waits for the cast and the global cooldown
    expect(plain(casts).placed[1].at).toBeCloseTo(2.5, 6);
    // a hold before the step before it is pressed with that step
    expect(play([[STRIKE, 3], [BIG, 2]]).placed[1].at).toBe(3);
  });

  it("plays an opener the model allows, marked as the log's at the times it plays, as it plays unmarked", async () => {
    for (const code of ["DRK", "BRD", "BLM", "NIN"]) {
      const own = await loadRotationJob(code);
      const opener = exampleOf(own);
      const before = simulate(own, opener);
      const at = (i: number) => before.placed.find((p) => p.part === "opener" && p.index === i && p.pass === 0)?.at ?? 0;
      const marked: RotationDoc = {
        ...opener,
        prepull: opener.prepull.map((s) => ({ ...s, log: true as const })),
        steps: opener.steps.map((s, i) => ({ ...s, ...(at(i) > 0 ? { t: at(i) } : {}), log: true as const })),
      };
      const after = simulate(own, marked);
      expect(after.placed.map((p) => [p.at, p.ok])).toEqual(before.placed.map((p) => [p.at, p.ok]));
      expect(after.total.damage).toBeCloseTo(before.total.damage, 6);
      expect(after.placed.filter((p) => p.overruled).map((p) => p.action.name.en)).toEqual(
        before.placed.filter((p) => !p.ok && !p.skipped).map((p) => p.action.name.en)
      );
    }
  });
});

/** What the log tells of statuses for the track, on a small job of their own: their counts, and the damage over time that is only drawn. */
describe("rotation simulation of what is drawn of statuses", () => {
  const STRIKE = 1, THREE = 2, SPEND = 3, BUILD = 4, MARK = 5, BURN = 6, PATCH = 7, STEP = 8, WOUND = 9, RENEW = 10, PLAIN = 11;
  const raw = (id: number, kind: string, group: number, recast: number, comboFrom = 0): RawAction => ({
    id, name: { en: `A${id}`, de: `A${id}`, fr: `A${id}`, ja: `A${id}`, cn: `A${id}` }, level: 1, kind, recast, cast: 0, comboFrom,
    group, group2: 0, charges: 0, player: true, preservesCombo: false, role: false, description: "",
  });
  const data: RawJob = {
    job: "V",
    version: "",
    actions: [
      raw(STRIKE, "Weaponskill", 58, 2.5), raw(THREE, "Ability", 10, 5), raw(SPEND, "Weaponskill", 58, 2.5), raw(BUILD, "Ability", 11, 1),
      raw(MARK, "Ability", 12, 60), raw(BURN, "Weaponskill", 58, 2.5), raw(PATCH, "Ability", 13, 5), raw(STEP, "Weaponskill", 58, 2.5),
      raw(WOUND, "Weaponskill", 58, 2.5, STEP), raw(RENEW, "Weaponskill", 58, 2.5), raw(PLAIN, "Ability", 14, 1),
    ],
    statuses: [930, 931, 932, 933, 934, 935, 936, 937].map((id) => ({ id, name: { en: `S${id}`, de: "s", fr: "s", ja: "s", cn: "s" }, maxStacks: 0 })),
  };
  const def: JobDef = {
    job: "V", mainStat: "Dexterity", role: "other", melee: false, jobMod: 100, trait: 1, autoAttack: { potency: 0, delay: 3 }, speed: "sks",
    defaultStats: { weaponDamage: 150, mainStat: 5000, determination: 2000, criticalHit: 2000, directHit: 1000, speed: 420, tenacity: 420 },
    icons: "V", roleIcons: "V", resources: [],
    statuses: [
      { id: "three", raw: 930, duration: 20, stacks: 3 },
      { id: "built", raw: 931, duration: 20, stacks: 3 },
      { id: "mark", raw: 932, duration: 10, detonate: { potency: 100, max: 3 } },
      { id: "burn", raw: 933, duration: 6 },
      { id: "patch", raw: 934, duration: 6 },
      { id: "wound", raw: 935, duration: 6 },
      { id: "plain", raw: 936, duration: 10 },
      { id: "ready", raw: 937, duration: 0, stacks: 2, start: true },
    ],
    actions: [
      { id: STRIKE, potency: 200 },
      { id: THREE, grant: [{ status: "three" }] },
      { id: SPEND, potency: 200, consume: ["three"] },
      { id: BUILD, grant: [{ status: "built", addStack: true }] },
      { id: MARK, grant: [{ status: "mark" }] },
      { id: BURN, potency: 100, dot: { potency: 10, duration: 6, shows: "burn" } },
      { id: PATCH, dot: { potency: 10, duration: 6, ground: true, delay: 0.75, shows: "patch" } },
      { id: STEP, potency: 100 },
      { id: WOUND, potency: 100, combo: { potency: 200 }, dot: { potency: 10, duration: 6, combo: true, shows: "wound" } },
      // it spends a stack and grants them all again at the same moment
      { id: RENEW, potency: 100, consume: ["three"], grant: [{ status: "three" }] },
      { id: PLAIN, grant: [{ status: "plain" }] },
    ],
  };
  const job = compileJob(def, data, []);
  const index = (id: string) => job.statuses.findIndex((s) => s.id === id);
  const play = (steps: number[], prepull: RotationDoc["prepull"] = []): SimResult => simulate(job, { ...rotationOf(job, steps), prepull });
  const at = (result: SimResult, id: number, n = 0) => result.placed.filter((p) => p.action.id === id)[n].at;
  const spans = (result: SimResult, id: string) => result.spans.filter((s) => s.status === index(id));

  describe("the count of a status", () => {
    it("is told from when it is granted, each time it is spent", () => {
      const result = play([STRIKE, THREE, SPEND, SPEND, STRIKE, SPEND, STRIKE]);
      const [span] = spans(result, "three");
      expect(span.stacks).toEqual([[at(result, THREE), 3], [at(result, SPEND, 0), 2], [at(result, SPEND, 1), 1]]);
      // its last stack spent ends it
      expect(span.to).toBe(at(result, SPEND, 2));
    });

    it("starts over in the same span when the status is granted again", () => {
      const result = play([STRIKE, THREE, SPEND, SPEND, THREE, SPEND, STRIKE]);
      expect(spans(result, "three").length).toBe(1);
      expect(spans(result, "three")[0].stacks).toEqual([
        [at(result, THREE), 3], [at(result, SPEND, 0), 2], [at(result, SPEND, 1), 1], [at(result, THREE, 1), 3], [at(result, SPEND, 2), 2],
      ]);
      // granted again with the count it has, nothing changes; nor when it is spent and granted at once
      const same = play([STRIKE, THREE, RENEW, STRIKE, THREE, STRIKE]);
      expect(spans(same, "three")[0].stacks).toEqual([[at(same, THREE), 3]]);
    });

    it("goes up a stack at a time", () => {
      const result = play([STRIKE, BUILD, STRIKE, BUILD, STRIKE]);
      expect(spans(result, "built")[0].stacks).toEqual([[at(result, BUILD, 0), 1], [at(result, BUILD, 1), 2]]);
    });

    it("of one that counts weaponskills goes up from none, to its most", () => {
      const result = play([STRIKE, MARK, STRIKE, STRIKE, STRIKE, STRIKE, STRIKE]);
      expect(spans(result, "mark")[0].stacks).toEqual([
        [at(result, MARK), 0], [at(result, STRIKE, 1), 1], [at(result, STRIKE, 2), 2], [at(result, STRIKE, 3), 3],
      ]);
    });

    it("is there for a status up at the start, not for one without a count, and ends with the span", () => {
      const result = play([STRIKE, PLAIN, THREE, SPEND]);
      expect(spans(result, "ready")[0].stacks).toEqual([[0, 2]]);
      expect("stacks" in spans(result, "plain")[0]).toBe(false);
      for (const span of result.spans) {
        expect((span.stacks || []).every(([time]) => time >= span.from && time < span.to)).toBe(true);
      }
    });
  });

  describe("damage over time that is only drawn", () => {
    it("has a span for as long as it lasts, longer when it is used again", () => {
      const once = play([BURN, STRIKE, STRIKE, STRIKE, STRIKE]);
      expect(spans(once, "burn").map((s) => [s.from, s.to])).toEqual([[0, 6]]);
      const again = play([BURN, STRIKE, BURN, STRIKE, STRIKE, STRIKE, STRIKE]);
      expect(spans(again, "burn").map((s) => [s.from, s.to])).toEqual([[0, 11]]);
      // once it is over, a new one
      const late = play([BURN, STRIKE, STRIKE, STRIKE, BURN, STRIKE, STRIKE, STRIKE]);
      expect(spans(late, "burn").map((s) => [s.from, s.to])).toEqual([[0, 6], [10, 16]]);
      expect("stacks" in spans(once, "burn")[0]).toBe(false);
    });

    it("starts when it is there, and at the pull when it was used before it", () => {
      const result = play([STRIKE, PATCH, STRIKE, STRIKE, STRIKE, STRIKE]);
      const from = at(result, PATCH) + 0.75;
      expect(spans(result, "patch").map((s) => [s.from, s.to])).toEqual([[from, from + 6]]);
      const before = play([STRIKE, STRIKE, STRIKE, STRIKE], [{ a: PATCH, at: -2 }]);
      expect(spans(before, "patch").map((s) => [s.from, s.to])).toEqual([[0.75, 6.75]]);
    });

    it("of a combo is there only when the combo is continued", () => {
      const comboed = play([STEP, WOUND, STRIKE, STRIKE, STRIKE]);
      expect(spans(comboed, "wound").map((s) => [s.from, s.to])).toEqual([[2.5, 8.5]]);
      expect(spans(play([WOUND, STRIKE, STRIKE, STRIKE]), "wound")).toEqual([]);
    });

    it("is in the log only: the state never has it, with a log or without", () => {
      const doc = rotationOf(job, [BURN, PATCH, STEP, WOUND, BURN]);
      const drawn = ["burn", "patch", "wound"].map(index);
      for (const log of [true, false]) {
        const sim = newSim(buildConfig(job, doc.settings), log);
        run(sim, doc);
        expect(drawn.map((i) => sim.state.until[i])).toEqual([-Infinity, -Infinity, -Infinity]);
        expect(drawn.map((i) => sim.state.stacks[i])).toEqual([0, 0, 0]);
      }
      expect(evaluate(doc, buildConfig(job, doc.settings)).damage).toBeCloseTo(simulate(job, doc).total.damage, 6);
    });

    it("is refused beside a status of the dot's own", () => {
      const both = { ...def, actions: def.actions.map((a) => (a.id === BURN ? { ...a, dot: { ...a.dot, status: "plain" } } : a)) };
      expect(() => compileJob(both, data, [])).toThrow("not both");
    });
  });
});
