import { loadRotationJob } from "./index";
import { emptyRotation, RawJob, RotationDoc, RotationJob } from "../model";
import { buildConfig, newSim, PlacedStep, run, scaledTime, simulate, SimResult } from "../simulate";
import { fill } from "../optimize";
import { exampleOf, rotationOf } from "../testing";
import data from "../data/BLM.json";

const A = {
  fire3: 152, blizzard3: 154, fire4: 3577, blizzard4: 3576, despair: 16505, flare: 162, flareStar: 36989, paradox: 25797,
  highThunder: 36986, xenoglossy: 16507, foul: 7422, umbralSoul: 16506, transpose: 149, manafont: 158, amplifier: 25796,
  leyLines: 3573, triplecast: 7421, swiftcast: 7561,
};
/** Fire III before the pull: Astral Fire III, 8,000 MP, Thunderhead, Enochian at the pull. */
const FIRE = [{ a: A.fire3, at: -3.6 }];
/** Blizzard III before the pull: Umbral Ice III, 9,200 MP, Thunderhead, no Umbral Heart. */
const ICE = [{ a: A.blizzard3, at: -3.6 }];

/** What the Black Mage model says beyond potency, against the tooltips it was read from. */
describe("Black Mage rotation data", () => {
  let job: RotationJob;
  const raw = data as RawJob;
  const tooltip = (id: number): string => raw.actions.find((a) => a.id === id).description;
  const status = (id: string) => job.statuses.find((s) => s.id === id);
  const resource = (id: string) => job.resources.find((r) => r.id === id).index;
  const docOf = (steps: number[], prepull: RotationDoc["prepull"] = []): RotationDoc => ({ ...rotationOf(job, steps), prepull });
  const play = (steps: number[], prepull: RotationDoc["prepull"] = []): SimResult => simulate(job, docOf(steps, prepull));
  const placed = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action?.id === id)[n];
  const gauge = (result: SimResult, id: string, time: number) => result.series[resource(id)].filter(([t]) => t <= time + 1e-6).pop()[1];
  /** The state a rotation leaves. */
  const after = (steps: number[], prepull: RotationDoc["prepull"] = []) => {
    const doc = docOf(steps, prepull);
    const sim = newSim(buildConfig(job, doc.settings));
    run(sim, doc);
    return sim.state;
  };
  const up = (state: ReturnType<typeof after>, id: string) => state.until[status(id).index] > state.now;
  const stacks = (state: ReturnType<typeof after>, id: string) => (up(state, id) ? state.stacks[status(id).index] : 0);
  const has = (state: ReturnType<typeof after>, id: string) => state.res[resource(id)];
  const time = (seconds: number, haste = 0) => scaledTime(buildConfig(job, docOf([]).settings), seconds, haste);
  const F4x5 = Array(5).fill(A.fire4);
  /** Four Fire IV and Despair: no MP left, and room after Despair (instant) for two abilities. */
  const EMPTIED = [A.fire4, A.fire4, A.fire4, A.fire4, A.despair];

  beforeAll(async () => {
    job = await loadRotationJob("BLM");
  });

  it("deals fire spells 80% more under Astral Fire III and 40% more under Astral Fire I", () => {
    expect(status("af").aspects.fire.damage).toEqual([1.4, 1.6, 1.8]);
    expect(tooltip(A.fire4)).toContain("Deals fire damage with a potency of 300.");
    // against Xenoglossy, of no element: Enochian raises both
    const three = play([A.highThunder, A.amplifier, A.fire4, A.xenoglossy], FIRE);
    expect(placed(three, A.fire4).factor / placed(three, A.xenoglossy).factor).toBeCloseTo(1.8, 6);
    // Transpose out of Umbral Ice III: Astral Fire I (Paradox, instant, for the room to weave Amplifier)
    const one = play([A.highThunder, A.blizzard3, A.transpose, A.paradox, A.amplifier, A.fire4, A.xenoglossy], FIRE);
    expect(one.errors).toBe(0);
    expect(placed(one, A.fire4).factor / placed(one, A.xenoglossy).factor).toBeCloseTo(1.4, 6);
  });

  it("casts Blizzard III from Astral Fire III, and Fire III from Umbral Ice III, in half the time for 30% less", () => {
    expect(tooltip(A.blizzard3)).toContain("Deals ice damage with a potency of 290.\nAdditional Effect: Grants Umbral Ice III and removes Astral Fire");
    expect(tooltip(A.fire3)).toContain("Deals fire damage with a potency of 290.\nAdditional Effect: Grants Astral Fire III and removes Umbral Ice");
    expect(job.byId.get(A.blizzard3).cast).toBe(3.5);
    const ice = play([A.highThunder, A.blizzard3], FIRE);
    expect(placed(ice, A.blizzard3).cast).toBeCloseTo(time(1.75), 6);
    expect(placed(ice, A.blizzard3).factor / placed(ice, A.highThunder).factor).toBeCloseTo(0.7, 6);
    const fire = play([A.highThunder, A.fire3], ICE);
    expect(placed(fire, A.fire3).cast).toBeCloseTo(time(1.75), 6);
    expect(placed(fire, A.fire3).factor / placed(fire, A.highThunder).factor).toBeCloseTo(0.7, 6);
  });

  it("grants Enochian as a spell that enters an element lands: not to the Fire III before the pull, to the High Thunder after it", () => {
    expect(status("enochian")).toMatchObject({ raw: 868, damage: 1.27, duration: 0 });
    const opener = simulate(job, exampleOf(job));
    expect(opener.placed[0]).toMatchObject({ part: "prepull", cast: 3.5 });
    expect(opener.placed[1].at).toBe(0);
    expect(opener.placed[1].factor / opener.placed[0].factor).toBeCloseTo(1.27, 6);
    expect(opener.spans.find((s) => s.status === status("enochian").index).from).toBe(0);
  });

  it("doubles a fire spell's MP under Astral Fire, and spends an Umbral Heart in place of the doubling", () => {
    expect(tooltip(A.blizzard4)).toContain("Additional Effect: Grants 3 Umbral Hearts\nUmbral Heart Bonus: Nullifies Astral Fire's MP cost increase for Fire spells");
    expect(has(after([A.fire4], FIRE), "mp")).toBe(6400);
    // Blizzard IV: three hearts and full MP; Fire III under Umbral Ice costs nothing; Fire IV costs 800 and a heart
    const spared = after([A.blizzard4, A.fire3, A.fire4], ICE);
    expect([has(spared, "mp"), has(spared, "hearts")]).toEqual([9200, 2]);
    expect(has(after([A.blizzard4, A.fire3], ICE), "mp")).toBe(10000);
  });

  it("casts ice spells for nothing from Astral Fire, and Paradox for nothing under Umbral Ice only", () => {
    expect(tooltip(A.paradox)).toContain("Astral Fire Bonus: Grants Firestarter");
    expect(tooltip(A.paradox)).toContain("Umbral Ice Bonus: Requires no MP to cast");
    // Blizzard III with no MP left
    const empty = play([...F4x5, A.blizzard3], FIRE);
    expect(empty.errors).toBe(0);
    expect(gauge(empty, "mp", placed(empty, A.blizzard3).at)).toBe(0);
    // Paradox under Umbral Ice: 8,000 MP stay; under Astral Fire: 1,600 of 10,000
    expect(has(after([A.blizzard3, A.paradox], FIRE), "mp")).toBe(8000);
    const hot = after([A.blizzard4, A.fire3, A.paradox], ICE);
    expect(has(hot, "mp")).toBe(8400);
    expect(up(hot, "firestarter")).toBe(true);
    expect(up(after([A.blizzard3, A.paradox], FIRE), "firestarter")).toBe(false);
  });

  it("takes all MP with Despair, at least 800, and no Umbral Heart", () => {
    expect(tooltip(A.despair)).toContain("Deals fire damage with a potency of 350.\nAdditional Effect: Grants Astral Fire III");
    expect(job.byId.get(A.despair).cast).toBe(0);
    const all = after([A.blizzard4, A.fire3, A.despair], ICE);
    expect([has(all, "mp"), has(all, "hearts")]).toEqual([0, 3]);
    expect(play([...F4x5, A.despair], FIRE).placed.pop().error).toEqual({ code: "resource", resource: resource("mp"), amount: 800, has: 0 });
    expect(play([...F4x5.slice(1), A.despair], FIRE).errors).toBe(0);
  });

  it("leaves a third of the MP with Flare and Umbral Hearts, and spends them all; without them, nothing", () => {
    expect(tooltip(A.blizzard4)).toContain("reduces MP cost for Flare by one-third");
    expect(tooltip(A.flare)).toContain("Additional Effect: Grants 3 stacks of Astral Soul");
    // 10,000 - 2 * floor(10,000 / 3)
    const hearts = after([A.blizzard4, A.fire3, A.flare], ICE);
    expect([has(hearts, "mp"), has(hearts, "hearts")]).toEqual([3334, 0]);
    expect(has(after([A.flare], FIRE), "mp")).toBe(0);
  });

  it("restores 2,500, 5,000 and 10,000 MP with an ice spell by the stacks of Umbral Ice before it", () => {
    expect(tooltip(A.umbralSoul)).toContain("Umbral Ice I: 2,500 MP\nUmbral Ice II: 5,000 MP\nUmbral Ice III: 10,000 MP");
    // no MP, Transpose to Umbral Ice I, Umbral Soul (2,500 and a second stack), Blizzard IV (5,000 and three hearts)
    const result = play([...EMPTIED, A.transpose, A.umbralSoul, A.blizzard4], FIRE);
    expect(result.errors).toBe(0);
    expect(gauge(result, "mp", placed(result, A.umbralSoul).at)).toBe(2500);
    expect(gauge(result, "mp", placed(result, A.blizzard4).at)).toBe(7500);
    expect(gauge(result, "hearts", placed(result, A.blizzard4).at)).toBe(3);
    // Blizzard III from Astral Fire: no Umbral Ice before it, no MP; Blizzard IV at Umbral Ice III: 10,000
    expect(has(after([...EMPTIED, A.blizzard3], FIRE), "mp")).toBe(0);
    expect(has(after([...EMPTIED, A.blizzard3, A.blizzard4], FIRE), "mp")).toBe(10000);
  });

  it("gives Astral Soul with Fire IV and Flare for Flare Star, and loses it with Astral Fire", () => {
    expect(tooltip(A.fire4)).toContain("Additional Effect: Grants Astral Soul\nEffect ends when Astral Fire expires.");
    expect(tooltip(A.flareStar)).toContain("Can only be executed when the Astral Gauge is full.");
    expect(job.resources[resource("souls")]).toMatchObject({ max: 6, needs: "af" });
    expect(has(after([A.fire4], FIRE), "souls")).toBe(1);
    expect(has(after([A.flare], FIRE), "souls")).toBe(3);
    expect(play([A.fire4, A.flareStar], FIRE).placed.pop().error).toEqual({ code: "resource", resource: resource("souls"), amount: 6, has: 1 });
    const star = play([...EMPTIED, A.manafont, A.fire4, A.fire4, A.flareStar], FIRE);
    expect(star.errors).toBe(0);
    expect(gauge(star, "souls", placed(star, A.flareStar).at)).toBe(0);
    expect(has(after([A.fire4, A.fire4, A.blizzard3, A.blizzard4], FIRE), "souls")).toBe(0);
  });

  it("grants the Paradox marker leaving Astral Fire III, Umbral Ice III with three hearts, and with Manafont", () => {
    expect(status("paradox")).toMatchObject({ raw: 0, nameOf: A.paradox });
    expect(up(after([A.blizzard3], FIRE), "paradox")).toBe(true);
    expect(up(after([A.blizzard4, A.fire3], ICE), "paradox")).toBe(true);
    // two hearts from Umbral Soul are not enough
    const two = after([A.umbralSoul, A.umbralSoul, A.fire3], ICE);
    expect([has(two, "hearts"), up(two, "paradox")]).toEqual([2, false]);
    // from Astral Fire I it is not granted
    expect(up(after([A.blizzard3, A.paradox, A.transpose, A.fire4, A.blizzard3], FIRE), "paradox")).toBe(false);
    expect(up(after([...EMPTIED, A.manafont], FIRE), "paradox")).toBe(true);
    expect(play([A.paradox], FIRE).placed[1].error).toEqual({ code: "status", status: status("paradox").index, stacks: 0 });
  });

  it("makes Fire III instant and free with Firestarter, which spends no Triplecast; Swiftcast goes before Triplecast", () => {
    expect(tooltip(A.paradox)).toContain("Firestarter Effect: Next Fire III will require no time to cast and cost no MP");
    expect(tooltip(A.triplecast)).toContain("The next three spells will require no cast time.\nDuration: 15s\nMaximum Charges: 2");
    const started = [A.blizzard4, A.fire3, A.paradox, A.triplecast, A.fire3];
    const result = play(started, ICE);
    expect(placed(result, A.fire3, 1)).toMatchObject({ ok: true, cast: 0 });
    const state = after(started, ICE);
    expect([has(state, "mp"), stacks(state, "triplecast"), up(state, "firestarter")]).toEqual([8400, 3, false]);
    const swift = after([A.highThunder, A.triplecast, A.swiftcast, A.fire4], FIRE);
    expect([up(swift, "swiftcast"), stacks(swift, "triplecast")]).toEqual([false, 3]);
  });

  it("keeps Firestarter until the Fire III that spends it, a minute later too", () => {
    // the status text gives no duration; logs show it kept up to 70 s (the header's note 11)
    expect(tooltip(A.paradox)).toContain("Astral Fire Bonus: Grants Firestarter");
    expect(tooltip(A.paradox)).toContain("Next Fire III will require no time to cast and cost no MP");
    expect(status("firestarter")).toMatchObject({ raw: 165, duration: 0 });
    const started = docOf([A.blizzard4, A.fire3, A.paradox], ICE);
    const paradoxAt = placed(simulate(job, started), A.paradox).at;
    // a Fire III held to 60 s after the Paradox in Astral Fire
    const doc: RotationDoc = { ...started, steps: [...started.steps, { a: A.fire3, t: +(paradoxAt + 60).toFixed(2) }], loopStart: 4 };
    const result = simulate(job, doc);
    expect(result.errors).toBe(0);
    const late = placed(result, A.fire3, 1);
    expect(late).toMatchObject({ ok: true, cast: 0 });
    expect(late.at).toBeCloseTo(paradoxAt + 60, 2);
    // Paradox left 8,400 MP: the Fire III takes none, and spends Firestarter
    expect(gauge(result, "mp", late.at)).toBe(8400);
    const span = result.spans.find((s) => s.status === status("firestarter").index);
    expect([span.from, span.to]).toEqual([paradoxAt, late.at]);
  });

  it("grants Thunderhead entering an element from none or the other, not with Despair; High Thunder needs it and is kept up", () => {
    expect(tooltip(A.highThunder)).toContain("Potency: 60\nDuration: 30s\nCan only be cast while under the effect of Thunderhead, granted when gaining Astral Fire or Umbral Ice from an unaspected state, or changing between their influences.");
    expect(up(after([], FIRE), "thunderhead")).toBe(true);
    expect(up(after([A.highThunder, A.blizzard3], FIRE), "thunderhead")).toBe(true);
    expect(up(after([A.highThunder, A.despair], FIRE), "thunderhead")).toBe(false);
    expect(play([A.highThunder, A.highThunder], FIRE).placed[2].error).toEqual({ code: "status", status: status("thunderhead").index, stacks: 0 });
    // its ten ticks of 60 over 30 s (Umbral Soul after it for as long)
    const dot = play([A.highThunder, A.blizzard3, ...Array(12).fill(A.umbralSoul)], FIRE);
    expect(dot.events.filter((e) => e.kind === "dot").map((e) => e.potency)).toEqual(Array(10).fill(60));
    expect(status("highThunder")).toMatchObject({ raw: 3871, duration: 30, upkeep: true });
  });

  it("swaps Astral Fire for one Umbral Ice with Transpose, and back for one Astral Fire 5 s later", () => {
    expect(tooltip(A.transpose)).toContain("Swaps Astral Fire with a single Umbral Ice, or Umbral Ice with a single Astral Fire.");
    expect(job.byId.get(A.transpose).recast).toBe(5);
    expect(stacks(after([A.highThunder, A.transpose], FIRE), "ui")).toBe(1);
    const back = play([A.highThunder, A.transpose, A.paradox, A.umbralSoul, A.transpose], FIRE);
    expect(back.errors).toBe(0);
    expect(placed(back, A.transpose, 1).at - placed(back, A.transpose).at).toBeCloseTo(5, 6);
    expect(stacks(after([A.highThunder, A.transpose, A.paradox, A.umbralSoul, A.transpose], FIRE), "af")).toBe(1);
  });

  it("restores MP with Manafont every 100 s under Astral Fire only; Amplifier and a Polyglot every 30 s, three at most", () => {
    expect(tooltip(A.manafont)).toContain("Fully restores MP.\nAdditional Effect: Grants Astral Fire III\nAdditional Effect: Grants Thunderhead\nAdditional Effect: Grants 3 Umbral Hearts");
    expect(tooltip(A.manafont)).toContain("Can only be executed while under the effect of Astral Fire.");
    expect(tooltip(A.amplifier)).toContain("Grants Polyglot.\nCan only be executed while under the effect of Astral Fire or Umbral Ice.");
    expect(job.byId.get(A.manafont).recast).toBe(100);
    expect(play([A.umbralSoul, A.manafont], ICE).placed[2].error).toEqual({ code: "status", status: status("af").index, stacks: 0 });
    const font = after([...EMPTIED, A.manafont], FIRE);
    expect([has(font, "mp"), has(font, "hearts"), stacks(font, "af"), up(font, "thunderhead")]).toEqual([10000, 3, 3, true]);
    expect(has(after([A.highThunder, A.amplifier], FIRE), "polyglot")).toBe(1);
    // with no element (before the pull, nothing cast yet) it cannot be used
    expect(play([], [{ a: A.amplifier, at: -1 }]).placed[0].error).toEqual({ code: "status", status: status("af").index, stacks: 0 });
    // Umbral Soul for 125 s: a Polyglot at 30, 60 and 90 s, and the one at 120 s is lost to the cap
    const souls = play(Array(50).fill(A.umbralSoul), ICE);
    expect([29, 31, 61, 91, 124].map((t) => gauge(souls, "polyglot", t))).toEqual([0, 1, 2, 3, 3]);
    expect(souls.wastedRegen[resource("polyglot")]).toBe(1);
  });

  it("shortens casts and the global cooldown by 15% for 20 s with Ley Lines, which cannot be used again while they last", () => {
    expect(tooltip(A.leyLines)).toContain("reduces spell cast time and recast time, and auto-attack delay by 15%.\nDuration: 20s\nMaximum Charges: 2\nCannot be executed while under the effect of Ley Lines.");
    expect(job.byId.get(A.leyLines).charges).toBe(2);
    const lines = play([A.highThunder, A.leyLines, A.fire4, A.fire4], FIRE);
    expect(placed(lines, A.fire4).cast).toBeCloseTo(time(2, 15), 6);
    expect(placed(lines, A.fire4, 1).at - placed(lines, A.fire4).at).toBeCloseTo(time(2.5, 15), 6);
    expect(play([A.highThunder, A.leyLines, A.despair, A.leyLines], FIRE).placed[4].error).toEqual({ code: "status", status: status("leyLines").index, stacks: 0, not: true });
  });

  it("casts Despair and Foul at once, costs the MP of the game data, and makes no auto-attacks", () => {
    expect(tooltip(A.foul)).toContain("Polyglot Cost: 1");
    expect(job.byId.get(A.foul).cast).toBe(0);
    expect(job.byId.get(A.despair).cast).toBe(0);
    for (const action of job.actions.filter((a) => a.id > 0)) {
      const mp = raw.actions.find((r) => r.id === action.id).mp;
      const paid = action.cost.filter((c) => c.resource === resource("mp")).map((c) => c.amount);
      expect(paid, action.name.en).toEqual(mp ? [mp] : []);
    }
    expect(job.resources[resource("mp")].regen).toBeUndefined();
    expect(simulate(job, exampleOf(job)).events.filter((e) => e.kind === "auto")).toEqual([]);
  });

  it("fills a fight of ten minutes from nothing, starting with Fire III before the pull, with no failing step", () => {
    expect(job.def.precast).toEqual(FIRE);
    const opener = fill(job, emptyRotation(job), { part: "opener", length: 30 });
    expect(opener.doc.prepull).toEqual(FIRE);
    const looped = fill(job, opener.doc, { part: "loop", length: 120 });
    const played = simulate(job, looped.doc);
    expect(played.end).toBe(600);
    expect(played.errors).toBe(0);
    // Transpose, Swiftcast and Triplecast are not Fill's
    expect(looped.doc.steps.filter((s) => [A.transpose, A.swiftcast, A.triplecast].includes(s.a))).toEqual([]);
  }, 60000);
});
