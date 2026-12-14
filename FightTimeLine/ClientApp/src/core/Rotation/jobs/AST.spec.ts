import { loadRotationJob } from "./index";
import { emptyRotation, RawJob, RotationJob } from "../model";
import { fill } from "../optimize";
import { ownBuffs, partyBuffsFor } from "../partyBuffs";
import { advance, buildConfig, newSim, PlacedStep, run, simulate, SimResult } from "../simulate";
import { rotationOf } from "../testing";
import data from "../data/AST.json";

const A = {
  fallMalefic: 25871, combust3: 16554, gravity2: 25872, macrocosmos: 25874, microcosmos: 25875, earthlyStar: 7439, detonation: 8324,
  divination: 16552, oracle: 37029, lightspeed: 3606, astralDraw: 37017, umbralDraw: 37018, balance: 37023, arrow: 37024, spire: 37025,
  spear: 37026, bole: 37027, ewer: 37028, lord: 7444, lady: 7445, lucid: 7562, ascend: 3603, neutralSect: 16559, sunSign: 37031,
};

/** What the Astrologian model says beyond potency, against the tooltips it was read from. */
describe("Astrologian rotation data", () => {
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
  /** The hits of the step that used `id`, but its damage over time. */
  const hitsOf = (result: SimResult, id: number) => {
    const src = result.placed.findIndex((p) => p.action?.id === id);
    return result.events.filter((e) => e.src === src && e.kind !== "dot");
  };
  const spans = (result: SimResult, id: string) => result.spans.filter((s) => s.status === status(id).index);

  beforeAll(async () => {
    job = await loadRotationJob("AST");
  });

  it("deals the potency of its tooltips", () => {
    expect(tooltip(A.fallMalefic)).toContain("potency of 270");
    expect(tooltip(A.gravity2)).toContain("potency of 140 to target and all enemies nearby it");
    expect(tooltip(A.lord)).toContain("potency of 400 to all nearby enemies");
    expect(tooltip(A.oracle)).toContain("potency of 860 for the first enemy and 50% less for all remaining enemies");
    expect(tooltip(A.combust3)).toContain("Potency: 70");
    expect(tooltip(A.combust3)).toContain("Duration: 30s");
    expect(tooltip(A.earthlyStar)).toContain("Stellar Explosion dealing unaspected damage with a potency of 310 to all nearby enemies");
    expect(tooltip(A.lightspeed)).toContain("Maximum Charges: 2");
    const result = play([A.fallMalefic, A.fallMalefic]);
    expect(result.errors).toBe(0);
    expect(placed(result, A.fallMalefic).potency).toBe(270);
    expect(placed(result, A.fallMalefic).cast).toBe(1.5);
    // on one enemy Gravity II is no better than Fall Malefic: it plays, for less
    expect(placed(play([A.gravity2]), A.gravity2).potency).toBe(140);
    // Lightspeed's recast is the trait's, with its two charges
    expect(job.byId.get(A.lightspeed)).toMatchObject({ recast: 60, charges: 2 });
  });

  it("takes 2.5 s off a spell's cast under Lightspeed: Fall Malefic has none, and two abilities fit after it", () => {
    expect(tooltip(A.lightspeed)).toContain("Reduces cast times for spells by 2.5 seconds");
    expect(tooltip(A.lightspeed)).toContain("Duration: 15s");
    // under it: no cast, and Divination and Lucid Dreaming both fit after Fall Malefic
    const fast = play([A.combust3, A.lightspeed, A.fallMalefic, A.divination, A.lucid, A.fallMalefic]);
    expect(fast.errors).toBe(0);
    expect(placed(fast, A.fallMalefic).cast).toBe(0);
    // without it one fits: the second would make the next Fall Malefic late
    const slow = play([A.fallMalefic, A.divination, A.lucid, A.fallMalefic]);
    expect(placed(slow, A.divination).ok).toBe(true);
    expect(placed(slow, A.lucid).error).toEqual({ code: "noRoom" });
    // over after its 15 s
    const long = play([A.combust3, A.lightspeed, ...Array(8).fill(A.fallMalefic)]);
    const lightspeed = placed(long, A.lightspeed).at;
    long.placed.filter((p) => p.action.id === A.fallMalefic).forEach((p) => expect(p.cast, `${p.at}`).toBe(p.at < lightspeed + 15 ? 0 : 1.5));
  });

  it("raises a Fall Malefic by 6% for 20 s with Divination, which grants Divining for Oracle", () => {
    expect(tooltip(A.divination)).toContain("Increases damage dealt by self and nearby party members by 6%");
    expect(tooltip(A.divination)).toContain("Duration: 20s");
    expect(tooltip(A.divination)).toContain("Grants Divining");
    expect(tooltip(A.oracle)).toContain("Can only be executed while Divining");
    expect(status("divination")).toMatchObject({ duration: 20, damage: 1.06, party: "AST.divination" });
    const result = play([A.fallMalefic, A.divination, ...Array(10).fill(A.fallMalefic)]);
    expect(result.errors).toBe(0);
    const divination = placed(result, A.divination).at;
    expect(placed(result, A.fallMalefic, 0).factor).toBeCloseTo(1, 6);
    expect(placed(result, A.fallMalefic, 1).factor).toBeCloseTo(1.06, 6);
    // a cast lands with the buffs of its end: over once that is past its 20 s
    const late = result.placed.filter((p) => p.action.id === A.fallMalefic && p.at + p.cast > divination + 20);
    expect(late.length).toBeGreaterThan(0);
    late.forEach((p) => expect(p.factor).toBeCloseTo(1, 6));
    // Oracle without Divining, and once after it
    expect(placed(play([A.fallMalefic, A.oracle]), A.oracle).error).toEqual({ code: "status", status: status("divining").index, stacks: 0 });
    const twice = play([A.combust3, A.divination, A.oracle, A.fallMalefic, A.oracle]);
    expect(placed(twice, A.oracle, 0).ok).toBe(true);
    expect(placed(twice, A.oracle, 0).potency).toBe(860);
    expect(placed(twice, A.oracle, 1).error).toEqual({ code: "status", status: status("divining").index, stacks: 0 });
  });

  it("starts with the Astral hand: the Balance and Lord of Crowns, not the Spear; Umbral Draw turns it round", () => {
    expect(tooltip(A.umbralDraw)).toContain("Draws the Spear, the Bole, the Ewer, and the Lady of Crowns");
    expect(tooltip(A.astralDraw)).toContain("Draws the Balance, the Arrow, the Spire, and the Lord of Crowns");
    // at the start the Balance and Lord of Crowns play
    const start = play([A.combust3, A.balance, A.lord]);
    expect(start.errors).toBe(0);
    expect(placed(start, A.lord).potency).toBe(400);
    // a step that names the Spear plays the Balance: they are one button, and only the Balance is drawn
    expect(play([A.combust3, A.spear]).placed[1].action.id).toBe(A.balance);
    // and with the Balance played neither is there: the Spear's own error stands
    expect(play([A.combust3, A.balance, A.spear]).placed[2].error).toEqual({ code: "status", status: status("spearDrawn").index, stacks: 0 });
    // after Umbral Draw the Spear plays and the Balance does not
    const umbral = play([A.combust3, A.umbralDraw, A.spear, A.fallMalefic, A.balance]);
    expect(placed(umbral, A.spear).ok).toBe(true);
    expect(umbral.placed[4].action.id).toBe(A.balance);
    expect(umbral.placed[4].error).toEqual({ code: "status", status: status("balanceDrawn").index, stacks: 0 });
  });

  it("throws away the unplayed cards of the other hand with a draw", () => {
    // Umbral Draw: the four Astral cards are gone, the four Umbral ones are there, Astral Draw is next
    const umbral = after([A.combust3, A.umbralDraw]);
    ["balanceDrawn", "arrowDrawn", "spireDrawn", "lordDrawn"].forEach((id) => expect(up(umbral, id), id).toBe(false));
    ["spearDrawn", "boleDrawn", "ewerDrawn", "ladyDrawn", "astralNext"].forEach((id) => expect(up(umbral, id), id).toBe(true));
    // Astral Draw 55 s later: the Spear, played, and the three not played are all gone
    const steps = [A.combust3, A.umbralDraw, A.spear, ...Array(22).fill(A.fallMalefic), A.astralDraw];
    const result = play(steps);
    expect(result.errors).toBe(0);
    const astral = after(steps);
    ["spearDrawn", "boleDrawn", "ewerDrawn", "ladyDrawn", "astralNext"].forEach((id) => expect(up(astral, id), id).toBe(false));
    ["balanceDrawn", "arrowDrawn", "spireDrawn", "lordDrawn"].forEach((id) => expect(up(astral, id), id).toBe(true));
    // a step that names Lord of Crowns after Umbral Draw plays Lady of Crowns, the form of the button there is
    expect(play([A.combust3, A.umbralDraw, A.lord]).placed[2].action.id).toBe(A.lady);
  });

  it("plays Umbral Draw for a step that names Astral Draw at the start, and the two share their recast", () => {
    expect(tooltip(A.astralDraw)).toContain("Shares a recast timer with Umbral Draw");
    expect(tooltip(A.umbralDraw)).toContain("Shares a recast timer with Astral Draw");
    expect(job.byId.get(A.astralDraw).cd).toBe(job.byId.get(A.umbralDraw).cd);
    expect(job.byId.get(A.astralDraw).recast).toBe(55);
    expect(play([A.combust3, A.astralDraw]).placed[1].action.id).toBe(A.umbralDraw);
    // Astral Draw right after: its recast, not another form
    const early = play([A.combust3, A.umbralDraw, A.fallMalefic, A.astralDraw]);
    expect(early.placed[3].action.id).toBe(A.astralDraw);
    expect(early.placed[3].error.code).toBe("notReady");
  });

  it("restores 2,000 MP with each draw", () => {
    expect(tooltip(A.astralDraw)).toContain("Restores 20% of maximum MP");
    expect(tooltip(A.umbralDraw)).toContain("Restores 20% of maximum MP");
    // (two Ascends first, for room in the MP)
    const steps = [A.ascend, A.ascend, A.fallMalefic, A.umbralDraw, ...Array(22).fill(A.fallMalefic), A.astralDraw];
    const result = play(steps);
    expect(result.errors).toBe(0);
    expect(change(result, "mp", placed(result, A.umbralDraw))).toBe(2000);
    expect(change(result, "mp", placed(result, A.astralDraw))).toBe(2000);
  });

  it("deals no more with the Balance or the Spear, which go to a party member and show their 15 s", () => {
    expect(tooltip(A.balance)).toContain("Increases damage dealt by a party member or self by 6% if target is melee DPS or tank");
    expect(tooltip(A.spear)).toContain("Increases damage dealt by a party member or self by 6% if target is ranged DPS or healer");
    expect(tooltip(A.balance)).toContain("Duration: 15s");
    expect(tooltip(A.spear)).toContain("Duration: 15s");
    const plain = play([A.combust3, A.fallMalefic]);
    const carded = play([A.combust3, A.balance, A.fallMalefic, A.umbralDraw, A.fallMalefic, A.spear, ...Array(7).fill(A.fallMalefic)]);
    expect(carded.errors).toBe(0);
    expect(placed(carded, A.fallMalefic, 0).damage).toBeCloseTo(placed(plain, A.fallMalefic).damage, 6);
    expect(placed(carded, A.fallMalefic, 2).damage).toBeCloseTo(placed(plain, A.fallMalefic).damage, 6);
    for (const id of ["theBalance", "theSpear"]) {
      expect(spans(carded, id).length, id).toBe(1);
      expect(spans(carded, id)[0].to - spans(carded, id)[0].from, id).toBeCloseTo(15, 6);
    }
    // the catalogue's Balance, Spear and Divination are not offered to an Astrologian, which gives its own
    expect(ownBuffs(job).sort()).toEqual(["AST.balance", "AST.divination", "AST.spear"]);
    for (const key of ["AST.balance", "AST.spear", "AST.divination"]) {
      expect(partyBuffsFor(job).some((b) => b.key === key), key).toBe(false);
      expect(partyBuffsFor(undefined).some((b) => b.key === key), key).toBe(true);
    }
  });

  it("deals Earthly Star's hit 20 s after it is placed, or at once with Stellar Detonation under Giant Dominance", () => {
    expect(tooltip(A.earthlyStar)).toContain("After 10s, Earthly Dominance effect is changed to Giant Dominance");
    expect(tooltip(A.earthlyStar)).toContain("Waiting 10s or executing Stellar Detonation while under the effect of Giant Dominance");
    const waited = play([A.combust3, A.earthlyStar, ...Array(10).fill(A.fallMalefic)]);
    expect(waited.errors).toBe(0);
    const star = placed(waited, A.earthlyStar).at;
    expect(hitsOf(waited, A.earthlyStar).map((e) => [+e.at.toFixed(6), e.potency])).toEqual([[+(star + 20).toFixed(6), 310]]);
    expect(spans(waited, "earthlyDominance").map((s) => [s.from, s.to])).toEqual([[star, star + 10]]);
    expect(spans(waited, "giantDominance").map((s) => [s.from, s.to])).toEqual([[star + 10, star + 20]]);
    // Stellar Detonation in the first 10 s fails: it needs Giant Dominance
    expect(placed(play([A.combust3, A.earthlyStar, A.fallMalefic, A.detonation]), A.detonation).error)
      .toEqual({ code: "status", status: status("giantDominance").index, stacks: 0 });
    // after them it brings the hit at once, and ends Giant Dominance
    const set = play([A.combust3, A.earthlyStar, ...Array(5).fill(A.fallMalefic), A.detonation, A.fallMalefic, A.fallMalefic, A.fallMalefic]);
    expect(set.errors).toBe(0);
    const detonation = placed(set, A.detonation).at;
    expect(detonation).toBeGreaterThan(star + 10);
    expect(hitsOf(set, A.earthlyStar).map((e) => [e.at, e.potency])).toEqual([[detonation, 310]]);
    expect(spans(set, "giantDominance")[0].to).toBeCloseTo(detonation, 6);
  });

  it("deals no hit with Combust III, ticks ten times, and puts Combust III cast again in the place of what was left of it", () => {
    expect(tooltip(A.combust3)).toContain("Deals unaspected damage over time");
    const doc = rotationOf(job, [A.combust3, A.fallMalefic, A.fallMalefic, A.fallMalefic, A.fallMalefic, A.combust3]);
    const sim = newSim(buildConfig(job, doc.settings), true);
    run(sim, doc);
    advance(sim, 60);
    expect(job.byId.get(A.combust3).potency).toBe(0);
    expect(sim.log.placed[0].cast).toBe(0);
    expect(sim.log.events.some((e) => e.kind !== "dot" && e.src === 0)).toBe(false);
    const ticks = sim.log.events.filter((e) => e.kind === "dot");
    const first = sim.log.placed[0].at;
    const second = sim.log.placed[5].at;
    expect(second).toBeCloseTo(12.5, 6);
    // four ticks of the first before the second, then the second's ten
    expect(ticks.filter((e) => e.src === 0).map((e) => e.at)).toEqual([first + 1.5, first + 4.5, first + 7.5, first + 10.5]);
    expect(ticks.filter((e) => e.src === 5).length).toBe(10);
    expect(ticks.every((e) => e.potency === 70)).toBe(true);
    // the status on the target goes on from the second
    const span = sim.log.spans.filter((s) => s.status === status("combust").index);
    expect(span.length).toBe(1);
    expect(span[0].to).toBeCloseTo(second + 30, 6);
  });

  it("plays Macrocosmos for its potency on a recast nothing shortens, and Fill never writes it", () => {
    expect(tooltip(A.macrocosmos)).toContain("potency of 270 for the first enemy, and 40% less for all remaining enemies");
    expect(tooltip(A.macrocosmos)).toContain("Recast timer cannot be affected by status effects or gear attributes");
    const result = play([A.fallMalefic, A.macrocosmos, A.microcosmos]);
    expect(result.errors).toBe(0);
    expect(placed(result, A.macrocosmos).potency).toBe(270);
    expect(placed(result, A.macrocosmos).cast).toBe(0);
    // its 180 s at any speed
    const doc = rotationOf(job, [A.macrocosmos]);
    doc.settings = { ...doc.settings, stats: { ...doc.settings.stats, speed: 3000 } };
    const sim = newSim(buildConfig(job, doc.settings));
    run(sim, doc);
    expect(sim.state.cdEnd[job.byId.get(A.macrocosmos).cd]).toBeCloseTo(180, 6);
    // Microcosmos needs it
    expect(placed(play([A.fallMalefic, A.microcosmos]), A.microcosmos).error).toEqual({ code: "status", status: status("macrocosmos").index, stacks: 0 });
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    const looped = fill(job, opener.doc, { part: "loop", length: 120 });
    expect(looped.doc.steps.some((s) => s.a === A.macrocosmos)).toBe(false);
  }, 60000);

  it("lets Sun Sign come only after Neutral Sect", () => {
    expect(tooltip(A.neutralSect)).toContain("Grants Suntouched");
    expect(tooltip(A.sunSign)).toContain("Can only be executed while Suntouched");
    expect(placed(play([A.fallMalefic, A.sunSign]), A.sunSign).error).toEqual({ code: "status", status: status("suntouched").index, stacks: 0 });
    expect(play([A.combust3, A.neutralSect, A.sunSign]).errors).toBe(0);
  });
});
