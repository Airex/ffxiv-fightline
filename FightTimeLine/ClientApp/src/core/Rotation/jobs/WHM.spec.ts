import { loadRotationJob } from "./index";
import { RawJob, RotationJob } from "../model";
import { advance, buildConfig, newSim, PlacedStep, run, simulate, SimResult } from "../simulate";
import { exampleOf, rotationOf } from "../testing";
import data from "../data/WHM.json";

const A = {
  glare3: 25859, glare4: 37009, dia: 16532, holy3: 25860, misery: 16535, rapture: 16534, solace: 16531, assize: 3571,
  pom: 136, thinAir: 7430, cure3: 131, temperance: 16536, caress: 37011,
};

/** What the White Mage model says beyond potency, against the tooltips it was read from. */
describe("White Mage rotation data", () => {
  let job: RotationJob;
  const raw = data as RawJob;
  const tooltip = (id: number): string => raw.actions.find((a) => a.id === id).description;
  const status = (id: string) => job.statuses.find((s) => s.id === id);
  const resource = (id: string) => job.resources.find((r) => r.id === id).index;
  const play = (steps: number[]): SimResult => simulate(job, rotationOf(job, steps));
  const placed = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action?.id === id)[n];
  const gauge = (result: SimResult, id: string, time: number) => result.series[resource(id)].filter(([t]) => t <= time + 1e-6).pop()[1];
  /** The state a rotation leaves. */
  const after = (steps: number[]) => {
    const doc = rotationOf(job, steps);
    const sim = newSim(buildConfig(job, doc.settings));
    run(sim, doc);
    return sim.state;
  };
  const up = (state: ReturnType<typeof after>, id: string) => state.until[status(id).index] > state.now;

  beforeAll(async () => {
    job = await loadRotationJob("WHM");
  });

  it("deals the potency of its tooltips, with what they need and give", () => {
    expect(tooltip(A.glare3)).toContain("potency of 350");
    expect(tooltip(A.glare4)).toContain("Can only be executed while Sacred Sight is active");
    expect(tooltip(A.misery)).toContain("Can only be executed when the Blood Lily is in full bloom");
    expect(tooltip(A.holy3)).toContain("potency of 150 to all nearby enemies");
    expect(tooltip(A.assize)).toContain("potency of 400 to all nearby enemies");
    expect(tooltip(A.dia)).toContain("Unaspected damage over time");
    expect(tooltip(A.dia)).toContain("Potency: 85");
    expect(tooltip(A.dia)).toContain("Duration: 30s");
    const result = play([A.dia, A.glare3, A.glare3]);
    expect(result.errors).toBe(0);
    expect(placed(result, A.glare3).potency).toBe(350);
    expect(placed(result, A.dia).cast).toBe(0);
    expect(placed(result, A.glare3).cast).toBe(1.5);
    // on one enemy Holy III is no better than Glare III: it plays, for less
    expect(placed(play([A.holy3]), A.holy3).potency).toBe(150);
  });

  it("starts the fight with three Lilies and the Blood Lily in bloom, and gives a Lily every 20 s, never a fourth", () => {
    const start = play([A.glare3]);
    expect(gauge(start, "lily", 0)).toBe(3);
    expect(gauge(start, "bloodLily", 0)).toBe(3);
    // Afflatus Misery empties the Blood Lily, a Rapture takes a Lily and nourishes it by one
    const steps = [A.misery, A.rapture, ...Array(18).fill(A.glare3)];
    const result = play(steps);
    expect(result.errors).toBe(0);
    expect(gauge(result, "bloodLily", 2.6)).toBe(1);
    expect(gauge(result, "lily", 19.9)).toBe(2);
    expect(gauge(result, "lily", 20.1)).toBe(3);
    expect(gauge(result, "lily", 45)).toBe(3);
    expect(Math.max(...result.series[resource("lily")].map(([, v]) => v))).toBe(3);
    // and nothing is reported lost for the Lily that came to a full gauge
    expect(result.wasted[resource("lily")]).toBe(0);
  });

  it("costs a Lily for Afflatus Rapture and Solace, nourishes the Blood Lily, and spends it whole on Afflatus Misery", () => {
    for (const id of [A.rapture, A.solace]) {
      expect(tooltip(id)).toContain("Healing Gauge Cost: 1 Lily");
      expect(tooltip(id)).toContain("Nourishes the Blood Lily");
    }
    // Afflatus Misery with two Blood Lilies cannot be cast
    const two = play([A.misery, A.rapture, A.rapture, A.misery]);
    expect(placed(two, A.misery, 1).error).toEqual({ code: "resource", resource: resource("bloodLily"), amount: 3, has: 2 });
    // nor a Rapture with no Lily
    const none = play([A.misery, A.rapture, A.rapture, A.rapture, A.rapture]);
    expect(placed(none, A.rapture, 2).ok).toBe(true);
    expect(placed(none, A.rapture, 3).error).toEqual({ code: "resource", resource: resource("lily"), amount: 1, has: 0 });
    // a Rapture with the Blood Lily in bloom plays, and what it nourishes is lost
    const bloom = play([A.rapture]);
    expect(bloom.errors).toBe(0);
    expect(bloom.wasted[resource("bloodLily")]).toBe(1);
    expect(placed(bloom, A.rapture).wasted).toEqual([{ resource: resource("bloodLily"), amount: 1 }]);
    // three Raptures make it bloom again
    const again = play([A.misery, A.rapture, A.rapture, A.rapture, A.misery]);
    expect(again.errors).toBe(0);
    expect(placed(again, A.misery, 1).potency).toBe(1400);
  });

  it("grants three Glare IV with Presence of Mind, and hastes spells by 20% while it lasts", () => {
    expect(tooltip(A.pom)).toContain("Reduces spell cast time and recast time, and auto-attack delay by 20%");
    expect(tooltip(A.pom)).toContain("Grants 3 stacks of Sacred Sight");
    expect(status("presenceOfMind")).toMatchObject({ duration: 15, haste: 20 });
    expect(status("sacredSight")).toMatchObject({ duration: 30, stacks: 3 });
    const result = play([A.glare3, A.pom, A.glare3, A.glare4, A.glare4, A.glare4, A.glare4]);
    const hasted = placed(result, A.glare3, 1);
    expect(hasted.cast).toBeCloseTo(1.2, 2);
    expect(placed(result, A.glare4).at - hasted.at).toBeCloseTo(2.0, 2);
    [0, 1, 2].forEach((n) => expect(placed(result, A.glare4, n).ok).toBe(true));
    expect(placed(result, A.glare4, 3).error).toEqual({ code: "status", status: status("sacredSight").index, stacks: 0 });
    // and none without it
    expect(placed(play([A.glare4]), A.glare4).error.code).toBe("status");
  });

  it("casts the next spell that costs MP for nothing after Thin Air, and only that one spends it", () => {
    expect(tooltip(A.thinAir)).toContain("Next action is executed without MP cost");
    expect(job.byId.get(A.thinAir).charges).toBe(2);
    const free = play([A.glare3, A.thinAir, A.glare3]);
    const second = placed(free, A.glare3, 1);
    expect(gauge(free, "mp", second.at)).toBe(gauge(free, "mp", second.at - 0.01));
    expect(up(after([A.glare3, A.thinAir]), "thinAir")).toBe(true);
    expect(up(after([A.glare3, A.thinAir, A.glare3]), "thinAir")).toBe(false);
    // without it the same Glare III costs 400 MP
    const paid = play([A.glare3, A.glare3]);
    expect(gauge(paid, "mp", placed(paid, A.glare3, 1).at)).toBe(gauge(paid, "mp", placed(paid, A.glare3, 1).at - 0.01) - 400);
    // a Glare IV costs no MP: it leaves Thin Air for the Glare III after it
    const steps = [A.glare3, A.pom, A.glare4, A.thinAir, A.glare4];
    expect(up(after(steps), "thinAir")).toBe(true);
    const leftFor = play([...steps, A.glare3]);
    const last = placed(leftFor, A.glare3, 1);
    expect(leftFor.errors).toBe(0);
    expect(gauge(leftFor, "mp", last.at)).toBe(gauge(leftFor, "mp", last.at - 0.01));
    expect(up(after([...steps, A.glare3]), "thinAir")).toBe(false);
  });

  it("gives 500 MP with Assize, and counts the MP of a heal and no damage for it", () => {
    expect(tooltip(A.assize)).toContain("Restores 5% of maximum MP");
    // (Cure III's cast of 2 s leaves no room for an ability after it: Assize comes after the Glare III)
    const result = play([A.cure3, A.glare3, A.assize]);
    expect(result.errors).toBe(0);
    const assize = placed(result, A.assize);
    expect(gauge(result, "mp", assize.at) - gauge(result, "mp", assize.at - 0.01)).toBe(500);
    const cure = placed(result, A.cure3);
    expect(gauge(result, "mp", cure.at)).toBe(10000 - 1500);
    expect(cure.potency).toBe(0);
    expect(cure.damage).toBe(0);
    expect(result.events.some((e) => e.src === result.placed.indexOf(cure))).toBe(false);
  });

  it("puts Dia cast again in the place of what was left of it", () => {
    const doc = rotationOf(job, [A.dia, A.glare3, A.glare3, A.glare3, A.glare3, A.dia]);
    const sim = newSim(buildConfig(job, doc.settings), true);
    run(sim, doc);
    advance(sim, 60);
    const ticks = sim.log.events.filter((e) => e.kind === "dot");
    const first = sim.log.placed[0].at;
    const second = sim.log.placed[5].at;
    expect(second).toBeCloseTo(12.5, 6);
    // four ticks of the first before the second, then the second's ten
    expect(ticks.filter((e) => e.src === 0).map((e) => e.at)).toEqual([first + 1.5, first + 4.5, first + 7.5, first + 10.5]);
    expect(ticks.filter((e) => e.src === 5).length).toBe(10);
    expect(ticks.every((e) => e.potency === 85)).toBe(true);
    // the status on the target goes on from the second
    const span = sim.log.spans.filter((s) => s.status === status("dia").index);
    expect(span.length).toBe(1);
    expect(span[0].to).toBeCloseTo(second + 30, 6);
  });

  it("lets Divine Caress come only after Temperance", () => {
    expect(tooltip(A.temperance)).toContain("Grants Divine Grace");
    expect(tooltip(A.caress)).toContain("Can only be executed while Divine Grace is active");
    expect(placed(play([A.glare3, A.caress]), A.caress).error).toEqual({ code: "status", status: status("divineGrace").index, stacks: 0 });
    const result = play([A.glare3, A.temperance, A.glare3, A.caress]);
    expect(result.errors).toBe(0);
    expect(up(after([A.glare3, A.temperance, A.glare3, A.caress]), "divineGrace")).toBe(false);
  });

  it("spends the three Lilies of the pull and both Blood Lilies in the Double Misery opener", () => {
    const opener = job.def.openers.findIndex((o) => o.name === "Double Misery Opener");
    const result = simulate(job, exampleOf(job, opener));
    expect(result.errors).toBe(0);
    const third = placed(result, A.rapture, 2);
    const misery = placed(result, A.misery, 1);
    // no Lily left after the third Rapture, and none until the clock's Lily at 20 s
    expect(third.at).toBeLessThan(20);
    expect(gauge(result, "lily", third.at)).toBe(0);
    expect(gauge(result, "lily", 19.99)).toBe(0);
    // no Blood Lily left after the second Afflatus Misery
    expect(misery.potency).toBe(1400);
    expect(gauge(result, "bloodLily", misery.at)).toBe(0);
    expect(gauge(result, "bloodLily", result.end)).toBe(0);
  });
});
