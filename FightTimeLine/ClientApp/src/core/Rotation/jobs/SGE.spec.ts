import { loadRotationJob } from "./index";
import { emptyRotation, RawJob, RotationDoc, RotationJob } from "../model";
import { fill } from "../optimize";
import { advance, buildConfig, newSim, PlacedStep, run, simulate, SimResult } from "../simulate";
import { rotationOf } from "../testing";
import data from "../data/SGE.json";

const A = {
  eukrasia: 24290, dosis3: 24312, eDosis3: 24314, phlegma3: 24313, dyskrasia2: 24315, psyche: 37033, druochole: 24296,
  toxikon2: 24316, pneuma: 24318, eDyskrasia: 37032, eDiagnosis: 24291, ePrognosis2: 37034, diagnosis: 24284, prognosis: 24286,
  kerachole: 24298, ixochole: 24299, taurochole: 24303, rhizomata: 24309, soteria: 24294, zoe: 24300,
};

/** What the Sage model says beyond potency, against the tooltips it was read from. */
describe("Sage rotation data", () => {
  let job: RotationJob;
  const raw = data as RawJob;
  const tooltip = (id: number): string => raw.actions.find((a) => a.id === id).description;
  const status = (id: string) => job.statuses.find((s) => s.id === id);
  const resource = (id: string) => job.resources.find((r) => r.id === id).index;
  /** A rotation of these steps, at a spell speed of its own when given. */
  const docOf = (steps: number[], speed?: number): RotationDoc => {
    const doc = rotationOf(job, steps);
    return speed === undefined ? doc : { ...doc, settings: { ...doc.settings, stats: { ...doc.settings.stats, speed } } };
  };
  const play = (steps: number[], speed?: number): SimResult => simulate(job, docOf(steps, speed));
  const placed = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action?.id === id)[n];
  const gauge = (result: SimResult, id: string, time: number) => result.series[resource(id)].filter(([t]) => t <= time + 1e-6).pop()[1];
  /** What a step changed a gauge by. */
  const change = (result: SimResult, id: string, step: PlacedStep) => gauge(result, id, step.at) - gauge(result, id, step.at - 0.01);
  /** The state a rotation leaves. */
  const after = (steps: number[]) => {
    const doc = rotationOf(job, steps);
    const sim = newSim(buildConfig(job, doc.settings));
    run(sim, doc);
    return sim.state;
  };
  const up = (state: ReturnType<typeof after>, id: string) => state.until[status(id).index] > state.now;
  /** A rotation played, then time let pass to `until`: every tick of what it put on the target is in. */
  const ticked = (steps: number[], until: number) => {
    const doc = rotationOf(job, steps);
    const sim = newSim(buildConfig(job, doc.settings), true);
    run(sim, doc);
    advance(sim, until);
    return sim.log;
  };
  const FAST = 2000;

  beforeAll(async () => {
    job = await loadRotationJob("SGE");
  });

  it("deals the potency of its tooltips", () => {
    expect(tooltip(A.dosis3)).toContain("potency of 380");
    expect(tooltip(A.phlegma3)).toContain("potency of 690 for the first enemy, and 50% less for all remaining enemies");
    expect(tooltip(A.psyche)).toContain("potency of 690 for the first enemy, and 50% less for all remaining enemies");
    expect(tooltip(A.dyskrasia2)).toContain("potency of 170 to all nearby enemies");
    expect(tooltip(A.eDosis3)).toContain("Potency: 90");
    expect(tooltip(A.eDosis3)).toContain("Duration: 30s");
    expect(tooltip(A.eDyskrasia)).toContain("Potency: 40");
    expect(tooltip(A.eDyskrasia)).toContain("Duration: 30s");
    const result = play([A.dosis3, A.phlegma3, A.psyche]);
    expect(result.errors).toBe(0);
    expect(placed(result, A.dosis3).potency).toBe(380);
    expect(placed(result, A.dosis3).cast).toBe(1.5);
    expect(placed(result, A.phlegma3).potency).toBe(690);
    expect(placed(result, A.phlegma3).cast).toBe(0);
    expect(placed(result, A.psyche).potency).toBe(690);
    // on one enemy Dyskrasia II is no better than Dosis III: it plays, for less
    expect(placed(play([A.dyskrasia2]), A.dyskrasia2).potency).toBe(170);
    // the recasts traits changed
    expect(job.byId.get(A.soteria).recast).toBe(60);
    expect(job.byId.get(A.zoe).recast).toBe(90);
  });

  it("takes 1 s for Eukrasia and 1.5 s for the Eukrasian Dosis III after it, 2.5 s for one alone, whatever the spell speed", () => {
    expect(tooltip(A.eukrasia)).toContain("Dosis III is upgraded to Eukrasian Dosis III");
    expect(tooltip(A.eukrasia)).toContain("Upon execution, the recast timer for this action will be applied to all other weaponskills and magic actions");
    for (const speed of [undefined, FAST]) {
      // Eukrasia, then the spell under it
      const pressed = play([A.eukrasia, A.eDosis3, A.dosis3], speed);
      expect(pressed.errors).toBe(0);
      expect(pressed.placed.map((p) => p.at)).toEqual([0, 1, 2.5]);
      expect(placed(pressed, A.eDosis3).cast).toBe(0);
      // the spell alone holds its Eukrasia: 2.5 s, and it lands after the first second
      const alone = play([A.eDosis3, A.dosis3], speed);
      expect(alone.errors).toBe(0);
      expect(alone.placed.map((p) => p.at)).toEqual([0, 2.5]);
      expect(placed(alone, A.eDosis3).cast).toBe(1);
    }
    // Dosis III's own cast and global cooldown get shorter with spell speed
    const slow = play([A.dosis3, A.dosis3]);
    const fast = play([A.dosis3, A.dosis3], FAST);
    expect(placed(fast, A.dosis3).cast).toBeLessThan(placed(slow, A.dosis3).cast);
    expect(placed(fast, A.dosis3, 1).at).toBeLessThan(placed(slow, A.dosis3, 1).at);
  });

  it("shows no Dosis III while Eukrasia is up, and leaves Eukrasia up through Toxikon II and Phlegma III", () => {
    expect(tooltip(A.eDosis3)).toContain("Can only be executed while under the effect of Eukrasia");
    expect(tooltip(A.eDyskrasia)).toContain("Can only be executed while under the effect of Eukrasia");
    const eukrasia = status("eukrasia").index;
    for (const id of [A.dosis3, A.dyskrasia2, A.diagnosis, A.prognosis]) {
      expect(placed(play([A.eukrasia, id]), id).error, `${id}`).toEqual({ code: "status", status: eukrasia, stacks: 0, not: true });
    }
    // Toxikon II and Phlegma III leave it; the Eukrasian Dosis III after them spends it, in 1.5 s
    expect(up(after([A.eukrasia, A.toxikon2, A.phlegma3]), "eukrasia")).toBe(true);
    const result = play([A.eukrasia, A.toxikon2, A.phlegma3, A.eDosis3, A.dosis3]);
    expect(result.errors).toBe(0);
    expect(placed(result, A.dosis3).at - placed(result, A.eDosis3).at).toBe(1.5);
    expect(up(after([A.eukrasia, A.toxikon2, A.phlegma3, A.eDosis3]), "eukrasia")).toBe(false);
  });

  it("deals no hit with Eukrasian Dosis III, ticks ten times, and puts it cast again in the place of what was left of it", () => {
    expect(tooltip(A.eDosis3)).toContain("Deals unaspected damage over time");
    expect(job.byId.get(A.eDosis3).potency).toBe(0);
    const log = ticked([A.eDosis3, A.dosis3, A.dosis3, A.dosis3, A.dosis3, A.eDosis3], 60);
    expect(log.events.some((e) => e.kind !== "dot" && e.src === 0)).toBe(false);
    const ticks = log.events.filter((e) => e.kind === "dot");
    const second = log.placed[5].at;
    expect(second).toBeCloseTo(12.5, 6);
    // four ticks of the first before the second, then the second's ten
    expect(ticks.filter((e) => e.src === 0).map((e) => e.at)).toEqual([1.5, 4.5, 7.5, 10.5]);
    expect(ticks.filter((e) => e.src === 5).length).toBe(10);
    expect(ticks.every((e) => e.potency === 90)).toBe(true);
    // the status on the target goes on from the second
    const span = log.spans.filter((s) => s.status === status("eukrasianDosis").index);
    expect(span.length).toBe(1);
    expect(span[0].to).toBeCloseTo(second + 30, 6);
  });

  it("ends Eukrasian Dosis III and its status with Eukrasian Dyskrasia, and the other way round", () => {
    expect(tooltip(A.eDosis3)).toContain("Effect cannot be stacked with Eukrasian Dyskrasia");
    expect(tooltip(A.eDyskrasia)).toContain("Effect cannot be stacked with Eukrasian Dosis III");
    const pairs: [number, string, number, string, number][] = [
      [A.eDosis3, "eukrasianDosis", A.eDyskrasia, "eukrasianDyskrasia", 40],
      [A.eDyskrasia, "eukrasianDyskrasia", A.eDosis3, "eukrasianDosis", 90],
    ];
    for (const [first, firstStatus, then, thenStatus, potency] of pairs) {
      const log = ticked([first, A.dosis3, then, A.dosis3], 60);
      expect(log.placed.every((p) => p.ok)).toBe(true);
      const at = log.placed[2].at;
      expect(at).toBeCloseTo(5, 6);
      // two ticks of the first, none after the second is put on
      expect(log.events.filter((e) => e.kind === "dot" && e.src === 0).map((e) => e.at)).toEqual([1.5, 4.5]);
      expect(log.events.filter((e) => e.kind === "dot" && e.src === 2).map((e) => e.potency)).toEqual(Array(10).fill(potency));
      // the first one's status ends then, the second one's lasts its 30 s
      const ended = log.spans.filter((s) => s.status === status(firstStatus).index);
      expect(ended.length).toBe(1);
      expect(ended[0].to).toBeCloseTo(at, 6);
      expect(log.spans.find((s) => s.status === status(thenStatus).index).to).toBeCloseTo(at + 30, 6);
    }
  });

  it("starts with three Addersgall and three Addersting, gives an Addersgall every 20 s and never a fourth", () => {
    for (const id of [A.druochole, A.kerachole, A.ixochole, A.taurochole]) {
      expect(tooltip(id)).toContain("Addersgall Cost: 1");
      expect(tooltip(id)).toContain("Restores 7% of maximum MP");
    }
    expect(tooltip(A.rhizomata)).toContain("Grants 1 stack of Addersgall");
    expect(tooltip(A.toxikon2)).toContain("Addersting Cost: 1");
    const start = play([A.dosis3]);
    expect(gauge(start, "addersgall", 0)).toBe(3);
    expect(gauge(start, "addersting", 0)).toBe(3);
    // the three of the pull spent (two abilities after an instant spell), the fourth fails
    const spent = play([A.phlegma3, A.druochole, A.druochole, A.phlegma3, A.druochole, A.druochole, ...Array(32).fill(A.dosis3)]);
    [0, 1, 2].forEach((n) => expect(placed(spent, A.druochole, n).ok).toBe(true));
    expect(placed(spent, A.druochole, 3).error).toEqual({ code: "resource", resource: resource("addersgall"), amount: 1, has: 0 });
    expect(gauge(spent, "addersgall", 19.9)).toBe(0);
    expect(gauge(spent, "addersgall", 20.1)).toBe(1);
    expect(gauge(spent, "addersgall", 40.1)).toBe(2);
    expect(gauge(spent, "addersgall", 60.1)).toBe(3);
    expect(gauge(spent, "addersgall", spent.end)).toBe(3);
    expect(Math.max(...spent.series[resource("addersgall")].map(([, v]) => v))).toBe(3);
    // and nothing is reported lost for the Addersgall that came to a full gauge
    expect(spent.wasted[resource("addersgall")]).toBe(0);
    // Rhizomata gives one back
    const given = play([A.phlegma3, A.druochole, A.druochole, A.phlegma3, A.druochole, A.rhizomata]);
    expect(given.errors).toBe(0);
    expect(gauge(given, "addersgall", given.end)).toBe(1);
    // a fourth Toxikon II fails: nothing gives Addersting back
    const toxikons = play([A.toxikon2, A.toxikon2, A.toxikon2, A.toxikon2]);
    [0, 1, 2].forEach((n) => expect(placed(toxikons, A.toxikon2, n).ok).toBe(true));
    expect(placed(toxikons, A.toxikon2, 3).error).toEqual({ code: "resource", resource: resource("addersting"), amount: 1, has: 0 });
  });

  it("restores 700 MP with Druochole", () => {
    // (Pneuma's 700 MP first, for room; its cast of 1.5 s leaves room for one ability)
    const result = play([A.pneuma, A.druochole]);
    expect(result.errors).toBe(0);
    expect(gauge(result, "mp", 0)).toBe(9300);
    expect(change(result, "mp", placed(result, A.druochole))).toBe(700);
    expect(gauge(result, "mp", result.end)).toBe(10000);
  });

  it("has two charges of Phlegma III, and one back after 40 s whatever the spell speed", () => {
    expect(tooltip(A.phlegma3)).toContain("Maximum Charges: 2");
    expect(tooltip(A.phlegma3)).toContain("Recast timer cannot be affected by status effects or gear attributes");
    expect(job.byId.get(A.phlegma3)).toMatchObject({ charges: 2, recast: 40 });
    for (const speed of [undefined, FAST]) {
      const result = play([A.phlegma3, A.phlegma3, A.phlegma3], speed);
      [0, 1].forEach((n) => expect(placed(result, A.phlegma3, n).ok).toBe(true));
      const third = placed(result, A.phlegma3, 2);
      expect(third.error.code).toBe("notReady");
      // ready again 40 s after the first was used
      expect(third.at + (third.error as { wait: number }).wait).toBeCloseTo(40, 6);
    }
  });

  it("costs the MP of the Eukrasian spells as the game data has it", () => {
    const mp: [number, number][] = [[A.eDosis3, 400], [A.eDyskrasia, 400], [A.eDiagnosis, 800], [A.ePrognosis2, 800]];
    for (const [id, cost] of mp) {
      expect(raw.actions.find((a) => a.id === id).mp, `${id}`).toBe(cost);
      const result = play([id]);
      expect(result.errors).toBe(0);
      expect(gauge(result, "mp", 0), `${id}`).toBe(10000 - cost);
    }
  });

  it("plays Toxikon II and Pneuma for their potency, and Fill never writes them", () => {
    expect(tooltip(A.toxikon2)).toContain("potency of 380 for the first enemy, and 50% less for all remaining enemies");
    expect(tooltip(A.pneuma)).toContain("potency of 380 for the first enemy, and 40% less for all remaining enemies");
    expect(tooltip(A.pneuma)).toContain("Recast timer cannot be affected by status effects or gear attributes");
    const result = play([A.toxikon2, A.pneuma]);
    expect(result.errors).toBe(0);
    expect(placed(result, A.toxikon2).potency).toBe(380);
    expect(placed(result, A.toxikon2).cast).toBe(0);
    expect(placed(result, A.pneuma).potency).toBe(380);
    expect(placed(result, A.pneuma).cast).toBe(1.5);
    expect(job.byId.get(A.pneuma)).toMatchObject({ recast: 120 });
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    const looped = fill(job, opener.doc, { part: "loop", length: 120 });
    expect(looped.doc.steps.some((s) => s.a === A.toxikon2 || s.a === A.pneuma)).toBe(false);
  }, 60000);
});
