import { loadRotationJob } from "./index";
import { expectedHitFactor } from "../formulas";
import { emptyRotation, RawJob, RotationJob } from "../model";
import { fill } from "../optimize";
import { ownBuffs, partyBuffsFor } from "../partyBuffs";
import { advance, buildConfig, newSim, PlacedStep, run, simulate, SimResult } from "../simulate";
import { rotationOf } from "../testing";
import data from "../data/SCH.json";

const A = {
  broil4: 25865, biolysis: 16540, artOfWar2: 25866, ruin2: 17870, energyDrain: 167, aetherflow: 166, dissipation: 3587,
  chain: 7436, baneful: 37012, lustrate: 189, sacredSoil: 188, indomitability: 3583, excogitation: 7434, recitation: 16542,
  aetherpact: 7437, adloquium: 185, manifestation: 37015, concitation: 37013, accession: 37016, seraphism: 37014,
  resurrection: 173, deployment: 3585, consolation: 16546, seraph: 16545,
};

/** What the Scholar model says beyond potency, against the tooltips it was read from. */
describe("Scholar rotation data", () => {
  let job: RotationJob;
  const raw = data as RawJob;
  const tooltip = (id: number): string => raw.actions.find((a) => a.id === id).description;
  const status = (id: string) => job.statuses.find((s) => s.id === id);
  const resource = (id: string) => job.resources.find((r) => r.id === id).index;
  const play = (steps: number[]): SimResult => simulate(job, rotationOf(job, steps));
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

  beforeAll(async () => {
    job = await loadRotationJob("SCH");
  });

  it("deals the potency of its tooltips", () => {
    expect(tooltip(A.broil4)).toContain("potency of 320");
    expect(tooltip(A.artOfWar2)).toContain("potency of 180 to all nearby enemies");
    expect(tooltip(A.energyDrain)).toContain("potency of 100");
    expect(tooltip(A.biolysis)).toContain("Potency: 85");
    expect(tooltip(A.biolysis)).toContain("Duration: 30s");
    expect(tooltip(A.baneful)).toContain("Potency: 140");
    expect(tooltip(A.baneful)).toContain("Duration: 15s");
    const result = play([A.broil4, A.broil4]);
    expect(result.errors).toBe(0);
    expect(placed(result, A.broil4).potency).toBe(320);
    expect(placed(result, A.broil4).cast).toBe(1.5);
    // on one enemy Art of War II is no better than Broil IV: it plays, for less
    expect(placed(play([A.artOfWar2]), A.artOfWar2).potency).toBe(180);
    // the recasts traits changed, and Consolation's two charges
    expect(job.byId.get(A.recitation).recast).toBe(60);
    expect(job.byId.get(A.deployment).recast).toBe(90);
    expect(job.byId.get(A.consolation)).toMatchObject({ charges: 2, recast: 30 });
  });

  it("gives three Aetherflow and 2,000 MP with Aetherflow, in a fight only", () => {
    expect(tooltip(A.aetherflow)).toContain("Restores 20% of maximum MP");
    expect(tooltip(A.aetherflow)).toContain("Aetherflow III");
    expect(tooltip(A.aetherflow)).toContain("Can only be executed while in combat");
    // not before the pull
    const early = simulate(job, { ...rotationOf(job, [A.broil4]), prepull: [{ a: A.aetherflow, at: -1 }] });
    expect(placed(early, A.aetherflow).error).toEqual({ code: "combat" });
    // (two Resurrections first, for room in the MP)
    const result = play([A.resurrection, A.resurrection, A.broil4, A.aetherflow]);
    expect(result.errors).toBe(0);
    const flow = placed(result, A.aetherflow);
    expect(gauge(result, "aetherflow", flow.at)).toBe(3);
    expect(change(result, "mp", flow)).toBe(2000);
  });

  it("costs one Aetherflow for Energy Drain, fills the Faerie Gauge by 10 with it, and fails with none", () => {
    for (const id of [A.energyDrain, A.lustrate, A.sacredSoil, A.indomitability, A.excogitation]) {
      expect(tooltip(id)).toContain("Aetherflow Gauge Cost: 1");
      expect(tooltip(id)).toContain("Increases Faerie Gauge by 10");
    }
    const none = play([A.broil4, A.energyDrain]);
    expect(placed(none, A.energyDrain).error).toEqual({ code: "resource", resource: resource("aetherflow"), amount: 1, has: 0 });
    // (a Broil IV's cast leaves room for one ability after it)
    const result = play([A.broil4, A.aetherflow, A.broil4, A.energyDrain, A.broil4, A.energyDrain, A.broil4, A.energyDrain, A.broil4, A.energyDrain]);
    [0, 1, 2].forEach((n) => expect(placed(result, A.energyDrain, n).ok).toBe(true));
    expect(placed(result, A.energyDrain, 3).error).toEqual({ code: "resource", resource: resource("aetherflow"), amount: 1, has: 0 });
    expect(gauge(result, "faerie", result.end)).toBe(30);
    expect(gauge(result, "aetherflow", result.end)).toBe(0);
  });

  it("costs 10 of the Faerie Gauge for Aetherpact", () => {
    expect(tooltip(A.aetherpact)).toContain("Faerie Gauge Cost: 10");
    expect(placed(play([A.broil4, A.aetherpact]), A.aetherpact).error).toEqual({ code: "resource", resource: resource("faerie"), amount: 10, has: 0 });
    const result = play([A.broil4, A.aetherflow, A.broil4, A.energyDrain, A.broil4, A.aetherpact]);
    expect(result.errors).toBe(0);
    expect(gauge(result, "faerie", result.end)).toBe(0);
  });

  it("gives three Aetherflow with Dissipation, and lets Dissipation and Seraphism shut each other out", () => {
    expect(tooltip(A.dissipation)).toContain("granting you a full Aetherflow stack");
    expect(tooltip(A.dissipation)).toContain("you are in combat");
    expect(tooltip(A.seraphism)).toContain("Effect cannot be stacked with Dissipation");
    const result = play([A.broil4, A.dissipation]);
    expect(result.errors).toBe(0);
    expect(gauge(result, "aetherflow", result.end)).toBe(3);
    expect(up(after([A.broil4, A.dissipation]), "dissipation")).toBe(true);
    expect(placed(play([A.broil4, A.dissipation, A.broil4, A.seraphism]), A.seraphism).error).toEqual({ code: "status", status: status("dissipation").index, stacks: 0, not: true });
    expect(placed(play([A.broil4, A.seraphism, A.broil4, A.dissipation]), A.dissipation).error).toEqual({ code: "status", status: status("seraphism").index, stacks: 0, not: true });
  });

  it("raises a Broil IV by ten points of critical hit for 20 s with Chain Stratagem, the party's own buff", () => {
    expect(tooltip(A.chain)).toContain("Increases rate at which target takes critical hits by 10%");
    expect(tooltip(A.chain)).toContain("Duration: 20s");
    expect(status("chainStratagem")).toMatchObject({ duration: 20, critical: 0.1, party: "SCH.chain" });
    const result = play([A.broil4, A.chain, ...Array(10).fill(A.broil4)]);
    expect(result.errors).toBe(0);
    const scale = result.cfg.scale;
    const chain = placed(result, A.chain);
    expect(placed(result, A.broil4, 0).factor).toBeCloseTo(1, 6);
    expect(placed(result, A.broil4, 1).factor).toBeCloseTo(expectedHitFactor(scale, 0.1) / expectedHitFactor(scale), 6);
    // over after its 20 s
    const late = result.placed.filter((p) => p.action?.id === A.broil4 && p.at > chain.at + 20);
    expect(late.length).toBeGreaterThan(0);
    late.forEach((p) => expect(p.factor).toBeCloseTo(1, 6));
    // the catalogue's Chain Stratagem is not offered to a Scholar, which gives its own
    expect(ownBuffs(job)).toEqual(["SCH.chain"]);
    expect(partyBuffsFor(job).some((b) => b.key === "SCH.chain")).toBe(false);
    expect(partyBuffsFor(undefined).some((b) => b.key === "SCH.chain")).toBe(true);
  });

  it("lets Baneful Impaction come only after Chain Stratagem's Impact Imminent, spends it, and ticks five times", () => {
    expect(tooltip(A.chain)).toContain("Grants Impact Imminent");
    expect(tooltip(A.baneful)).toContain("Can only be executed while under the effect of Impact Imminent");
    expect(placed(play([A.broil4, A.baneful]), A.baneful).error).toEqual({ code: "status", status: status("impactImminent").index, stacks: 0 });
    const twice = play([A.broil4, A.chain, A.broil4, A.baneful, A.broil4, A.baneful]);
    expect(placed(twice, A.baneful, 0).ok).toBe(true);
    expect(placed(twice, A.baneful, 1).error).toEqual({ code: "status", status: status("impactImminent").index, stacks: 0 });
    const doc = rotationOf(job, [A.broil4, A.chain, A.broil4, A.baneful, A.broil4]);
    const sim = newSim(buildConfig(job, doc.settings), true);
    run(sim, doc);
    advance(sim, 40);
    const src = sim.log.placed.findIndex((p) => p.action?.id === A.baneful);
    const ticks = sim.log.events.filter((e) => e.kind === "dot" && e.src === src);
    expect(ticks.length).toBe(5);
    expect(ticks.every((e) => e.potency === 140)).toBe(true);
    // and no hit of its own
    expect(sim.log.events.some((e) => e.kind !== "dot" && e.src === src)).toBe(false);
  });

  it("deals no hit with Biolysis, ticks ten times, and puts Biolysis cast again in the place of what was left of it", () => {
    expect(tooltip(A.biolysis)).toContain("Deals unaspected damage over time");
    const doc = rotationOf(job, [A.biolysis, A.broil4, A.broil4, A.broil4, A.broil4, A.biolysis]);
    const sim = newSim(buildConfig(job, doc.settings), true);
    run(sim, doc);
    advance(sim, 60);
    expect(job.byId.get(A.biolysis).potency).toBe(0);
    expect(sim.log.placed[0].cast).toBe(0);
    expect(sim.log.events.some((e) => e.kind !== "dot" && e.src === 0)).toBe(false);
    const ticks = sim.log.events.filter((e) => e.kind === "dot");
    const first = sim.log.placed[0].at;
    const second = sim.log.placed[5].at;
    expect(second).toBeCloseTo(12.5, 6);
    // four ticks of the first before the second, then the second's ten
    expect(ticks.filter((e) => e.src === 0).map((e) => e.at)).toEqual([first + 1.5, first + 4.5, first + 7.5, first + 10.5]);
    expect(ticks.filter((e) => e.src === 5).length).toBe(10);
    expect(ticks.every((e) => e.potency === 85)).toBe(true);
    // the status on the target goes on from the second
    const span = sim.log.spans.filter((s) => s.status === status("biolysis").index);
    expect(span.length).toBe(1);
    expect(span[0].to).toBeCloseTo(second + 30, 6);
  });

  it("makes an Indomitability cost no Aetherflow and an Adloquium no MP with Recitation, which each spends", () => {
    expect(tooltip(A.recitation)).toContain("Allows the execution of Adloquium, Concitation, Indomitability, or Excogitation without consuming resources");
    // without Recitation and with no Aetherflow, Indomitability cannot be used
    expect(placed(play([A.broil4, A.indomitability]), A.indomitability).error).toEqual({ code: "resource", resource: resource("aetherflow"), amount: 1, has: 0 });
    const free = play([A.broil4, A.recitation, A.broil4, A.indomitability]);
    expect(free.errors).toBe(0);
    expect(up(after([A.broil4, A.recitation]), "recitation")).toBe(true);
    expect(up(after([A.broil4, A.recitation, A.broil4, A.indomitability]), "recitation")).toBe(false);
    expect(gauge(free, "aetherflow", free.end)).toBe(0);
    // an Adloquium for nothing, and the next one for its 900 MP
    const recited = play([A.broil4, A.recitation, A.adloquium, A.adloquium]);
    expect(recited.errors).toBe(0);
    expect(change(recited, "mp", placed(recited, A.adloquium, 0))).toBe(0);
    expect(change(recited, "mp", placed(recited, A.adloquium, 1))).toBe(-900);
    expect(up(after([A.broil4, A.recitation, A.adloquium]), "recitation")).toBe(false);
  });

  it("plays Manifestation and Accession for a step that names Adloquium or Concitation under Seraphism", () => {
    expect(tooltip(A.seraphism)).toContain("Changes Adloquium to Manifestation and Concitation to Accession");
    expect(tooltip(A.manifestation)).toContain("Can only be executed while under the effect of Seraphism");
    const result = play([A.broil4, A.seraphism, A.adloquium, A.concitation, A.adloquium]);
    expect(result.errors).toBe(0);
    expect(result.placed.slice(2).map((p) => p.action.id)).toEqual([A.manifestation, A.accession, A.manifestation]);
    // and Adloquium again once it is over
    const later = play([A.broil4, A.seraphism, ...Array(9).fill(A.broil4), A.adloquium]);
    expect(later.placed[later.placed.length - 1].action.id).toBe(A.adloquium);
  });

  it("plays Ruin II for its potency, and Fill never writes it", () => {
    expect(tooltip(A.ruin2)).toContain("potency of 220");
    const result = play([A.broil4, A.ruin2]);
    expect(result.errors).toBe(0);
    expect(placed(result, A.ruin2).potency).toBe(220);
    expect(placed(result, A.ruin2).cast).toBe(0);
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    const looped = fill(job, opener.doc, { part: "loop", length: 120 });
    expect(looped.doc.steps.some((s) => s.a === A.ruin2)).toBe(false);
  }, 60000);
});
