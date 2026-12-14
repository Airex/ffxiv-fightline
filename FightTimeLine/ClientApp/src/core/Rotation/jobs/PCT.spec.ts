import { compileJob, loadRotationJob } from "./index";
import { PCT } from "./PCT";
import { CASTER_MP } from "./roles";
import { RawJob, RawPotion, RotationDoc, RotationJob } from "../model";
import { buildConfig, newSim, PlacedStep, run, scaledTime, simulate, SimResult } from "../simulate";
import { withoutOwnBuffs } from "../partyBuffs";
import { exampleOf, rotationOf } from "../testing";
import data from "../data/PCT.json";
import potions from "../data/potions.json";

const A = {
  red: 34650, green: 34651, blue: 34652, cyan: 34653, yellow: 34654, magenta: 34655,
  holy: 34662, comet: 34663, pomMotif: 34664, wingMotif: 34665, clawMotif: 34666, mawMotif: 34667, hammerMotif: 34668, starryMotif: 34669,
  pomMuse: 34670, wingedMuse: 34671, clawedMuse: 34672, fangedMuse: 34673, striking: 34674, starryMuse: 34675, mog: 34676, madeen: 34677,
  stamp: 34678, brush: 34679, polishing: 34680, prism: 34681, subtractive: 34683, drip: 34688, swiftcast: 7561, lucid: 7562,
};
/** Red, Green, Blue: 25 Palette Gauge and a White Paint. */
const RGB = [A.red, A.green, A.blue];

/** What the Pictomancer model says beyond potency, against the tooltips it was read from. */
describe("Pictomancer rotation data", () => {
  let job: RotationJob;
  /** The same model with no buttons: each form only as itself, to see its own requirements. */
  let plain: RotationJob;
  const raw = data as RawJob;
  const tooltip = (id: number): string => raw.actions.find((a) => a.id === id).description;
  const status = (id: string) => job.statuses.find((s) => s.id === id);
  const resource = (id: string) => job.resources.find((r) => r.id === id).index;
  const docOf = (steps: number[], on = job, prepull: RotationDoc["prepull"] = [], speed?: number): RotationDoc => {
    const doc = { ...rotationOf(on, steps), prepull };
    if (speed !== undefined) {
      doc.settings = { ...doc.settings, stats: { ...doc.settings.stats, speed } };
    }
    return doc;
  };
  const play = (steps: number[], on = job, prepull: RotationDoc["prepull"] = [], speed?: number): SimResult => simulate(on, docOf(steps, on, prepull, speed));
  const placed = (result: SimResult, id: number, n = 0): PlacedStep => result.placed.filter((p) => p.action?.id === id)[n];
  const gauge = (result: SimResult, id: string, time: number) => result.series[resource(id)].filter(([t]) => t <= time + 1e-6).pop()[1];
  const spans = (result: SimResult, id: string) => result.spans.filter((s) => s.status === status(id).index);
  /** The state a rotation leaves. */
  const after = (steps: number[]) => {
    const doc = rotationOf(job, steps);
    const sim = newSim(buildConfig(job, doc.settings));
    run(sim, doc);
    return sim.state;
  };
  const up = (state: ReturnType<typeof after>, id: string) => state.until[status(id).index] > state.now;
  const time = (seconds: number, haste = 0) => scaledTime(buildConfig(job, rotationOf(job, []).settings), seconds, haste);

  beforeAll(async () => {
    job = await loadRotationJob("PCT");
    plain = compileJob({ ...PCT, actions: PCT.actions.map(({ button, ...spec }) => spec) }, raw, potions as RawPotion[]);
  });

  it("casts Red, Green and Blue in turn, and plays the form of the button that fits", () => {
    expect(tooltip(A.red)).toContain("Additional Effect: Grants Aetherhues\nDuration: 30s\nCannot be executed while under the effect of Subtractive Palette.");
    expect(tooltip(A.green)).toContain("Additional Effect: Grants Aetherhues II\nDuration: 30s\nCan only be executed while under the effect of Aetherhues and not under the effect of Subtractive Palette.");
    expect(tooltip(A.blue)).toContain("Additional Effect: Increases Palette Gauge by 25\nAdditional Effect: Grants White Paint\nMaximum Stacks: 5");
    expect(tooltip(A.blue)).toContain("Can only be executed while under the effect of Aetherhues II and not under the effect of Subtractive Palette.");
    expect(tooltip(A.green)).toContain("Fire in Red changes to Aero in Green when requirements for execution are met");
    expect(status("aetherhues").duration).toBe(30);
    const result = play(RGB);
    expect(result.errors).toBe(0);
    expect(result.placed.map((p) => p.at)).toEqual([0, 2.5, 5]);
    expect(placed(result, A.red).cast).toBeCloseTo(1.5, 6);
    expect(gauge(result, "palette", 5)).toBe(25);
    expect(gauge(result, "paint", 5)).toBe(1);
    // alone, each needs its hue
    expect(play([A.green], plain).placed[0].error).toEqual({ code: "status", status: status("aetherhues").index, stacks: 0 });
    expect(play([A.red, A.red], plain).placed[1].error).toEqual({ code: "status", status: status("aetherhues").index, stacks: 0, not: true });
    // as the game's button, a step plays the form that fits
    expect(play([A.green]).placed[0].action.id).toBe(A.red);
    expect(play([A.red, A.red]).placed[1].action.id).toBe(A.green);
    expect(play([A.red, A.red, A.red]).placed.map((p) => p.action.id)).toEqual(RGB);
    // and where none fits the error is the step's own: under Subtractive Palette
    const under = play([...RGB, ...RGB, A.subtractive, A.red]);
    expect(under.placed[7].action.id).toBe(A.red);
    expect(under.placed[7].error).toEqual({ code: "status", status: status("subtractivePalette").index, stacks: 0, not: true });
  });

  it("costs 50 Palette Gauge for Subtractive Palette, or nothing under Subtractive Spectrum, whose three stacks the Cyan line spends", () => {
    expect(tooltip(A.subtractive)).toContain("Grants 3 stacks of Subtractive Palette.");
    expect(tooltip(A.subtractive)).toContain("Cannot be cast while under the effect of Subtractive Palette.\nPalette Gauge Cost: 50");
    expect(tooltip(A.cyan)).toContain("Can only be executed while under the effect of Subtractive Palette.");
    expect(tooltip(A.yellow)).toContain("Can only be executed while under the effect of Aetherhues and Subtractive Palette.");
    expect(tooltip(A.magenta)).toContain("Can only be executed while under the effect of Aetherhues II and Subtractive Palette.");
    expect(tooltip(A.magenta)).toContain("Additional Effect: Grants White Paint");
    expect(tooltip(A.starryMuse)).toContain("Additional Effect: Grants Subtractive Spectrum\nDuration: 30s");
    expect(status("subtractivePalette")).toMatchObject({ stacks: 3, duration: 0 });
    expect(play([A.red, A.subtractive]).placed[1].error).toEqual({ code: "resource", resource: resource("palette"), amount: 50, has: 0 });
    const steps = [...RGB, ...RGB, A.subtractive, A.cyan, A.subtractive, A.yellow, A.magenta, A.cyan];
    const result = play(steps);
    expect(result.placed.map((p) => p.ok)).toEqual([true, true, true, true, true, true, true, true, false, true, true, false]);
    expect(gauge(result, "palette", placed(result, A.subtractive).at)).toBe(0);
    // not on itself
    expect(result.placed[8].error).toEqual({ code: "status", status: status("subtractivePalette").index, stacks: 0, not: true });
    // the three stacks: none left after Magenta
    expect(result.placed[11].error).toEqual({ code: "status", status: status("subtractivePalette").index, stacks: 0 });
    expect(spans(result, "subtractivePalette")[0].to).toBeCloseTo(placed(result, A.magenta).at, 6);
    // the Cyan line takes 3.3 s and a cast of 2.3 s; Magenta gives a paint
    expect(placed(result, A.yellow).cast).toBeCloseTo(2.3, 6);
    expect(placed(result, A.magenta).at - placed(result, A.yellow).at).toBeCloseTo(3.3, 6);
    expect(gauge(result, "paint", placed(result, A.magenta).at)).toBe(3);
    // free under Subtractive Spectrum, which it spends
    const free = play([A.red, A.starryMuse, A.prism, A.subtractive, A.yellow]);
    expect(free.errors).toBe(0);
    expect(spans(free, "subtractiveSpectrum")[0].to).toBeCloseTo(placed(free, A.subtractive).at, 6);
    expect(gauge(free, "palette", placed(free, A.yellow).at)).toBe(0);
  });

  it("casts Comet in Black with a paint under Monochrome Tones, and Holy in White only without them", () => {
    expect(tooltip(A.comet)).toContain("Can only be executed while under the effect of Black Paint and Monochrome Tones.\nBlack Paint Cost: 1");
    expect(tooltip(A.holy)).toContain("Cannot be executed while under the effect of Monochrome Tones.\nWhite Paint Cost: 1");
    expect(tooltip(A.subtractive)).toContain("Additional Effect: Grants Monochrome Tones\nMonochrome Tones Effect: Converts one stack of White Paint into Black Paint");
    expect(job.byId.get(A.comet)).toMatchObject({ global: 3.3, cast: 0, targets: 65 });
    expect(play([A.red, A.comet]).placed[1].error).toEqual({ code: "status", status: status("monochromeTones").index, stacks: 0 });
    const result = play([...RGB, ...RGB, A.subtractive, A.holy, A.comet, A.comet, A.cyan]);
    expect(result.placed.map((p) => p.ok)).toEqual([true, true, true, true, true, true, true, false, true, false, true]);
    expect(result.placed[7].error).toEqual({ code: "status", status: status("monochromeTones").index, stacks: 0, not: true });
    expect(result.placed[9].error).toEqual({ code: "status", status: status("monochromeTones").index, stacks: 0 });
    expect(gauge(result, "paint", placed(result, A.comet).at)).toBe(1);
    expect(placed(result, A.cyan).at - placed(result, A.comet).at).toBeCloseTo(3.3, 6);
    // a paint it needs: none after a free Subtractive Palette
    const dry = play([A.red, A.starryMuse, A.prism, A.subtractive, A.comet]);
    expect(placed(dry, A.comet).error).toEqual({ code: "resource", resource: resource("paint"), amount: 1, has: 0 });
  });

  it("paints the creature Pom, Wing, Claw and Maw, and round again, each muse after its motif", () => {
    expect(tooltip(A.pomMotif)).toContain("The Creature Canvas must be empty to execute this action.");
    expect(tooltip(A.pomMotif)).toContain("Creature Motif changes to Pom Motif when requirements for execution are met");
    expect(tooltip(A.pomMuse)).toContain("Can only be executed while a pom is painted on the Creature Canvas.");
    expect(tooltip(A.wingedMuse)).toContain("Can only be executed while a pair of wings is painted on the Creature Canvas.");
    expect(tooltip(A.fangedMuse)).toContain("All depictions are removed from the canvas upon execution.");
    // the canvas starts painted: a pom
    const painted = play([A.red, A.pomMotif]);
    expect(painted.placed[1].error).toEqual({ code: "gauge", resource: resource("creature") });
    const steps = [
      A.red, A.pomMuse, A.wingMotif, A.green, A.wingedMuse, A.clawMotif, A.blue, A.clawedMuse, A.mawMotif,
      ...RGB, ...RGB, ...RGB, A.red, A.fangedMuse, A.pomMotif,
    ];
    const result = play(steps, plain);
    expect(result.placed.filter((p) => !p.ok).map((p) => p.action.name.en)).toEqual([]);
    expect(gauge(result, "creature", placed(result, A.pomMuse).at)).toBe(0);
    expect(gauge(result, "creature", placed(result, A.wingMotif).at)).toBe(1);
    expect(result.spans.filter((s) => s.status === status("depictions").index).length).toBeGreaterThan(0);
    // a muse before its motif: the canvas is empty
    expect(play([A.red, A.pomMuse, A.green, A.wingedMuse]).placed[3].error).toEqual({ code: "resource", resource: resource("creature"), amount: 1, has: 0 });
    // a motif out of turn, alone, cannot be used; as a step it plays the one that is due
    expect(play([A.red, A.pomMuse, A.clawMotif], plain).placed[2].error).toEqual({ code: "status", status: status("depictions").index, stacks: 2 });
    expect(play([A.red, A.pomMuse, A.pomMotif]).placed[2].action.id).toBe(A.wingMotif);
    expect(play([A.red, A.pomMuse, A.wingMotif, A.green, A.pomMuse]).placed[4].action.id).toBe(A.wingedMuse);
  });

  it("gives the Moogle Portrait with Winged Muse and the Madeen Portrait with Fanged Muse, on one recast, one replacing the other", () => {
    expect(tooltip(A.wingedMuse)).toContain("Also paints a Moogle Portrait when Depiction of Pom and Depiction of Wings are rendered on the Creature Canvas.");
    expect(tooltip(A.fangedMuse)).toContain("Also paints a Madeen Portrait when");
    expect(tooltip(A.mog)).toContain("Can only be executed while Moogle Portrait is active.");
    expect(tooltip(A.madeen)).toContain("Can only be executed while Madeen Portrait is active.");
    expect(job.byId.get(A.mog).cd).toBe(job.byId.get(A.madeen).cd);
    expect(job.byId.get(A.mog).recast).toBe(30);
    expect(play([A.red, A.mog], plain).placed[1].error).toEqual({ code: "status", status: status("moogle").index, stacks: 0 });
    const moogle = play([A.red, A.pomMuse, A.wingMotif, A.green, A.wingedMuse, A.blue, A.mog, A.red, A.mog]);
    expect(placed(moogle, A.mog).ok).toBe(true);
    expect(placed(moogle, A.mog, 1).error.code).toBe("notReady");
    // Fanged Muse's Madeen replaces a Moogle not used
    const steps = [A.red, A.pomMuse, A.wingMotif, A.green, A.wingedMuse, A.clawMotif, A.blue, A.clawedMuse, A.mawMotif, ...RGB, ...RGB, ...RGB, A.red, A.fangedMuse];
    const state = after(steps);
    expect(up(state, "madeen")).toBe(true);
    expect(up(state, "moogle")).toBe(false);
    // and a step that names Mog of the Ages plays Retribution of the Madeen then
    expect(play([...steps, A.red, A.mog]).placed.pop().action.id).toBe(A.madeen);
  });

  it("gives the Living Muses three charges on one recast, and Striking Muse two", () => {
    expect(tooltip(A.pomMuse)).toContain("Maximum Charges: 3");
    expect(tooltip(A.striking)).toContain("Maximum Charges: 2");
    for (const id of [A.wingedMuse, A.clawedMuse, A.fangedMuse]) {
      expect(job.byId.get(id).cd).toBe(job.byId.get(A.pomMuse).cd);
    }
    expect(job.byId.get(A.pomMuse)).toMatchObject({ charges: 3, recast: 40 });
    expect(job.byId.get(A.striking)).toMatchObject({ charges: 2, recast: 60 });
    // three muses in a row, the fourth waits for its charge
    const steps = [A.red, A.pomMuse, A.wingMotif, A.green, A.wingedMuse, A.clawMotif, A.blue, A.clawedMuse, A.mawMotif, A.red, A.fangedMuse];
    const result = play(steps);
    expect(result.placed.map((p) => p.ok)).toEqual([true, true, true, true, true, true, true, true, true, true, false]);
    expect(result.placed[10].error.code).toBe("notReady");
    // two Striking Muses with a hammer painted between them, the second without waiting
    const strikes = play([A.red, A.striking, A.stamp, A.brush, A.polishing, A.hammerMotif, A.green, A.striking]);
    expect(strikes.errors).toBe(0);
  });

  it("needs Hammer Time for each hammer, always a critical direct hit, in their order", () => {
    expect(tooltip(A.striking)).toContain("Render a mighty hammer, granting three stacks of Hammer Time.\nDuration: 30s");
    expect(tooltip(A.striking)).toContain("Can only be executed while in combat and when a hammer is painted on the Weapon Canvas.");
    expect(tooltip(A.stamp)).toContain("Deals unaspected damage as a critical direct hit with a potency of 560");
    expect(tooltip(A.stamp)).toContain("Can only be executed while under the effect of Hammer Time.");
    expect(tooltip(A.brush)).toContain("Combo Action: Hammer Stamp");
    expect(tooltip(A.polishing)).toContain("Combo Action: Hammer Brush");
    expect(tooltip(A.hammerMotif)).toContain("Cannot be executed while under the effect of Hammer Time.");
    expect(status("hammerTime")).toMatchObject({ stacks: 3, duration: 30 });
    expect(play([A.red, A.stamp]).placed[1].error).toEqual({ code: "status", status: status("hammerTime").index, stacks: 3 });
    const result = play([A.red, A.striking, A.stamp, A.brush, A.polishing, A.stamp]);
    expect(result.placed.map((p) => p.ok)).toEqual([true, true, true, true, true, false]);
    expect(result.placed.slice(2, 5).map((p) => p.potency)).toEqual([560, 580, 600]);
    expect(result.placed.slice(2, 5).map((p) => p.comboed)).toEqual([false, true, true]);
    // always critical and direct: more damage a point of potency than Fire in Red's
    const own = (p: PlacedStep) => p.damage / p.potency;
    expect(own(result.placed[2]) / own(result.placed[0])).toBeGreaterThan(1.5);
    // in their order: no Brush first; no Hammer Motif under Hammer Time; no Striking Muse before the pull
    expect(play([A.red, A.striking, A.brush]).placed[2].ok).toBe(false);
    expect(play([A.red, A.striking, A.hammerMotif]).placed[2].error).toEqual({ code: "status", status: status("hammerTime").index, stacks: 0, not: true });
    expect(play([A.red], job, [{ a: A.striking, at: -2 }]).placed[0].error).toEqual({ code: "combat" });
  });

  it("grants Starry Muse's four statuses, hastes the inspired spells and grants Rainbow Bright with the fifth stack", () => {
    const muse = tooltip(A.starryMuse);
    expect(muse).toContain("increasing damage dealt by self and nearby party members by 5%.\nDuration: 20s");
    expect(muse).toContain("Additional Effect: Grants Inspiration and 5 stacks of Hyperphantasia");
    expect(muse).toContain("Reduces cast time and recast time of Star Prism and aetherhue spells by 25%");
    expect(muse).toContain("Additional Effect: Grants Rainbow Bright upon consuming all 5 stacks of Hyperphantasia\nDuration: 30s");
    expect(muse).toContain("Additional Effect: Grants Starstruck\nDuration: 20s");
    expect(tooltip(A.prism)).toContain("Can only be executed while under the effect of Starstruck.");
    expect(tooltip(A.drip)).toContain("When Rainbow Bright is active, Rainbow Drip can be cast immediately and its recast timer is reduced.");
    expect(status("starryMuse")).toMatchObject({ duration: 20, damage: 1.05, party: "PCT.muse" });
    expect(status("hyperphantasia")).toMatchObject({ duration: 30, stacks: 5, haste: 25, emptied: "rainbowBright" });
    // the party's Starry Muse is not counted a second time
    expect(withoutOwnBuffs(job, [{ buff: "PCT.muse", first: 0 }, { buff: "AST.divination", first: 0 }]).map((b) => b.buff)).toEqual(["AST.divination"]);
    const steps = [A.red, A.starryMuse, A.prism, A.subtractive, A.yellow, A.magenta, A.cyan, A.striking, A.stamp, A.green, A.drip, A.drip, A.blue];
    const result = play(steps);
    expect(result.errors).toBe(0);
    const at = placed(result, A.starryMuse).at;
    for (const [id, lasts] of [["starryMuse", 20], ["starstruck", 20], ["subtractiveSpectrum", 30], ["hyperphantasia", 30]] as [string, number][]) {
      expect(spans(result, id)[0].from, id).toBeCloseTo(at, 6);
      expect(spans(result, id)[0].to, id).toBeLessThanOrEqual(at + lasts + 1e-6);
    }
    expect(spans(result, "starryMuse")[0].to).toBeCloseTo(at + 20, 6);
    // a Cyan-line spell and Star Prism 25% shorter, cast and global cooldown; a hammer not
    const [prism, yellow, magenta, stamp, green] = [A.prism, A.yellow, A.magenta, A.stamp, A.green].map((id) => placed(result, id));
    expect(yellow.at - prism.at).toBeCloseTo(time(2.5, 25), 6);
    expect(yellow.cast).toBeCloseTo(time(2.3, 25), 6);
    expect(magenta.at - yellow.at).toBeCloseTo(time(3.3, 25), 6);
    expect(green.at - stamp.at).toBeCloseTo(2.5, 6);
    // the fifth stack, Aero in Green's, grants Rainbow Bright
    expect(spans(result, "hyperphantasia")[0].to).toBeCloseTo(green.at, 6);
    expect(spans(result, "rainbowBright")[0].from).toBeCloseTo(green.at, 6);
    // Rainbow Drip under it: instant on a global cooldown of 2.5 s; without it a cast of 4 s on 6 s
    const [first, second] = [placed(result, A.drip), placed(result, A.drip, 1)];
    expect(first.cast).toBe(0);
    expect(second.at - first.at).toBeCloseTo(2.5, 6);
    expect(second.cast).toBeCloseTo(4, 6);
    expect(placed(result, A.blue).at - second.at).toBeCloseTo(6, 6);
    expect(spans(result, "rainbowBright")[0].to).toBeCloseTo(first.at, 6);
  });

  it("takes 4 s for a motif whatever the speed, and no cast before the pull", () => {
    expect(tooltip(A.wingMotif)).toContain("Cast immediately when used outside of combat.");
    expect(tooltip(A.wingMotif)).toContain("Recast timer cannot be affected by status effects or gear attributes.");
    expect(job.byId.get(A.wingMotif)).toMatchObject({ global: 4, cast: 3 });
    const fast = 3000;
    const quick = play([A.red, A.pomMuse, A.wingMotif, A.green], job, [], fast);
    expect(quick.errors).toBe(0);
    const motif = placed(quick, A.wingMotif);
    expect(motif.cast).toBeLessThan(3);
    expect(placed(quick, A.green).at - motif.at).toBeCloseTo(4, 6);
    // before the pull: no cast, and still its 4 s
    const before = play([A.red], job, [{ a: A.pomMuse, at: -6 }, { a: A.wingMotif, at: -4 }]);
    expect(before.errors).toBe(0);
    expect(placed(before, A.wingMotif).cast).toBe(0);
    expect(placed(before, A.red).at).toBeCloseTo(0, 6);
  });

  it("costs the MP of the game data, and makes no auto-attacks", () => {
    // every action the game data gives a cost in MP costs that much, and none else
    for (const action of job.actions.filter((a) => a.id > 0)) {
      const mp = raw.actions.find((r) => r.id === action.id).mp;
      const paid = action.cost.filter((c) => c.resource === resource("mp")).map((c) => c.amount);
      expect(paid, action.name.en).toEqual(mp ? [mp] : []);
    }
    expect(job.byId.get(A.red).cost).toContainEqual(expect.objectContaining({ resource: resource("mp"), amount: 300 }));
    expect(job.byId.get(A.cyan).cost).toContainEqual(expect.objectContaining({ resource: resource("mp"), amount: 400 }));
    expect(job.resources[resource("mp")]).toMatchObject(CASTER_MP);
    expect(simulate(job, exampleOf(job)).events.filter((e) => e.kind === "auto")).toEqual([]);
  });
});
