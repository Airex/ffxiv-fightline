import { compileJob, loadRotationJob, ROTATION_JOBS } from "./jobs";
import { emptyRotation, JobDef, POTION, RawAction, RawJob, RotationDoc, RotationJob } from "./model";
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

    it("keeps the holds of the steps it leaves in place, and adds or moves steps without one", () => {
      const usual = exampleOf(job);
      const played = simulate(job, usual);
      // every step held to the time it is played at, as an import from a log has it
      const held = { ...usual, steps: usual.steps.map((s, i) => ({ ...s, t: Math.max(0.01, played.placed.find((p) => p.part === "opener" && p.index === i).at) })) };
      const worse = { ...held, steps: held.steps.filter((s) => s.a !== A.carve) };
      worse.loopStart = worse.steps.length;
      const result = improveNow(job, worse, { budget: 20000 });
      expect(ids(result.doc)).toContain(A.carve);
      const kept = result.doc.steps.filter((s) => s.t !== undefined);
      // the steps that kept a hold are steps of the rotation it was given, in their order
      let from = 0;
      for (const step of kept) {
        const at = worse.steps.findIndex((s, i) => i >= from && s.a === step.a && s.t === step.t);
        expect(at).toBeGreaterThanOrEqual(from);
        from = at + 1;
      }
      // what it added has no hold, and each move cost at most one
      expect(result.doc.steps.filter((s) => s.a === A.carve).every((s) => s.t === undefined)).toBe(true);
      const moves = result.changes.filter((c) => c.kind === "move").length;
      expect(kept.length).toBeGreaterThanOrEqual(worse.steps.length - moves - result.changes.filter((c) => c.kind === "remove" || c.kind === "replace").length);
      if (moves) {
        expect(kept.length).toBeLessThan(worse.steps.length);
      }
    });

    it("keeps the mark of the log on the steps it leaves in place, and adds, moves or changes steps without it", () => {
      const usual = exampleOf(job);
      const played = simulate(job, usual);
      // every step the log's, held to the time it is played at, as an import has it
      const logged: RotationDoc = {
        ...usual,
        prepull: usual.prepull.map((s) => ({ ...s, log: true as const })),
        steps: usual.steps.map((s, i) => ({ ...s, t: Math.max(0.01, played.placed.find((p) => p.part === "opener" && p.index === i).at), log: true as const })),
      };
      const worse = { ...logged, steps: logged.steps.filter((s) => s.a !== A.carve) };
      worse.loopStart = worse.steps.length;
      const result = improveNow(job, worse, { budget: 20000 });
      expect(ids(result.doc)).toContain(A.carve);
      // the steps still the log's are steps of the rotation it was given, in their order, with their holds
      let from = 0;
      for (const step of result.doc.steps.filter((s) => s.log)) {
        const at = worse.steps.findIndex((s, i) => i >= from && s.a === step.a && s.t === step.t);
        expect(at).toBeGreaterThanOrEqual(from);
        from = at + 1;
      }
      expect(result.doc.steps.filter((s) => s.a === A.carve).every((s) => s.log === undefined && s.t === undefined)).toBe(true);
      expect(result.doc.prepull).toEqual(worse.prepull);
      // Fill goes on after them with steps of its own
      const filled = fill(job, worse, { part: "opener", length: 40 });
      expect(filled.doc.steps.slice(0, worse.steps.length)).toEqual(worse.steps);
      expect(filled.doc.steps.slice(worse.steps.length).every((s) => s.log === undefined && s.t === undefined)).toBe(true);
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
 * The two pieces of the engine the casters brought, on a small job of their own: forms of one
 * button that take turns (`ActionSpec.button`), and an ability Fill uses by its own rule to fill a
 * gauge the spells live on (`JobDef.refill`).
 */
describe("rotation optimizer and buttons and a refill", () => {
  const FIRST = 1, SECOND = 2, FILLER = 3, OPEN = 4, REFILL = 5;
  const raw = (id: number, kind: string, group: number, recast: number, group2 = 0): RawAction => ({
    id, name: { en: `A${id}`, de: `A${id}`, fr: `A${id}`, ja: `A${id}`, cn: `A${id}` }, level: 1, kind, recast, cast: 0, comboFrom: 0,
    group, group2, charges: 0, player: true, preservesCombo: true, role: false, description: "",
  });
  const data: RawJob = {
    job: "T",
    version: "",
    actions: [
      // the first form has a recast of its own, as a Summoner's summons
      raw(FIRST, "Spell", 10, 10, 58), raw(SECOND, "Spell", 58, 2.5), raw(FILLER, "Spell", 58, 2.5), raw(OPEN, "Ability", 11, 1),
      raw(REFILL, "Ability", 12, 30),
    ],
    statuses: [940, 941, 942].map((id) => ({ id, name: { en: `S${id}`, de: "s", fr: "s", ja: "s", cn: "s" }, maxStacks: 0 })),
  };
  const def: JobDef = {
    job: "T", mainStat: "Intelligence", role: "other", melee: false, jobMod: 115, trait: 1.3, autoAttack: { potency: 0, delay: 3 }, speed: "sps",
    defaultStats: { weaponDamage: 150, mainStat: 5000, determination: 2000, criticalHit: 2000, directHit: 1000, speed: 420, tenacity: 420 },
    icons: "T", roleIcons: "T",
    resources: [{ id: "mp", name: { en: "MP", de: "MP", fr: "PM", ja: "MP", cn: "MP" }, max: 10000, start: 10000, regen: { every: 3, amount: 600, before: 600 } }],
    statuses: [
      // the second form's turn, and what it needs besides
      { id: "turn", raw: 940, duration: 0, hidden: true },
      { id: "open", raw: 941, duration: 0 },
      { id: "refilling", raw: 942, duration: 9, tick: { every: 3, gain: [{ resource: "mp", amount: 2000 }] } },
    ],
    actions: [
      { id: FIRST, button: "x", potency: 500, requires: [{ status: "turn", not: true }], grant: [{ status: "turn" }] },
      { id: SECOND, button: "x", potency: 500, requires: [{ status: "turn" }, { status: "open" }], consume: ["turn"] },
      { id: FILLER, potency: 300, cost: [{ resource: "mp", amount: 400 }] },
      { id: OPEN, grant: [{ status: "open" }] },
      { id: REFILL, grant: [{ status: "refilling" }] },
    ],
  };
  const job = compileJob(def, data, []);
  const played = (steps: number[], loopStart = steps.length) => {
    const doc = rotationOf(job, steps, loopStart);
    doc.settings.fight = 60;
    return simulate(job, doc);
  };

  it("plays a step that names a form as the form of its button that can be used", () => {
    expect(job.forms.get(FIRST).map((a) => a.id)).toEqual([SECOND]);
    expect(job.forms.get(SECOND).map((a) => a.id)).toEqual([FIRST]);
    expect(job.forms.has(FILLER)).toBe(false);
    // a loop that names the first form: in its second pass only the second can be used, and is
    const loop = played([FILLER, OPEN, FIRST, FILLER, FILLER, FILLER], 2);
    expect(loop.errors).toBe(0);
    const forms = loop.placed.filter((p) => p.index === 2).slice(0, 4);
    expect(forms.map((p) => p.action.id)).toEqual([FIRST, SECOND, FIRST, SECOND]);
    // the step keeps what it names: only what was played differs
    expect(forms.every((p) => p.part === "loop")).toBe(true);
  });

  it("keeps the named form's error when no form can be used", () => {
    // the second form needs "open" as well: with it missing neither can be used
    const none = played([FIRST, FILLER, FILLER, FILLER, FILLER, FIRST]);
    expect(none.placed[5].action.id).toBe(FIRST);
    expect(none.placed[5].error).toEqual({ code: "status", status: 0, stacks: 0, not: true });
  });

  it("does not try another form for a recast that is not over", () => {
    // the second form could be used, but the first is only waiting for its recast
    const early = played([FILLER, OPEN, FIRST, FIRST]);
    expect(early.placed[3].action.id).toBe(FIRST);
    expect(early.placed[3].error.code).toBe("notReady");
  });

  it("lets Fill write each form as itself, never one played as another", () => {
    const result = fill(job, rotationOf(job, [FILLER, OPEN]), { part: "loop", length: 30 });
    const run = simulate(job, result.doc);
    expect(run.errors).toBe(0);
    for (const p of run.placed.filter((x) => x.pass === 0 && x.part !== "prepull")) {
      expect(p.action.id).toBe(result.doc.steps[p.index].a);
    }
    expect(result.doc.steps.some((s) => s.a === SECOND)).toBe(true);
  });

  it("lets Fill use the refill ability as soon as it is ready with the gauge low, and only then", () => {
    // MP that does not come back by itself: only the refill gives it
    const refilled = compileJob({ ...def, resources: [{ ...def.resources[0], regen: undefined }], refill: { id: REFILL, resource: "mp", below: 6000 } }, data, []);
    expect(refilled.refill).toEqual([{ action: REFILL, resource: 0, below: 6000 }]);
    const result = fill(refilled, emptyRotation(refilled), { part: "opener", length: 150 });
    const run = simulate(refilled, result.doc);
    expect(run.errors).toBe(0);
    const mpAt = (t: number) => run.series[0].filter(([at]) => at <= t + 1e-6).pop()[1];
    const uses = run.placed.filter((p) => p.action.id === REFILL);
    expect(uses.length).toBeGreaterThanOrEqual(2);
    // never while the gauge holds more than the line
    uses.forEach((p) => expect(mpAt(p.at), `${p.at}`).toBeLessThanOrEqual(6000));
    // and in the first ability slot once it is due: in the slot before, the gauge was above the line or the ability on its recast
    const gcds = run.placed.filter((x) => x.ok && x.action.gcd);
    for (const p of uses) {
      const prior = gcds.filter((g) => g.at < p.at - 1e-6);
      const earlier = prior[prior.length - 2];
      if (earlier) {
        const ready = uses.every((u) => u === p || u.at > p.at || u.at + 30 <= earlier.at + 1e-6);
        expect(ready && mpAt(earlier.at) <= 6000, `${p.at}`).toBe(false);
      }
    }
    // and MP costs nothing to the search: Filler is its filler, and is spent until the refill keeps it up
    expect(run.placed.filter((p) => p.action.id === FILLER).length).toBeGreaterThan(25);
    // Improve does not add it: it deals no damage
    const improved = improveNow(refilled, rotationOf(refilled, [FILLER, FILLER, FILLER]), { budget: 5000 });
    expect(improved.doc.steps.some((s) => s.a === REFILL)).toBe(false);
  });

  it("refuses a refill that names what the model does not have", () => {
    expect(() => compileJob({ ...def, refill: { id: 99, resource: "mp", below: 1 } }, data, [])).toThrow("T: no action 99 to refill a gauge with");
    expect(() => compileJob({ ...def, refill: { id: REFILL, resource: "gil", below: 1 } }, data, [])).toThrow('T: no resource "gil"');
  });

  it("searches a job without them as before: none of the jobs but the casters and the healers has them", async () => {
    for (const name of ROTATION_JOBS.filter((j) => !["BLM", "SMN", "RDM", "PCT", "WHM", "SCH", "AST", "SGE"].includes(j))) {
      const other = await loadRotationJob(name);
      expect(other.refill, name).toEqual([]);
      expect(other.forms.size, name).toBe(0);
    }
  });
});

/**
 * An ability whose only effect is to make the next spell instant: Fill and Improve leave it out
 * when no spell's cast is as long as its global cooldown (a Summoner's or a Pictomancer's
 * Swiftcast), and try it when one is.
 */
describe("rotation optimizer and a spell made instant for nothing", () => {
  const FILLER = 1, SWIFT = 2, LONG = 3;
  const raw = (id: number, kind: string, group: number, recast: number, cast = 0): RawAction => ({
    id, name: { en: `A${id}`, de: `A${id}`, fr: `A${id}`, ja: `A${id}`, cn: `A${id}` }, level: 1, kind, recast, cast, comboFrom: 0,
    group, group2: 0, charges: 0, player: true, preservesCombo: true, role: false, description: "",
  });
  const data: RawJob = {
    job: "S",
    version: "",
    actions: [raw(FILLER, "Spell", 58, 2.5, 1.5), raw(SWIFT, "Ability", 10, 40), raw(LONG, "Spell", 58, 2.5, 3)],
    statuses: [{ id: 960, name: { en: "S960", de: "s", fr: "s", ja: "s", cn: "s" }, maxStacks: 0 }],
  };
  const def: JobDef = {
    job: "S", mainStat: "Intelligence", role: "other", melee: false, jobMod: 115, trait: 1.3, autoAttack: { potency: 0, delay: 3 }, speed: "sps",
    defaultStats: { weaponDamage: 150, mainStat: 5000, determination: 2000, criticalHit: 2000, directHit: 1000, speed: 420, tenacity: 420 },
    icons: "S", roleIcons: "S",
    resources: [],
    statuses: [{ id: "swift", raw: 960, duration: 10, swift: true }],
    actions: [{ id: FILLER, potency: 300 }, { id: SWIFT, grant: [{ status: "swift" }] }],
  };
  const swifts = (doc: RotationDoc) => doc.steps.filter((s) => s.a === SWIFT).length;

  it("leaves it out of Fill and Improve when no spell's cast takes its whole global cooldown", () => {
    const job = compileJob(def, data, []);
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 60 });
    expect(opener.added).toBeGreaterThan(20);
    expect(swifts(opener.doc)).toBe(0);
    const looped = fill(job, opener.doc, { part: "loop", length: 60 });
    expect(swifts(looped.doc)).toBe(0);
    expect(simulate(job, looped.doc).errors).toBe(0);
    expect(swifts(improveNow(job, rotationOf(job, [FILLER, FILLER, FILLER, FILLER]), { budget: 5000 }).doc)).toBe(0);
    // placed by hand it plays as ever, and makes the next spell instant
    const placed = simulate(job, rotationOf(job, [FILLER, SWIFT, FILLER]));
    expect(placed.errors).toBe(0);
    expect(placed.placed[2].cast).toBe(0);
  });

  it("tries it when a spell's cast is as long as its global cooldown, or longer", () => {
    const job = compileJob({ ...def, actions: [...def.actions, { id: LONG, potency: 450 }] }, data, []);
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 60 });
    expect(swifts(opener.doc)).toBeGreaterThan(0);
    expect(simulate(job, opener.doc).errors).toBe(0);
  });

  it("takes a spell of an aspect at the cast a player usually has it at: halved by the other element, it leaves it out", () => {
    // a Black Mage's Fire III and Blizzard III: 3.5 s, cast in half that from the other element's third stack
    const withElement: JobDef = {
      ...def,
      statuses: [...def.statuses, { id: "el", raw: 960, duration: 0, stacks: 3, aspects: { ice: { cast: [1, 1, 0.5] } } }],
      actions: [...def.actions, { id: LONG, potency: 450, aspect: "ice" }],
    };
    const job = compileJob(withElement, data, []);
    expect(job.byId.get(LONG).aspect).toEqual({ name: "ice", usual: 1, cast: 0.5 });
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 60 });
    expect(opener.added).toBeGreaterThan(20);
    expect(swifts(opener.doc)).toBe(0);
  });
});

/**
 * The cast a job starts a fight with (`JobDef.precast`): Fill puts it before the pull of a rotation
 * that has nothing yet, as no search finds it (a Black Mage's Fire III, longer than its global cooldown).
 */
describe("rotation optimizer and the cast a job starts a fight with", () => {
  const FILLER = 1, LONG = 2, WEAVE = 3;
  const raw = (id: number, kind: string, group: number, recast: number, cast = 0): RawAction => ({
    id, name: { en: `A${id}`, de: `A${id}`, fr: `A${id}`, ja: `A${id}`, cn: `A${id}` }, level: 1, kind, recast, cast, comboFrom: 0,
    group, group2: 0, charges: 0, player: true, preservesCombo: true, role: false, description: "",
  });
  const data: RawJob = { job: "P", version: "", actions: [raw(FILLER, "Spell", 58, 2.5, 1.5), raw(LONG, "Spell", 58, 2.5, 3), raw(WEAVE, "Ability", 10, 1)], statuses: [] };
  const def: JobDef = {
    job: "P", mainStat: "Intelligence", role: "other", melee: false, jobMod: 115, trait: 1.3, autoAttack: { potency: 0, delay: 3 }, speed: "sps",
    defaultStats: { weaponDamage: 150, mainStat: 5000, determination: 2000, criticalHit: 2000, directHit: 1000, speed: 420, tenacity: 420 },
    icons: "P", roleIcons: "P",
    resources: [],
    statuses: [],
    actions: [{ id: FILLER, potency: 300 }, { id: LONG, potency: 400 }, { id: WEAVE, utility: true }],
    precast: [{ a: LONG, at: -3.1 }],
  };
  const job = compileJob(def, data, []);

  it("puts it before the pull of a rotation with nothing yet, and counts only the steps it adds", () => {
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    expect(opener.doc.prepull).toEqual([{ a: LONG, at: -3.1 }]);
    expect(opener.added).toBe(opener.doc.steps.length);
    expect(opener.added).toBeGreaterThan(10);
    const played = simulate(job, opener.doc);
    expect(played.errors).toBe(0);
    expect(played.placed[0]).toMatchObject({ part: "prepull", at: -3.1 });
    // a copy: the job's own list is not the rotation's
    expect(opener.doc.prepull[0]).not.toBe(def.precast[0]);
    // the loop after it keeps it as it is
    expect(fill(job, opener.doc, { part: "loop", length: 30 }).doc.prepull).toEqual([{ a: LONG, at: -3.1 }]);
  });

  it("leaves a rotation that has steps or something before the pull, and a job without one, as they are", () => {
    expect(fill(job, rotationOf(job, [FILLER]), { part: "opener", length: 30 }).doc.prepull).toEqual([]);
    const placed = { ...emptyRotation(job), prepull: [{ a: WEAVE, at: -1 }] };
    expect(fill(job, placed, { part: "opener", length: 30 }).doc.prepull).toEqual([{ a: WEAVE, at: -1 }]);
    const none = compileJob({ ...def, precast: undefined }, data, []);
    expect(fill(none, emptyRotation(none), { part: "opener", length: 30 }).doc.prepull).toEqual([]);
  });
});

/**
 * The order within a weave, on a small job of its own: a refill ability (`JobDef.refill`) that comes
 * ready between two global cooldowns, while an ability still fits, waits for its recast there; the
 * abilities of a burst played in its order (`JobDef.burst.inOrder`) wait for one listed before them
 * that comes ready within the burst, and not for one that cannot.
 */
describe("rotation optimizer and the order of a weave", () => {
  const FILLER = 1, REFILL = 2, ANCHOR = 3, EARLY = 4, LATE = 5;
  const raw = (id: number, kind: string, group: number, recast: number): RawAction => ({
    id, name: { en: `A${id}`, de: `A${id}`, fr: `A${id}`, ja: `A${id}`, cn: `A${id}` }, level: 1, kind, recast, cast: 0, comboFrom: 0,
    group, group2: 0, charges: 0, player: true, preservesCombo: true, role: false, description: "",
  });
  const data = (early: number): RawJob => ({
    job: "O",
    version: "",
    // an instant filler: the first ability slot comes 0.5 s after it, the last 2 s after it
    actions: [raw(FILLER, "Spell", 58, 2.5), raw(REFILL, "Ability", 10, 31), raw(ANCHOR, "Ability", 11, 60), raw(EARLY, "Ability", 12, early), raw(LATE, "Ability", 13, 60)],
    statuses: [],
  });
  const def: JobDef = {
    job: "O", mainStat: "Intelligence", role: "other", melee: false, jobMod: 115, trait: 1.3, autoAttack: { potency: 0, delay: 3 }, speed: "sps",
    defaultStats: { weaponDamage: 150, mainStat: 5000, determination: 2000, criticalHit: 2000, directHit: 1000, speed: 420, tenacity: 420 },
    icons: "O", roleIcons: "O",
    resources: [{ id: "mp", name: { en: "MP", de: "MP", fr: "PM", ja: "MP", cn: "MP" }, max: 10000, start: 10000 }],
    statuses: [],
    actions: [{ id: FILLER, potency: 300 }, { id: REFILL }, { id: ANCHOR, utility: true }, { id: EARLY, potency: 200 }, { id: LATE, potency: 200 }],
  };

  it("lets Fill use a refill ability that comes ready within a gap in that gap, waiting there for its recast", () => {
    const job = compileJob({ ...def, refill: { id: REFILL, resource: "mp", below: 10000 } }, data(10), []);
    const result = fill(job, emptyRotation(job), { part: "opener", length: 40 });
    const run = simulate(job, result.doc);
    expect(run.errors).toBe(0);
    const uses = run.placed.filter((p) => p.ok && p.action.id === REFILL);
    expect(uses.length).toBe(2);
    expect(uses[0].at).toBeCloseTo(0.5, 6);
    // ready at 31.5, after the first slot of the gap that starts at 30 s and before its last at 32 s:
    // used there, not 1.5 s later in the next gap
    expect(uses[1].at - uses[0].at).toBeCloseTo(31, 6);
  });

  // the earlier ability of the burst used by hand before the burst: ready again at 10.5 with a recast
  // of 10 s, within the burst's 15 s after 3 s; with one of 30 s only after it
  const burstOf = (early: number, inOrder: boolean) => {
    const job = compileJob({ ...def, burst: { ids: [EARLY, LATE], within: 15, after: ANCHOR, ...(inOrder ? { inOrder: true as const } : {}) } }, data(early), []);
    expect(job.burst.inOrder).toBe(inOrder);
    const result = fill(job, rotationOf(job, [FILLER, EARLY, FILLER, ANCHOR]), { part: "opener", length: 20 });
    const run = simulate(job, result.doc);
    expect(run.errors).toBe(0);
    const anchor = run.placed.find((p) => p.ok && p.action.id === ANCHOR).at;
    expect(anchor).toBeCloseTo(3, 6);
    const inside = (id: number) => run.placed.find((p) => p.ok && p.action.id === id && p.at > anchor + 1e-6 && p.at <= anchor + 15 + 1e-6);
    return { early: inside(EARLY), late: inside(LATE), anchor };
  };

  it("lets a later ability of a burst played in its order wait for an earlier one that comes ready within it", () => {
    const { early, late } = burstOf(10, true);
    expect(early.at).toBeCloseTo(10.5, 6);
    expect(late.at).toBeGreaterThan(early.at);
  });

  it("plays the burst's abilities as they come ready without the order", () => {
    const { early, late } = burstOf(10, false);
    expect(early.at).toBeCloseTo(10.5, 6);
    expect(late.at).toBeLessThan(early.at);
  });

  it("does not wait for an earlier ability that cannot come ready within the burst", () => {
    const { early, late, anchor } = burstOf(30, true);
    expect(early).toBeUndefined();
    expect(late.at - anchor).toBeLessThanOrEqual(3);
  });
});

/**
 * What a filled loop of each job deals in potency a second, and whether it comes out at the
 * length asked for: a Dragoon's ten weaponskills do not go into two minutes, so its loop is a
 * few weaponskills off. A Viper's Vicewinder comes back every 34 s under Swiftscaled, three and a
 * half times in two minutes: a loop that repeats as it is holds three, and the half left over is
 * lost in each pass (a gap of about 54 s between two of them). Where Fill finds such a loop is not
 * sure (from 153 s, or only near the end of the fight), so its length is not checked and the rate
 * is the whole fight's (`exact: null`).
 */
const FILLED: Record<string, { pps: [number, number]; exact: boolean | null }> = {
  PLD: { pps: [300, 360], exact: true },
  WAR: { pps: [300, 360], exact: true },
  DRK: { pps: [300, 360], exact: true },
  GNB: { pps: [300, 360], exact: true },
  // a healer deals far less: Glare III is most of what it casts (a loop of 121.5 s at 185 a second in seven minutes, after one pass before it)
  WHM: { pps: [170, 200], exact: false },
  // Broil IV is most of what it casts, and nothing hastes it: a loop of 120 s at 158 a second in seven minutes
  SCH: { pps: [145, 175], exact: true },
  // Fall Malefic is most of what it casts, the cards add nothing of its own: a loop of 120 s at 140 a second in
  // seven minutes
  AST: { pps: [125, 155], exact: true },
  // Dosis III is most of what it casts; the Eukrasian Dosis III every 30 s takes 2.5 s whatever the speed:
  // a loop of 120 s at 189 a second in seven minutes
  SGE: { pps: [175, 205], exact: true },
  DRG: { pps: [340, 400], exact: false },
  SAM: { pps: [350, 430], exact: false },
  MNK: { pps: [340, 400], exact: false },
  NIN: { pps: [330, 400], exact: false },
  RPR: { pps: [330, 400], exact: false },
  VPR: { pps: [390, 460], exact: null },
  BRD: { pps: [210, 260], exact: false },
  MCH: { pps: [270, 330], exact: false },
  DNC: { pps: [210, 260], exact: false },
  // Fire III before the pull (its `precast`), then a loop of 121.6 s at 292 a second in seven minutes
  BLM: { pps: [270, 320], exact: false },
  // a summon every minute, half a second after its recast: a minute's spells take 60.5 s at 2.5 s
  SMN: { pps: [250, 310], exact: false },
  // As for a Viper: the recasts of 25, 35 and 55 s of its abilities do not go into two minutes, so
  // the loop is what is left after the passes that differ
  RDM: { pps: [250, 300], exact: null },
  // As for a Viper: in seven minutes the loop is what is left after the passes that differ (a
  // Pictomancer's motifs take 4 s and the Cyan line 3.3 s, so its two minutes rarely repeat as they are)
  PCT: { pps: [250, 305], exact: null },
};

describe("rotation optimizer and a caster's MP", () => {
  it("fills a Summoner's fight of ten minutes with no failing step, and never runs out of MP", async () => {
    const job = await loadRotationJob("SMN");
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    const looped = fill(job, opener.doc, { part: "loop", length: 120 });
    const played = simulate(job, looped.doc);
    expect(played.end).toBe(600);
    expect(played.errors).toBe(0);
    const mp = job.resources.find((r) => r.id === "mp").index;
    expect(Math.min(...played.series[mp].map(([, value]) => value))).toBeGreaterThan(0);
    // Lucid Dreaming, by the refill rule: with 7,000 MP or less where Fill wrote it (the repeats of
    // the loop play it where it is, with what MP there is then)
    const lucid = played.placed.filter((p) => p.ok && p.action.id === 7562);
    expect(lucid.length).toBeGreaterThan(0);
    lucid.filter((p) => p.pass === 0).forEach((p) => expect(played.series[mp].filter(([at]) => at <= p.at + 1e-6).pop()[1]).toBeLessThanOrEqual(7000));
    // nothing lost: no Arcanum, no attunement, no Aetherflow
    played.wasted.forEach((w, i) => expect(w, job.resources[i].id).toBe(0));
    // and no Swiftcast: no spell of a Summoner's casts as long as its global cooldown
    expect(looped.doc.steps.some((s) => s.a === 7561)).toBe(false);
  }, 60000);

  it("fills a Black Mage's fight of ten minutes from nothing: Fire III before the pull, High Thunder kept up, Despair at 1,600 MP or less", async () => {
    const job = await loadRotationJob("BLM");
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    expect(opener.doc.prepull).toEqual([{ a: 152, at: -3.6 }]);
    expect(opener.added).toBe(opener.doc.steps.length);
    const looped = fill(job, opener.doc, { part: "loop", length: 120 });
    const played = simulate(job, looped.doc);
    expect(played.end).toBe(600);
    expect(played.errors).toBe(0);
    // High Thunder is down one global cooldown at some of its refreshes: 12.7 s in all after its first use
    // (Flare Star or Xenoglossy before it give a little more in that step, and the dot's ticks count whole later)
    played.down.forEach((d) => expect(d.seconds).toBeLessThan(13));
    // Despair (takes all MP) only with what buys no other spell
    const mp = job.resources.find((r) => r.id === "mp").index;
    const mpBefore = (at: number) => played.series[mp].filter(([t]) => t < at - 1e-6).pop()?.[1] ?? 10000;
    const despairs = played.placed.filter((p) => p.ok && p.action.id === 16505);
    expect(despairs.length).toBeGreaterThan(0);
    despairs.forEach((p) => expect(mpBefore(p.at), `${p.at}`).toBeLessThanOrEqual(1600));
    // no Polyglot lost to its cap
    expect(played.wastedRegen[job.resources.find((r) => r.id === "polyglot").index]).toBe(0);
  }, 60000);

  it("fills a Pictomancer's fight of ten minutes with Starry Muse on its recast, no failing step and MP left", async () => {
    const job = await loadRotationJob("PCT");
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    const looped = fill(job, opener.doc, { part: "loop", length: 120 });
    const played = simulate(job, looped.doc);
    expect(played.end).toBe(600);
    expect(played.errors).toBe(0);
    const mp = job.resources.find((r) => r.id === "mp").index;
    expect(Math.min(...played.series[mp].map(([, value]) => value))).toBeGreaterThan(0);
    // Starry Muse five times in ten minutes, each within a few seconds of its recast of 120 s
    const muses = played.placed.filter((p) => p.ok && p.action.id === 34675);
    expect(muses.length).toBe(5);
    muses.slice(1).forEach((p, i) => expect(p.at - muses[i].at).toBeLessThan(125));
    // each with Star Prism and a Rainbow Drip from Rainbow Bright (instant) in its 20 s
    for (const muse of muses.filter((p) => p.at < 580)) {
      const inside = played.placed.filter((p) => p.ok && p.at >= muse.at && p.at < muse.at + 20);
      expect(inside.some((p) => p.action.id === 34681), `${muse.at}`).toBe(true);
      expect(inside.some((p) => p.action.id === 34688 && p.cast === 0), `${muse.at}`).toBe(true);
    }
    // no Palette Gauge lost, and no Swiftcast
    expect(played.wasted[job.resources.find((r) => r.id === "palette").index]).toBe(0);
    expect(looped.doc.steps.some((s) => s.a === 7561)).toBe(false);
  }, 120000);

  it("fills a Red Mage's fight of ten minutes with no failing step, MP left and the two manas near each other", async () => {
    const job = await loadRotationJob("RDM");
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    const looped = fill(job, opener.doc, { part: "loop", length: 120 });
    const played = simulate(job, looped.doc);
    expect(played.end).toBe(600);
    expect(played.errors).toBe(0);
    // (a Veraero III of the loop is cast for its 5 s in each of its two passes: 0.1 s late each, see below)
    expect(played.idle).toBeLessThan(0.25);
    const index = (id: string) => job.resources.find((r) => r.id === id).index;
    expect(Math.min(...played.series[index("mp")].map(([, value]) => value))).toBeGreaterThan(0);
    // Black and White Mana never 30 or more apart, at any change of either
    const valueAt = (id: string, time: number) => played.series[index(id)].filter(([at]) => at <= time + 1e-9).pop()[1];
    const changes = [...played.series[index("black")], ...played.series[index("white")]].map(([at]) => at);
    expect(Math.max(...changes.map((at) => Math.abs(valueAt("black", at) - valueAt("white", at))))).toBeLessThan(30);
    // Verthunder III and Veraero III instant by Dualcast, Acceleration or Swiftcast: Fill writes none
    // cast for its 5 s, but its loop, played from another state than the one it was written from,
    // casts one Veraero III so in each pass
    expect(played.placed.filter((p) => p.ok && [25855, 25856].includes(p.action.id) && p.cast > 0).length).toBeLessThanOrEqual(2);
    // Manafication right after Embolden, each time
    const emboldens = played.placed.filter((p) => p.ok && p.action.id === 7520);
    const manafications = played.placed.filter((p) => p.ok && p.action.id === 7521);
    expect(manafications.length).toBe(emboldens.length);
    manafications.forEach((p, i) => expect(p.at - emboldens[i].at).toBeLessThanOrEqual(5));
    // Enchanted Reprise, the cheap instant that lets a pass play in the next, no more than about twice a minute
    expect(played.placed.filter((p) => p.ok && p.action.id === 16528).length).toBeLessThanOrEqual(30);
  }, 120000);
});

/**
 * The two rules the healers brought, with a White Mage: damage over time the job keeps up by casting
 * it again (`DotDef.kept`: Dia), and spells that feed a gauge in place of a filler between bursts
 * (`JobDef.feeders`: Afflatus Rapture); with the spell they feed used as soon as its cost is there
 * (`JobDef.onRecast`: Afflatus Misery).
 */
describe("rotation optimizer and a healer's Dia and Lilies", () => {
  const GLARE_III = 25859, DIA = 16532, RAPTURE = 16534, MISERY = 16535;
  let job: RotationJob;
  let played: ReturnType<typeof simulate>;
  let prepull: RotationDoc["prepull"];
  let loopStart: number;
  const index = (id: string) => job.resources.find((r) => r.id === id).index;
  const gauge = (id: string, time: number) => played.series[index(id)].filter(([at]) => at <= Math.max(0, time) + 1e-6).pop()[1];
  /** Under the potion at `time`. */
  const medicated = (time: number) =>
    played.spans.some((s) => job.statuses[s.status].potion && s.from <= time + 1e-6 && time < s.to - 1e-6);
  /** What Fill wrote, as it is played the first time: the opener and the loop's first pass. */
  const written = (id: number) => played.placed.filter((p) => p.ok && p.action?.id === id && p.part !== "prepull" && p.pass === 0);

  beforeAll(async () => {
    job = await loadRotationJob("WHM");
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    const looped = fill(job, opener.doc, { part: "loop", length: 120 });
    prepull = looped.doc.prepull;
    loopStart = looped.doc.loopStart;
    played = simulate(job, looped.doc);
  });

  it("starts a fight from nothing with Glare III before the pull and Dia, and keeps Dia up with no failing step", () => {
    expect(job.feeders).toEqual([{ action: RAPTURE, keep: 1 }, { action: 16531, keep: 1 }]);
    expect(job.onRecast).toEqual([MISERY]);
    expect(prepull).toEqual([{ a: GLARE_III, at: -2.3 }]);
    expect(played.end).toBe(600);
    expect(played.errors).toBe(0);
    expect(played.idle).toBeCloseTo(0, 6);
    expect(Math.min(...played.series[index("mp")].map(([, value]) => value))).toBeGreaterThan(0);
    // Dia first
    const first = played.placed.find((p) => p.ok && p.part !== "prepull" && job.byId.get(p.action.id).gcd);
    expect(first.action.id).toBe(DIA);
    // never down between two casts of it inside a pass; at each start of the loop, a global cooldown at most
    // (two minutes of a White Mage's spells are 121.5 s with Presence of Mind, and four Dias cover 120)
    const starts = played.placed.filter((p) => p.ok && p.part === "loop" && p.index === loopStart).map((p) => p.at);
    expect(starts.length).toBeGreaterThan(1);
    const dia = played.spans.filter((s) => s.status === job.statuses.findIndex((x) => x.id === "dia"));
    for (let i = 1; i < dia.length; i++) {
      const [from, to] = [dia[i - 1].to, dia[i].from];
      if (to - from > 1e-6) {
        const atWrap = starts.slice(1).some((s) => from - 30 < s && s <= to);
        expect(atWrap, `down from ${from}`).toBe(true);
        expect(to - from, `down from ${from}`).toBeLessThanOrEqual(2.5 + 1e-6);
      }
    }
    expect(played.end - dia[dia.length - 1].to).toBeLessThanOrEqual(2.5 + 1e-6);
    // and cast again only when it would lapse: never with more than a global cooldown of it left
    const dias = played.placed.filter((p) => p.ok && p.action?.id === DIA);
    dias.slice(1).forEach((p, i) => expect(dias[i].at + 30 - p.at, `${p.at}`).toBeLessThanOrEqual(2.5 + 1e-6));
  });

  it("casts Afflatus Rapture between bursts with a Lily kept back, and Afflatus Misery as soon as the Blood Lily blooms", () => {
    const miseries = played.placed.filter((p) => p.ok && p.action?.id === MISERY);
    expect(miseries.length).toBeGreaterThanOrEqual(9);
    expect(miseries.length).toBeLessThanOrEqual(11);
    // never over the Blood Lily's cap
    expect(played.wasted[index("bloodLily")]).toBe(0);
    const raptures = written(RAPTURE);
    expect(raptures.length).toBeGreaterThan(0);
    for (const p of raptures) {
      // not under the potion: Glare III is worth more then
      expect(medicated(p.at), `${p.at}`).toBe(false);
      // and a Lily left after it
      expect(gauge("lily", p.at), `${p.at}`).toBeGreaterThanOrEqual(1);
    }
    // each Misery at the first global cooldown after the Blood Lily bloomed, but for a Dia that was due
    const blood = played.series[index("bloodLily")];
    const gcds = played.placed.filter((p) => p.ok && p.part !== "prepull" && job.byId.get(p.action.id).gcd);
    for (const m of written(MISERY)) {
      const before = blood.filter(([at]) => at <= m.at - 1e-6);
      let k = before.length - 1;
      while (k > 0 && before[k - 1][1] === 3) {
        k--;
      }
      expect(before[k][1], `${m.at}`).toBe(3);
      const between = gcds.filter((p) => p.at > before[k][0] + 1e-6 && p.at < m.at - 1e-6);
      expect(between.map((p) => p.action.id), `${m.at}`).toEqual(between.map(() => DIA));
    }
  });
});

/**
 * A Scholar's fight of ten minutes filled from nothing: Biolysis kept up by its rule, Aetherflow spent
 * on Energy Drain, Chain Stratagem with Baneful Impaction after it, Lucid Dreaming by the refill rule.
 */
describe("rotation optimizer and a Scholar's Aetherflow", () => {
  const BROIL_IV = 25865, BIOLYSIS = 16540, AETHERFLOW = 166, DISSIPATION = 3587, ENERGY_DRAIN = 167, CHAIN = 7436, BANEFUL = 37012;
  let job: RotationJob;
  let played: ReturnType<typeof simulate>;
  let looped: ReturnType<typeof fill>;
  const index = (id: string) => job.resources.find((r) => r.id === id).index;
  const used = (id: number) => played.placed.filter((p) => p.ok && p.action?.id === id);

  beforeAll(async () => {
    job = await loadRotationJob("SCH");
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    looped = fill(job, opener.doc, { part: "loop", length: 120 });
    played = simulate(job, looped.doc);
  });

  it("starts with Broil IV before the pull, keeps Biolysis up, and never runs out of MP", () => {
    expect(looped.doc.prepull).toEqual([{ a: BROIL_IV, at: -1.5 }]);
    expect(played.end).toBe(600);
    expect(played.errors).toBe(0);
    expect(played.idle).toBeCloseTo(0, 6);
    expect(Math.min(...played.series[index("mp")].map(([, value]) => value))).toBeGreaterThan(0);
    // Biolysis first, and never down after it: nothing hastes a Scholar, so its two minutes are 120 s
    const first = played.placed.find((p) => p.ok && p.part !== "prepull" && job.byId.get(p.action.id).gcd);
    expect(first.action.id).toBe(BIOLYSIS);
    const biolysis = played.spans.filter((s) => s.status === job.statuses.findIndex((x) => x.id === "biolysis"));
    for (let i = 1; i < biolysis.length; i++) {
      expect(biolysis[i].from - biolysis[i - 1].to, `down from ${biolysis[i - 1].to}`).toBeLessThanOrEqual(1e-6);
    }
    expect(played.end - biolysis[biolysis.length - 1].to).toBeLessThanOrEqual(1e-6);
    // Lucid Dreaming every 60 s; no Swiftcast, no Ruin II
    const lucid = used(7562);
    lucid.slice(1).forEach((p, i) => expect(p.at - lucid[i].at).toBeCloseTo(60, 6));
    expect(looped.doc.steps.some((s) => s.a === 7561 || s.a === 17870)).toBe(false);
  });

  it("uses Chain Stratagem every two minutes with Baneful Impaction after it, and spends each Aetherflow on Energy Drain", () => {
    const chains = used(CHAIN);
    expect(chains.length).toBe(5);
    for (const chain of chains) {
      expect(used(BANEFUL).some((p) => p.at > chain.at && p.at <= chain.at + 30), `${chain.at}`).toBe(true);
    }
    // three Energy Drains after each Aetherflow of the loop, before the next
    const flows = used(AETHERFLOW);
    const drains = used(ENERGY_DRAIN);
    flows.slice(1).forEach((flow, i) => {
      const next = flows[i + 2]?.at ?? played.end;
      expect(drains.filter((p) => p.at > flow.at && p.at < next).length, `${flow.at}`).toBe(3);
    });
    // and every stack spent: one is lost in the opener, where Fill uses Dissipation at 15 s with one left
    const aetherflow = index("aetherflow");
    expect(played.wasted[aetherflow]).toBeLessThanOrEqual(1);
    expect(played.placed.filter((p) => p.part === "loop" && p.wasted?.some((w) => w.resource === aetherflow))).toEqual([]);
    expect(drains.length).toBe(3 * (flows.length + used(DISSIPATION).length) - played.wasted[aetherflow]);
  });
});

/**
 * An Astrologian's fight of ten minutes filled from nothing: Earthly Star and Fall Malefic before the
 * pull, Combust III kept up by its rule, Lightspeed every two minutes with the cards and Divination in its
 * 15 s (`order`, `burst`), Astral Draw between two bursts.
 */
describe("rotation optimizer and an Astrologian's cards", () => {
  const FALL_MALEFIC = 25871, COMBUST_III = 16554, EARTHLY_STAR = 7439, LIGHTSPEED = 3606, DIVINATION = 16552, ORACLE = 37029;
  const ASTRAL_DRAW = 37017, UMBRAL_DRAW = 37018, BALANCE = 37023, SPEAR = 37026, LORD = 7444, LUCID = 7562;
  let job: RotationJob;
  let played: ReturnType<typeof simulate>;
  let looped: ReturnType<typeof fill>;
  const used = (id: number) => played.placed.filter((p) => p.ok && p.action?.id === id);

  beforeAll(async () => {
    job = await loadRotationJob("AST");
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    looped = fill(job, opener.doc, { part: "loop", length: 120 });
    played = simulate(job, looped.doc);
  });

  it("starts with Earthly Star and Fall Malefic before the pull, keeps Combust III up, and never runs out of MP", () => {
    expect(looped.doc.prepull).toEqual([{ a: EARTHLY_STAR, at: -4 }, { a: FALL_MALEFIC, at: -2.1 }]);
    expect(played.end).toBe(600);
    expect(played.errors).toBe(0);
    expect(played.idle).toBeCloseTo(0, 6);
    const mp = job.resources.find((r) => r.id === "mp").index;
    expect(Math.min(...played.series[mp].map(([, value]) => value))).toBeGreaterThan(0);
    // Combust III first, and never down after it
    const first = played.placed.find((p) => p.ok && p.part !== "prepull" && job.byId.get(p.action.id).gcd);
    expect(first.action.id).toBe(COMBUST_III);
    const combust = played.spans.filter((s) => s.status === job.statuses.findIndex((x) => x.id === "combust"));
    for (let i = 1; i < combust.length; i++) {
      expect(combust[i].from - combust[i - 1].to, `down from ${combust[i - 1].to}`).toBeLessThanOrEqual(1e-6);
    }
    expect(played.end - combust[combust.length - 1].to).toBeLessThanOrEqual(1e-6);
  });

  it("uses Lightspeed every two minutes, with Divination, the cards and Oracle in its 15 s, and Astral Draw between", () => {
    const lightspeeds = used(LIGHTSPEED);
    expect(lightspeeds.length).toBe(5);
    lightspeeds.slice(1).forEach((p, i) => expect(p.at - lightspeeds[i].at, `${p.at}`).toBeCloseTo(120, 6));
    for (const lightspeed of lightspeeds) {
      const inside = (id: number) => used(id).find((p) => p.at >= lightspeed.at - 1e-6 && p.at <= lightspeed.at + 15 + 1e-6);
      for (const id of [DIVINATION, BALANCE, LORD, UMBRAL_DRAW, SPEAR, ORACLE]) {
        expect(inside(id), `${id} after ${lightspeed.at}`).toBeDefined();
      }
      // Divination first, so that Lord of Crowns deals its potency within Divination's 20 s
      for (const id of [BALANCE, LORD, UMBRAL_DRAW, SPEAR, ORACLE]) {
        expect(inside(id).at, `${id} after ${lightspeed.at}`).toBeGreaterThan(inside(DIVINATION).at);
      }
      expect(inside(LORD).at - inside(DIVINATION).at).toBeLessThanOrEqual(20);
      // the Balance and Lord of Crowns before Umbral Draw throws the hand away, the Spear after it
      expect(inside(BALANCE).at).toBeLessThan(inside(UMBRAL_DRAW).at);
      expect(inside(LORD).at).toBeLessThan(inside(UMBRAL_DRAW).at);
      expect(inside(SPEAR).at).toBeGreaterThan(inside(UMBRAL_DRAW).at);
    }
    // an Astral Draw between each two bursts, for the Lord of Crowns of the next
    lightspeeds.slice(1).forEach((p, i) => {
      expect(used(ASTRAL_DRAW).some((d) => d.at > lightspeeds[i].at && d.at < p.at), `${p.at}`).toBe(true);
    });
  });

  it("makes a loop of two minutes, with Combust III every 30 s and never two in a row", () => {
    expect(played.loop.period).toBeCloseTo(120, 6);
    const combust = used(COMBUST_III);
    expect(combust.length).toBe(20);
    combust.slice(1).forEach((p, i) => expect(p.at - combust[i].at, `${p.at}`).toBeCloseTo(30, 6));
  });

  it("weaves Lucid Dreaming after the burst's abilities, every 60 s", () => {
    const lucid = used(LUCID);
    // the first after the opener's burst, at 10.9 s; the next once it is ready, at 72 s
    expect(lucid[1].at - lucid[0].at).toBeLessThanOrEqual(62.5);
    lucid.slice(2).forEach((p, i) => expect(p.at - lucid[i + 1].at, `${p.at}`).toBeCloseTo(60, 6));
    // in the opener, Divination before any Lucid Dreaming
    expect(used(DIVINATION)[0].at).toBeLessThan(lucid[0].at);
  });

  it("drinks the opener's potion in the burst, right after Lightspeed", () => {
    const potion = used(POTION)[0];
    expect(potion.part).toBe("opener");
    expect(potion.at).toBeGreaterThan(used(LIGHTSPEED)[0].at);
    expect(potion.at).toBeLessThanOrEqual(4.4 + 1e-6);
  });

  it("drinks each potion of the loop before a Lightspeed, for the whole of its 15 s", () => {
    const lightspeeds = used(LIGHTSPEED);
    const later = used(POTION).filter((p) => p.part === "loop");
    // one in ten minutes: the opener's is ready again at 271.4 s, and the next only after the fight
    expect(later.length).toBe(1);
    for (const potion of later) {
      // (352 s, three spells before the Lightspeed of 360.9 s: its 30 s cover all of Lightspeed's 15)
      const next = lightspeeds.find((l) => l.at >= potion.at - 1e-6);
      expect(next, `${potion.at}`).toBeDefined();
      expect(potion.at + 30, `${potion.at}`).toBeGreaterThanOrEqual(next.at + 15 - 1e-6);
    }
  });
});

/**
 * A Sage's fight of ten minutes filled from nothing: Eukrasia and Toxikon II before the pull, Eukrasian
 * Dosis III kept up by its rule, and MP kept by two refill abilities (`JobDef.refill` as a list): Lucid
 * Dreaming whenever it is ready, and Druochole once MP is at 9,300 or less and an Addersgall is there.
 */
describe("rotation optimizer and a Sage's Addersgall", () => {
  const EUKRASIA = 24290, TOXIKON_II = 24316, E_DOSIS_III = 24314, PNEUMA = 24318, E_DYSKRASIA = 37032, DRUOCHOLE = 24296, LUCID = 7562;
  let job: RotationJob;
  let played: ReturnType<typeof simulate>;
  let looped: ReturnType<typeof fill>;
  const mp = () => job.resources.find((r) => r.id === "mp").index;
  const used = (id: number) => played.placed.filter((p) => p.ok && p.action?.id === id);

  beforeAll(async () => {
    job = await loadRotationJob("SGE");
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    looped = fill(job, opener.doc, { part: "loop", length: 120 });
    played = simulate(job, looped.doc);
  });

  it("starts with Eukrasia and Toxikon II before the pull, keeps Eukrasian Dosis III up, and never runs out of MP", () => {
    expect(job.refill).toEqual([{ action: LUCID, resource: mp(), below: 10000 }, { action: DRUOCHOLE, resource: mp(), below: 9300 }]);
    expect(looped.doc.prepull).toEqual([{ a: EUKRASIA, at: -5 }, { a: TOXIKON_II, at: -1.5 }]);
    expect(played.end).toBe(600);
    expect(played.errors).toBe(0);
    expect(played.idle).toBeCloseTo(0, 6);
    expect(Math.min(...played.series[mp()].map(([, value]) => value))).toBeGreaterThan(0);
    // Eukrasian Dosis III first, under the Eukrasia of -5 s, and never down after it
    const first = played.placed.find((p) => p.ok && p.part !== "prepull" && job.byId.get(p.action.id).gcd);
    expect(first.action.id).toBe(E_DOSIS_III);
    expect(first.at).toBeCloseTo(1, 6);
    const dot = played.spans.filter((s) => s.status === job.statuses.findIndex((x) => x.id === "eukrasianDosis"));
    for (let i = 1; i < dot.length; i++) {
      expect(dot[i].from - dot[i - 1].to, `down from ${dot[i - 1].to}`).toBeLessThanOrEqual(1e-6);
    }
    expect(played.end - dot[dot.length - 1].to).toBeLessThanOrEqual(1e-6);
  });

  it("weaves Druochole only with 9,300 MP or less where Fill wrote it, and Lucid Dreaming every 60 s", () => {
    const druocholes = used(DRUOCHOLE);
    expect(druocholes.length).toBeGreaterThan(0);
    // MP as the rule reads it: as the global cooldown the weave follows was used (the repeats of the loop
    // play it where it is, with what MP there is then). What comes in between is not seen: the opener's
    // second Druochole, at 19.1 s, finds 9,950 MP after a tick of Lucid Dreaming and loses 650 to the cap
    const gcds = played.placed.filter((p) => p.ok && job.byId.get(p.action.id).gcd);
    const atGcd = (at: number) => played.series[mp()].filter(([t]) => t <= gcds.filter((g) => g.at <= at + 1e-6).pop().at + 1e-6).pop()[1];
    druocholes.filter((p) => p.pass === 0).forEach((p) => expect(atGcd(p.at), `${p.at}`).toBeLessThanOrEqual(9300));
    // in the loop, MP is at the line when it is used too
    const before = (at: number) => played.series[mp()].filter(([t]) => t < at - 1e-6).pop()[1];
    druocholes.filter((p) => p.part === "loop").forEach((p) => expect(before(p.at), `${p.at}`).toBeLessThanOrEqual(9300));
    // Lucid Dreaming in the first ability slot once it is ready: every 60 s, but for the second, which
    // comes after the Eukrasian Dosis III of 60 s (its Eukrasia leaves the slot at 61.5 s)
    const lucid = used(LUCID);
    expect(lucid.length).toBe(10);
    expect(lucid[1].at - lucid[0].at).toBeCloseTo(61.5, 6);
    lucid.slice(2).forEach((p, i) => expect(p.at - lucid[i + 1].at, `${p.at}`).toBeCloseTo(60, 6));
  });

  it("writes no Toxikon II, Pneuma, Eukrasian Dyskrasia or Eukrasia of its own", () => {
    expect(looped.doc.steps.some((s) => [TOXIKON_II, PNEUMA, E_DYSKRASIA, EUKRASIA].includes(s.a))).toBe(false);
  });
});

/**
 * Seconds a status a job keeps up may be down in its filled fight of seven minutes. A Black Mage's
 * High Thunder comes one spell late at some of its refreshes: the search sees no loss in it, as the
 * ticks still come, only later; since Firestarter lasts until it is spent (as logs show, 2026-12) the
 * opener has one gap of about 7 s more, where Fill spends it in Astral Fire, not after a Transpose as
 * players do (Transpose is left to the player). A White Mage's Dia is down a global cooldown at each start of the
 * loop: two minutes of its spells are 121 or 121.5 s with Presence of Mind, and four Dias cover 120.
 */
const DOWN_ALLOWED: Record<string, number> = { BLM: 10, WHM: 5 };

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
      // nothing the job keeps up is allowed to drop (but as `DOWN_ALLOWED` says), and little gauge is lost
      played.down.forEach((d) => expect(d.seconds).toBeLessThan(DOWN_ALLOWED[name] ?? 1));
      played.wasted.forEach((w, i) => expect(w, job.resources[i].id).toBeLessThanOrEqual(job.resources[i].max * (job.resources[i].max <= 5 ? 8 : 1.5)));
      // one potion before the loop, one in it (two before it where the loop is only the end of the fight)
      expect(looped.doc.steps.filter((s) => s.a === POTION).length).toBe(2);
    }, 60000);
  }
});
