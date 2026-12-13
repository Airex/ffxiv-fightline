import { loadRotationJob } from "./index";
import { RawJob, RotationJob } from "../model";
import { PlacedStep, simulate, SimResult } from "../simulate";
import { rotationOf } from "../testing";
import data from "../data/WAR.json";

const A = {
  heavy: 31, maim: 37, path: 42, eye: 45, fell: 3549, chaos: 16465, rend: 25753, ruination: 36925, release: 7389, infuriate: 52,
  upheaval: 7387, onslaught: 7386, wrath: 36924,
};

describe("Warrior rotation data", () => {
  let job: RotationJob;
  const tooltip = (id: number) => (data as RawJob).actions.find((a) => a.id === id).description;
  const play = (steps: number[], fight = 600): SimResult => {
    const doc = rotationOf(job, steps);
    doc.settings.fight = fight;
    return simulate(job, doc);
  };
  const at = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action.id === id)[n];
  const gauge = (result: SimResult, time: number) => result.series[0].filter(([t]) => t <= time + 1e-6).pop()[1];

  beforeAll(async () => {
    job = await loadRotationJob("WAR");
  });

  it("says in its tooltips what the model says", () => {
    expect(tooltip(A.eye)).toContain("Grants Surging Tempest, increasing damage dealt by 10%");
    expect(tooltip(A.eye)).toContain("to a maximum of 60s");
    expect(tooltip(A.maim)).toContain("Increases Beast Gauge by 10");
    expect(tooltip(A.path)).toContain("Increases Beast Gauge by 20");
    expect(tooltip(A.infuriate)).toContain("Increases Beast Gauge by 50");
    expect(tooltip(A.infuriate)).toContain("Grants Nascent Chaos");
    expect(tooltip(A.release)).toContain("Grants 3 stacks of Inner Release");
    expect(tooltip(A.release)).toContain("without cost and guaranteeing they are critical and direct hits");
    expect(tooltip(A.chaos)).toContain("Reduces the recast time of Infuriate by 5 seconds");
    expect(tooltip(A.rend)).toContain("Grants Primal Ruination Ready");
    expect(job.byId.get(A.infuriate).charges).toBe(2);
    expect(job.byId.get(A.onslaught).charges).toBe(3);
  });

  it("fills the Beast Gauge with the combo and spends it on Fell Cleave", () => {
    const result = play([A.heavy, A.maim, A.path, A.heavy, A.maim, A.eye, A.fell, A.fell]);
    expect(gauge(result, 13)).toBe(50);
    expect(at(result, A.fell, 0).ok).toBe(true);
    expect(at(result, A.fell, 1).error).toEqual({ code: "resource", resource: 0, amount: 50, has: 0 });
    // Storm's Eye puts Surging Tempest up: what follows deals a tenth more
    expect(at(result, A.fell, 0).factor).toBeCloseTo(1.1, 6);
    expect(at(result, A.eye).factor).toBeCloseTo(1, 6);
    // from its first use on it never dropped
    expect(result.down).toEqual([{ status: 0, seconds: 0 }]);
  });

  it("makes Fell Cleave free and a sure critical direct hit on an Inner Release stack", () => {
    const result = play([A.heavy, A.release, A.fell, A.fell, A.fell, A.fell]);
    const scale = result.cfg.scale;
    const sure = (scale.criticalMultiplier * 1.25 * scale.sureDirect) / result.cfg.baseHit;
    expect(at(result, A.fell, 0).factor).toBeCloseTo(sure, 6);
    expect(sure).toBeGreaterThan(1.6);
    expect(gauge(result, 8)).toBe(0);
    // three stacks: the fourth has to be paid
    expect(result.placed.map((p) => p.ok)).toEqual([true, true, true, true, true, false]);
  });

  it("turns three Fell Cleaves under Inner Release into Primal Wrath", () => {
    const result = play([A.heavy, A.release, A.fell, A.fell, A.wrath, A.fell, A.wrath]);
    expect(at(result, A.wrath, 0).error.code).toBe("status");
    expect(at(result, A.wrath, 1).ok).toBe(true);
    expect(at(result, A.wrath, 1).potency).toBe(700);
  });

  it("follows Inner Release with Primal Rend and Primal Ruination", () => {
    const result = play([A.heavy, A.release, A.rend, A.ruination, A.ruination]);
    expect(result.placed.map((p) => p.ok)).toEqual([true, true, true, true, false]);
    expect(at(result, A.rend).potency).toBe(720);
    expect(at(result, A.ruination).potency).toBe(800);
    expect(play([A.heavy, A.rend]).placed[1].error.code).toBe("status");
  });

  it("swaps Fell Cleave for Inner Chaos while Nascent Chaos is up", () => {
    const result = play([A.heavy, A.infuriate, A.fell, A.chaos, A.chaos]);
    expect(at(result, A.fell).error).toEqual({ code: "status", status: 1, stacks: 0, not: true });
    expect(at(result, A.chaos, 0).ok).toBe(true);
    expect(at(result, A.chaos, 0).potency).toBe(700);
    expect(at(result, A.chaos, 1).error.code).toBe("status");
  });

  it("shortens Infuriate's recast with each Fell Cleave and Inner Chaos", () => {
    // two charges, 60 s each: a third use right away needs 60 s less the 5 s of each weaponskill
    const steps = [A.heavy, A.infuriate, A.chaos, A.infuriate, A.chaos, A.release, A.fell, A.fell, A.fell, A.infuriate];
    const result = play(steps);
    const third = at(result, A.infuriate, 2);
    expect(third.error.code).toBe("notReady");
    // used at 0.65 s, back at 60.65 s; five weaponskills take 25 s off; it is pressed at 13.15 s
    expect((third.error as { wait: number }).wait).toBeCloseTo(60.65 - 25 - 13.15, 2);
  });

  it("makes Surging Tempest last longer with Inner Release, only when it is up", () => {
    const longer = play([A.heavy, A.maim, A.eye, A.release, A.heavy, A.maim, A.path, A.heavy, A.maim, A.path, A.heavy, A.maim, A.path, A.heavy, A.maim, A.path, A.heavy, A.maim, A.path, A.heavy, A.maim]);
    // 30 s from Storm's Eye at 5 s, and 10 s more: to 45 s
    expect(longer.spans.find((s) => s.status === 0).to).toBeCloseTo(45, 6);
    const down = play([A.heavy, A.release, A.maim]);
    expect(down.spans.some((s) => s.status === 0)).toBe(false);
  });
});
