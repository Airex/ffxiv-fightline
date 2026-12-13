import { compileJob, loadRotationJob } from "./jobs";
import { emptyRotation, JobDef, POTION, RawAction, RawJob, RotationDoc, RotationJob } from "./model";
import { buildConfig, evaluate, PlacedStep, scaledTime, simulate, SimResult, targetFactor } from "./simulate";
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
  const STRIKE = 1, SWEEP = 2, OPENING = 3, SUMMON = 4, DISMISS = 5, MARK = 6, BURST = 7, HEAT = 8, CHARGE = 9;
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
      raw(CHARGE, "Ability", 16, 1),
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
