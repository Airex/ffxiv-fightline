import { loadRotationJob, ROTATION_JOBS } from "./jobs";
import { emptyRotation, POTION, RotationDoc, RotationJob } from "./model";
import { fill, improve, improveNow } from "./optimize";
import { simulate } from "./simulate";
import { DRK as A, exampleOf, rotationOf } from "./testing";

describe("rotation optimizer", () => {
  let job: RotationJob;
  const damage = (doc: RotationDoc) => simulate(job, doc).total.damage;
  const ids = (doc: RotationDoc) => doc.steps.map((s) => s.a);

  beforeAll(async () => {
    job = await loadRotationJob("DRK");
  });

  describe("Fill", () => {
    it("builds an opener as good as the usual one", () => {
      // Judged a minute in, both carried on by Fill: cut off at the opener's last weaponskill, a
      // line that has just spent its gauge looks better than one that is about to.
      const usual = exampleOf(job);
      const result = fill(job, { ...usual, steps: [], loopStart: 0 }, { part: "opener", length: 60 });
      const played = simulate(job, result.doc);
      expect(result.added).toBe(result.doc.steps.length);
      expect(played.errors).toBe(0);
      expect(played.idle).toBeCloseTo(0, 6);
      expect(played.end).toBeCloseTo(61.5, 6);
      expect(played.total.damage / damage(fill(job, usual, { part: "opener", length: 60 }).doc)).toBeGreaterThan(0.995);
      // it keeps what is before the pull (the potion is drunk there already) and adds no defensive
      expect(result.doc.prepull).toEqual(usual.prepull);
      expect(ids(result.doc).some((a) => a === POTION || job.byId.get(a).utility)).toBe(false);
      expect(result.doc.loopStart).toBe(result.doc.steps.length);
    });

    it("goes on from the steps that are there", () => {
      const usual = exampleOf(job);
      const result = fill(job, usual, { part: "opener", length: 40 });
      expect(ids(result.doc).slice(0, usual.steps.length)).toEqual(ids(usual));
      expect(result.added).toBeGreaterThan(8);
      const played = simulate(job, result.doc);
      expect(played.errors).toBe(0);
      expect(played.end).toBeGreaterThanOrEqual(40);
      expect(played.end).toBeLessThan(43);
    });

    it("adds nothing to a part that is long enough", () => {
      const usual = exampleOf(job);
      const result = fill(job, usual, { part: "opener", length: 10 });
      expect(result.added).toBe(0);
      expect(result.doc).toBe(usual);
    });

    it("builds a loop that repeats without an error", () => {
      const usual = exampleOf(job);
      usual.settings.fight = 400;
      const result = fill(job, usual, { part: "loop", length: 120 });
      expect(result.doc.loopStart).toBe(usual.steps.length);
      expect(ids(result.doc).slice(0, usual.steps.length)).toEqual(ids(usual));
      const played = simulate(job, result.doc);
      expect(played.errors).toBe(0);
      expect(played.loop.period).toBeCloseTo(120, 6);
      expect(played.loop.passes).toBe(4);
      // a Dark Knight's two-minute loop is worth about 318 potency a second
      expect(played.looped.pps).toBeGreaterThan(305);
      expect(played.looped.pps).toBeLessThan(335);
      expect(played.down[0].seconds).toBe(0);
    });

    it("inserts opener steps before a loop that is there", () => {
      const doc = rotationOf(job, [A.hardSlash, A.syphon, A.souleater], 0);
      const result = fill(job, doc, { part: "opener", length: 10 });
      expect(result.doc.loopStart).toBe(result.added);
      expect(ids(result.doc).slice(result.doc.loopStart)).toEqual([A.hardSlash, A.syphon, A.souleater]);
    });

    it("uses the party's buffs when there are some", () => {
      const doc = { ...exampleOf(job), steps: [], loopStart: 0 };
      doc.settings = { ...doc.settings, party: [{ buff: "AST.divination", first: 7 }, { buff: "SCH.chain", first: 7 }] };
      const result = fill(job, doc, { part: "opener", length: 30 });
      expect(simulate(job, result.doc).errors).toBe(0);
    });
  });

  describe("Improve", () => {
    it("adds a damage ability that was left out", () => {
      const usual = exampleOf(job);
      // without Carve and Spit and the second Shadowbringer
      const worse = { ...usual, steps: usual.steps.filter((s, i) => s.a !== A.carve && i !== 16) };
      worse.loopStart = worse.steps.length;
      const result = improveNow(job, worse, { budget: 20000 });
      expect(result.finished).toBe(true);
      expect(result.after.damage).toBeGreaterThan(result.before.damage * 1.03);
      expect(ids(result.doc)).toContain(A.carve);
      expect(ids(result.doc).filter((a) => a === A.shadowbringer).length).toBe(2);
      expect(result.changes.some((c) => c.kind === "add")).toBe(true);
      expect(simulate(job, result.doc).errors).toBe(0);
    });

    it("takes out a step that cannot be used", () => {
      const doc = rotationOf(job, [A.hardSlash, A.bloodspiller, A.syphon, A.souleater]);
      const result = improveNow(job, doc, { budget: 20000 });
      expect(result.before.errors).toBe(1);
      expect(result.after.errors).toBe(0);
      expect(result.changes[0]).toEqual({ kind: "remove", action: A.bloodspiller, at: 1 });
    });

    it("leaves a defensive where it was put", () => {
      const doc = rotationOf(job, [A.hardSlash, A.rampart, A.syphon, A.reprisal, A.souleater]);
      const result = improveNow(job, doc, { budget: 20000 });
      const kept = ids(result.doc);
      expect(kept.indexOf(A.rampart)).toBeGreaterThan(kept.indexOf(A.hardSlash));
      expect(kept.indexOf(A.rampart)).toBeLessThan(kept.indexOf(A.syphon));
      expect(kept.indexOf(A.reprisal)).toBeLessThan(kept.indexOf(A.souleater));
      expect(result.changes.every((c) => c.action !== A.rampart && c.action !== A.reprisal)).toBe(true);
    });

    it("changes nothing in a rotation no small change makes better", () => {
      const usual = exampleOf(job);
      const result = improveNow(job, usual, { budget: 20000 });
      expect(result.after.damage).toBeGreaterThanOrEqual(result.before.damage);
      if (!result.changes.length) {
        expect(result.doc).toBe(usual);
      }
    });

    it("stops when its time is up and says so", () => {
      let clock = 0;
      const usual = exampleOf(job);
      const worse = { ...usual, steps: usual.steps.filter((s) => s.a !== A.edge) };
      worse.loopStart = worse.steps.length;
      // each look at the clock is a millisecond: the budget runs out during the first round
      const result = improveNow(job, worse, { budget: 5, now: () => clock++ });
      expect(result.finished).toBe(false);
    });

    it("hands back what it has so far while it works", () => {
      let clock = 0;
      const usual = exampleOf(job);
      const worse = { ...usual, steps: usual.steps.filter((s) => s.a !== A.carve) };
      worse.loopStart = worse.steps.length;
      const steps = improve(job, worse, { budget: 1e9, now: () => (clock += 20) });
      const first = steps.next();
      expect(first.done).toBe(false);
      expect(first.value.before.damage).toBeCloseTo(damage(worse), 3);
    });
  });
});

describe("rotation optimizer and the potion", () => {
  let job: RotationJob;
  beforeAll(async () => {
    job = await loadRotationJob("DRK");
  });
  const potions = (doc: RotationDoc) => simulate(job, doc).placed.filter((p) => p.action?.id === POTION);

  it("lets Fill drink the potion in an opener that has none", () => {
    const usual = exampleOf(job);
    const without = { ...usual, prepull: usual.prepull.filter((s) => s.a !== POTION), steps: [] as RotationDoc["steps"], loopStart: 0 };
    const result = fill(job, without, { part: "opener", length: 21.5 });
    const used = potions(result.doc);
    expect(used.length).toBe(1);
    expect(used[0].ok).toBe(true);
    // early: the whole burst is under it
    expect(used[0].at).toBeLessThan(5);
    expect(simulate(job, result.doc).errors).toBe(0);
    // and it is worth it: more than the same opener without one
    const dry = { ...result.doc, steps: result.doc.steps.filter((s) => s.a !== POTION) };
    dry.loopStart = dry.steps.length;
    expect(simulate(job, result.doc).total.damage).toBeGreaterThan(simulate(job, dry).total.damage * 1.03);
  });

  it("puts the potion in the loop, where it is drunk in the passes it is ready in", () => {
    const usual = exampleOf(job);
    usual.settings.fight = 600;
    const result = fill(job, usual, { part: "loop", length: 120 });
    expect(result.doc.steps.slice(result.doc.loopStart).filter((s) => s.a === POTION).length).toBe(1);
    const played = simulate(job, result.doc);
    expect(played.errors).toBe(0);
    const inLoop = played.placed.filter((p) => p.action?.id === POTION && p.part === "loop");
    // five passes in ten minutes: ready again once, about six minutes in
    expect(inLoop.map((p) => !!p.skipped)).toEqual([true, true, false, true, true]);
    const second = inLoop.find((p) => p.ok);
    expect(second.at).toBeGreaterThan(270);
    expect(second.at).toBeLessThan(400);
    expect(inLoop.every((p) => !p.error)).toBe(true);
  });

  it("lets Improve add the potion to a rotation without one", () => {
    const usual = exampleOf(job);
    const without = { ...usual, prepull: usual.prepull.filter((s) => s.a !== POTION) };
    const result = improveNow(job, without, { budget: 20000 });
    expect(result.doc.steps.some((s) => s.a === POTION)).toBe(true);
    expect(result.after.errors).toBe(0);
    expect(result.after.damage).toBeGreaterThan(result.before.damage * 1.02);
  });

  it("counts a second potion in the opener as an error, not as one to pass over", () => {
    const doc = exampleOf(job);
    doc.steps = [...doc.steps.slice(0, 2), { a: POTION }, ...doc.steps.slice(2)];
    doc.loopStart = doc.steps.length;
    const played = simulate(job, doc);
    const second = played.placed.find((p) => p.action?.id === POTION && p.part === "opener");
    expect(second.ok).toBe(false);
    expect(second.skipped).toBeUndefined();
    expect(second.error.code).toBe("notReady");
    expect(played.errors).toBe(1);
  });
});

describe("rotation optimizer and a Machinist's Queen and Wildfire", () => {
  it("spends every Overheated stack on Blazing Shot, puts Wildfire on the Hypercharge window and calls the Queen", async () => {
    const job = await loadRotationJob("MCH");
    const queen = 16501, wildfire = 2878, hypercharge = 17209, blazing = 36978;
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    const looped = fill(job, opener.doc, { part: "loop", length: 120 });
    const played = simulate(job, looped.doc);
    expect(played.errors).toBe(0);
    const used = (id: number) => played.placed.filter((p) => p.ok && p.action?.id === id);
    expect(used(queen).length).toBeGreaterThanOrEqual(12);
    // under Overheated only Blazing Shot: five of them in each window, nothing else between
    const gcds = played.placed.filter((p) => p.ok && p.action?.gcd);
    for (const h of used(hypercharge).filter((h) => h.at < played.end - 10)) {
      const inside = gcds.filter((p) => p.at > h.at && p.at < h.at + 10);
      expect(inside.slice(0, 5).map((p) => p.action.id)).toEqual([blazing, blazing, blazing, blazing, blazing]);
    }
    // each Wildfire, the opener's too, has a Hypercharge window in its ten seconds and counts six weaponskills
    const fires = used(wildfire);
    expect(fires.filter((p) => p.part === "loop").length).toBeGreaterThanOrEqual(3);
    for (const fire of fires) {
      expect(used(hypercharge).some((h) => Math.abs(h.at - fire.at) < 4)).toBe(true);
      expect(fire.potency).toBe(1440);
    }
  }, 60000);

  it("fills a loop of four minutes that gives back the Heat and Battery it takes", async () => {
    // A pass of two minutes makes about two and a half Hypercharges' worth of Heat: a loop of
    // four repeats without losing it, if each pass ends with the gauge it began with.
    const job = await loadRotationJob("MCH");
    const wildfire = 2878, hypercharge = 17209, blazing = 36978;
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    const looped = fill(job, opener.doc, { part: "loop", length: 240 });
    const played = simulate(job, looped.doc);
    expect(played.errors).toBe(0);
    expect(looped.doc.loopStart).toBe(opener.doc.steps.length);
    expect(Math.abs(played.loop.period - 240)).toBeLessThanOrEqual(7.5 + 1e-6);
    const heat = job.resources.find((r) => r.id === "heat").index;
    const battery = job.resources.find((r) => r.id === "battery").index;
    expect(played.wasted[heat]).toBe(0);
    expect(played.wasted[battery]).toBe(0);
    const used = (id: number) => played.placed.filter((p) => p.ok && p.action?.id === id);
    const gcds = played.placed.filter((p) => p.ok && p.action?.gcd);
    for (const h of used(hypercharge).filter((h) => h.at < played.end - 10)) {
      expect(gcds.filter((p) => p.at > h.at && p.at < h.at + 10).slice(0, 5).map((p) => p.action.id)).toEqual([blazing, blazing, blazing, blazing, blazing]);
    }
    expect(used(wildfire).length).toBe(5);
    used(wildfire).forEach((fire) => expect(fire.potency).toBe(1440));
    expect(played.looped.pps).toBeGreaterThan(285);
  }, 120000);
});

/**
 * What a filled loop of each job deals in potency a second, and whether it comes out at the
 * length asked for: a Dragoon's ten weaponskills do not go into two minutes, so its loop is a
 * few weaponskills off. For a Viper Fill finds no two minutes that repeat as they are: it puts
 * the passes that differ before the loop, and in a fight of seven minutes the loop is what is
 * left (`exact: null`: its length is not checked, and the rate is the whole fight's).
 */
const FILLED: Record<string, { pps: [number, number]; exact: boolean | null }> = {
  PLD: { pps: [300, 360], exact: true },
  WAR: { pps: [300, 360], exact: true },
  DRK: { pps: [300, 360], exact: true },
  GNB: { pps: [300, 360], exact: true },
  DRG: { pps: [340, 400], exact: false },
  SAM: { pps: [350, 430], exact: false },
  MNK: { pps: [340, 400], exact: false },
  NIN: { pps: [330, 400], exact: false },
  RPR: { pps: [330, 400], exact: false },
  VPR: { pps: [390, 460], exact: null },
  BRD: { pps: [210, 260], exact: false },
  MCH: { pps: [270, 330], exact: false },
  DNC: { pps: [210, 260], exact: false },
};

describe("rotation optimizer for every job", () => {
  it("knows what to expect of each job", () => {
    expect(Object.keys(FILLED).sort()).toEqual([...ROTATION_JOBS].sort());
  });

  for (const name of ROTATION_JOBS) {
    it(`fills an opener and a loop that repeats for ${name}`, async () => {
      const job = await loadRotationJob(name);
      const empty = emptyRotation(job);
      empty.settings.fight = 420;
      const opener = fill(job, empty, { part: "opener", length: 30 });
      const looped = fill(job, opener.doc, { part: "loop", length: 120 });
      const played = simulate(job, looped.doc);
      expect(played.errors).toBe(0);
      expect(played.idle).toBeCloseTo(0, 6);
      const expected = FILLED[name];
      // at the length asked for, or up to three weaponskills off it
      if (expected.exact !== null) {
        expect(Math.abs(played.loop.period - 120)).toBeLessThanOrEqual(expected.exact ? 1e-6 : 7.5 + 1e-6);
      }
      // the four tanks are within a few percent of each other
      const pps = expected.exact === null ? played.total.pps : played.looped.pps;
      expect(pps).toBeGreaterThan(expected.pps[0]);
      expect(pps).toBeLessThan(expected.pps[1]);
      // nothing the job keeps up is allowed to drop, and little gauge is lost
      played.down.forEach((d) => expect(d.seconds).toBeLessThan(1));
      played.wasted.forEach((w, i) => expect(w, job.resources[i].id).toBeLessThanOrEqual(job.resources[i].max * (job.resources[i].max <= 5 ? 8 : 1.5)));
      // one potion before the loop, one in it (two before it where the loop is only the end of the fight)
      expect(looped.doc.steps.filter((s) => s.a === POTION).length).toBe(2);
    }, 60000);
  }
});
