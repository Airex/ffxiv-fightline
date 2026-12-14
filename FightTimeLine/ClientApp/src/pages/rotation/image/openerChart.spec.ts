import { loadRotationJob } from "../../../core/Rotation/jobs";
import { RotationDoc, RotationJob } from "../../../core/Rotation/model";
import { simulate } from "../../../core/Rotation/simulate";
import { DRK, exampleOf, rotationOf } from "../../../core/Rotation/testing";
import { ChartStep, defaultGcds, gcdsPlaced, iconSizes, imageBuffs, OpenerChart, openerChart, roundSeconds, timeText } from "./openerChart";

const MCH = { queen: 16501, anchor: 16500, drill: 16498, clean: 7413, checkmate: 36980, doubleCheck: 36979, wildfire: 2878, field: 36982, blazing: 36978 };

/** The statuses drawn unless switched off. */
const onByDefault = (job: RotationJob) => new Set(imageBuffs(job).filter((b) => b.on).map((b) => b.status.id));
const listed = (job: RotationJob) => imageBuffs(job).map((b) => `${b.status.id}${b.on ? "" : " (off)"}`);

function chartOf(
  job: RotationJob,
  doc: RotationDoc,
  options: { gcds?: number; names?: boolean; buffs?: Set<string>; gcdSize?: number; weaveSize?: number } = {}
) {
  const result = simulate(job, doc);
  const chart = openerChart(job, result, doc, {
    gcds: options.gcds ?? defaultGcds(job, result, doc),
    names: options.names ?? true,
    buffs: options.buffs ?? onByDefault(job),
    gcdSize: options.gcdSize,
    weaveSize: options.weaveSize,
  });
  return { result, chart };
}

const gcdsOf = (chart: OpenerChart) => chart.steps.filter((s) => s.kind === "gcd");
const ids = (steps: ChartStep[]) => steps.map((s) => s.id);
/** The abilities drawn between two GCDs, by their numbers. */
const between = (chart: OpenerChart, from: number) => {
  const gcds = gcdsOf(chart);
  const left = gcds[from - 1].x;
  const right = gcds[from] ? gcds[from].x : Infinity;
  return chart.steps.filter((s) => s.kind === "weave" && s.x > left && s.x < right);
};

describe("the opener image", () => {
  let mch: RotationJob;
  let brd: RotationJob;
  let drk: RotationJob;
  let blm: RotationJob;
  let war: RotationJob;

  beforeAll(async () => {
    [mch, brd, drk, blm, war] = await Promise.all(["MCH", "BRD", "DRK", "BLM", "WAR"].map(loadRotationJob));
  });

  describe("the statuses it can draw", () => {
    it("are the job's own that raise damage or speed, and the potion; Wildfire too, and the Queen as the model says", () => {
      expect(listed(mch)).toEqual(["overheated", "wildfire", "queen", "medicated (off)"]);
    });

    it("never are party buffs, even the job's own", () => {
      const bard = listed(brd);
      expect(bard).toContain("ragingStrikes");
      expect(bard).toContain("medicated (off)");
      expect(bard).not.toContain("battleVoice");
      expect(bard).not.toContain("radiantFinale");
      expect(bard.some((id) => id.startsWith("battleVoice") || id.startsWith("radiantFinale"))).toBe(false);
    });

    it("leave out what the model says not to draw, and take in what it says to", () => {
      // the songs are party buffs in the game
      expect(listed(brd)).toEqual(["ragingStrikes", "armysMuse", "medicated (off)"]);
      // Enochian is up all fight
      expect(listed(blm)).not.toContain("enochian");
      expect(listed(blm)).toContain("leyLines");
      // Inner Release raises no number of its own, its stacks make Fell Cleave a critical direct hit
      expect(listed(war)).toEqual(["surgingTempest (off)", "innerRelease", "medicated (off)"]);
    });

    it("are off at first when the job keeps them up all fight", () => {
      expect(listed(drk)).toEqual(["darkside (off)", "medicated (off)"]);
    });
  });

  it("draws the Machinist's Standard Opener as its chart does", () => {
    const doc = exampleOf(mch, 0);
    const { result, chart } = chartOf(mch, doc);
    expect(result.errors).toBe(0);
    expect(chart.left).toBe(0);
    expect(chart.times.map((t) => t.text)).toEqual(["-5", "-2"]);
    expect(chart.steps.filter((s) => s.kind === "prepull").length).toBe(2);

    const gcds = gcdsOf(chart);
    expect(chart.gcds).toBe(15);
    expect(gcds.map((g) => g.number)).toEqual(Array.from({ length: 15 }, (_, i) => i + 1));
    expect(gcds[0].id).toBe(MCH.anchor);
    expect(gcds[14].id).toBe(MCH.clean);
    expect(ids(between(chart, 1))).toEqual([MCH.checkmate, MCH.doubleCheck]);

    // evenly spaced: the same room for every GCD whose abilities fit in the least of it
    expect(gcds[3].x - gcds[2].x).toBe(gcds[2].x - gcds[1].x);
    // the abilities above the rail, smaller than the GCDs on it, and two side by side take turns for their names
    const [checkmate, doubleCheck] = between(chart, 1);
    expect(checkmate.size).toBeLessThan(gcds[0].size);
    expect(checkmate.y).toBeLessThan(gcds[0].y);
    expect(checkmate.leader).toBeUndefined();
    expect(doubleCheck.leader).toBeDefined();
    expect(doubleCheck.nameY).toBeLessThan(checkmate.nameY);
    // the Pull line between what is before the pull and the first GCD
    const prepull = chart.steps.filter((s) => s.kind === "prepull");
    expect(prepull[1].x).toBeLessThan(chart.pull.x);
    expect(chart.pull.x).toBeLessThan(gcds[0].x);

    // Wildfire's line starts at Wildfire, with its icon
    const wildfire = chart.steps.find((s) => s.id === MCH.wildfire);
    const bar = chart.bars.find((b) => b.statusId === "wildfire");
    expect(bar).toBeDefined();
    expect(bar.x1).toBeCloseTo(wildfire.x, 6);
    expect(bar.icon).toBe(wildfire.icon);
    expect(bar.seconds).toBe(10);
    expect(bar.arrow).toBe(false);
    // the Queen's line starts at her call, with her icon and her name
    const queen = chart.steps.find((s) => s.id === MCH.queen);
    const out = chart.bars.find((b) => b.statusId === "queen");
    expect(out.x1).toBeCloseTo(queen.x, 6);
    expect(out.icon).toBe(queen.icon);
    expect(out.name.en).toBe("Automaton Queen");
    expect(chart.bars.map((b) => b.statusId)).toEqual(expect.arrayContaining(["overheated", "wildfire", "queen"]));
    // the image holds all of it
    expect(chart.width).toBeGreaterThan(gcds[14].x + gcds[14].size / 2);
    expect(chart.height).toBeGreaterThan(Math.max(...chart.bars.map((b) => b.y)));
  });

  it("draws the Bard's 2.49 opener with the potion before the pull, and the party buffs never", () => {
    const doc = exampleOf(brd, 1);
    expect(brd.def.openers[1].name).toBe("2.49 Standard Opener (comfy)");
    const all = new Set(imageBuffs(brd).map((b) => b.status.id));
    const { chart } = chartOf(brd, doc, { buffs: all });
    expect(chart.times.map((t) => t.text)).toEqual(["-0.7"]);
    expect(chart.buffsInRange).toContain("ragingStrikes");
    expect(chart.buffsInRange).toContain("medicated");
    expect(chart.buffsInRange).not.toContain("battleVoice");
    expect(chart.bars.some((b) => b.statusId === "battleVoice" || b.statusId === "radiantFinale")).toBe(false);
    // the potion lasts past the last ability drawn: an arrow to the edge, with its whole 30 s
    const potion = chart.bars.find((b) => b.statusId === "medicated");
    expect(potion.arrow).toBe(true);
    expect(potion.x2).toBe(chart.rail.x2);
    expect(potion.seconds).toBe(30);

    // the potion is not drawn unless switched on
    const plain = chartOf(brd, doc).chart;
    expect(plain.bars.some((b) => b.statusId === "medicated")).toBe(false);
    expect(plain.bars.some((b) => b.statusId === "ragingStrikes")).toBe(true);
  });

  it("draws the Warrior's Inner Release from its use", () => {
    const { result, chart } = chartOf(war, exampleOf(war));
    expect(result.errors).toBe(0);
    const use = chart.steps.find((s) => s.id === 7389);
    expect(use.kind).toBe("weave");
    const bar = chart.bars.find((b) => b.statusId === "innerRelease");
    expect(bar).toBeDefined();
    expect(bar.x1).toBeCloseTo(use.x, 6);
    expect(bar.icon).toBe(use.icon);
  });

  describe("how many GCDs it draws at first", () => {
    const combo = [DRK.hardSlash, DRK.syphon, DRK.souleater];
    const steps = Array.from({ length: 8 }, () => combo).flat();
    const count = (doc: RotationDoc) => defaultGcds(drk, simulate(drk, doc), doc);

    it("is the opener's GCDs when a loop comes after it", () => {
      expect(count(rotationOf(drk, steps, 6))).toBe(6);
    });

    it("is the first 15 without a loop, or with a loop from the first step", () => {
      expect(count(rotationOf(drk, steps))).toBe(15);
      expect(count(rotationOf(drk, steps, 0))).toBe(15);
    });

    it("is all of them when fewer are placed", () => {
      const doc = rotationOf(drk, combo);
      expect(count(doc)).toBe(3);
      expect(gcdsPlaced(simulate(drk, doc))).toBe(3);
      expect(count(rotationOf(drk, []))).toBe(0);
    });
  });

  describe("after the last GCD drawn", () => {
    // the loop starts with an ability
    const doc = () => rotationOf(drk, [DRK.hardSlash, DRK.syphon, DRK.edge, DRK.souleater, DRK.carve, DRK.hardSlash, DRK.syphon, DRK.souleater], 4);

    it("draws no ability of the loop after the opener's last GCD", () => {
      const { chart } = chartOf(drk, doc());
      expect(chart.gcds).toBe(3);
      expect(ids(chart.steps)).toEqual([DRK.hardSlash, DRK.syphon, DRK.edge, DRK.souleater]);
    });

    it("draws the abilities before the next GCD of the opener", () => {
      const { chart } = chartOf(drk, doc(), { gcds: 2 });
      expect(ids(chart.steps)).toEqual([DRK.hardSlash, DRK.syphon, DRK.edge]);
    });

    it("draws the loop's abilities once the image goes on into the loop", () => {
      const { chart } = chartOf(drk, doc(), { gcds: 4 });
      expect(ids(chart.steps)).toEqual([DRK.hardSlash, DRK.syphon, DRK.edge, DRK.souleater, DRK.carve, DRK.hardSlash]);
    });
  });

  it("leaves out a step that cannot be used, and counts it", () => {
    // Bloodspiller without Blood
    const { result, chart } = chartOf(drk, rotationOf(drk, [DRK.hardSlash, DRK.bloodspiller, DRK.syphon]));
    expect(result.errors).toBe(1);
    expect(chart.left).toBe(1);
    expect(ids(chart.steps)).toEqual([DRK.hardSlash, DRK.syphon]);
    expect(chart.steps.map((s) => s.number)).toEqual([1, 2]);
  });

  describe("time to x", () => {
    it("ends a line between the two abilities whose times it ends between", () => {
      // the potion, used 2 s before the pull, ends 28 s after it: between Heated Slug Shot and Heated Clean Shot
      const { result, chart } = chartOf(mch, exampleOf(mch, 0), { buffs: new Set(["medicated"]) });
      const span = result.spans.find((s) => mch.statuses[s.status].id === "medicated");
      const bar = chart.bars.find((b) => b.statusId === "medicated");
      expect(bar.arrow).toBe(false);
      expect(bar.seconds).toBe(30);
      const times = chart.steps.map((s) => ({ at: result.placed[s.index].at, x: s.x }));
      const before = times.filter((t) => t.at <= span.to).pop();
      const after = times.find((t) => t.at > span.to);
      expect(before.at).toBeLessThan(span.to);
      expect(bar.x2).toBeGreaterThan(before.x);
      expect(bar.x2).toBeLessThan(after.x);
      expect(bar.x2).toBeCloseTo(before.x + ((span.to - before.at) / (after.at - before.at)) * (after.x - before.x), 6);
    });

    it("draws an arrow to the edge for a line that lasts past the last ability drawn", () => {
      // up to the first Blazing Shot: Wildfire lasts on
      const { chart } = chartOf(mch, exampleOf(mch, 0), { gcds: 7 });
      expect(gcdsOf(chart)[6].id).toBe(MCH.blazing);
      const bar = chart.bars.find((b) => b.statusId === "wildfire");
      expect(bar.arrow).toBe(true);
      expect(bar.x2).toBe(chart.rail.x2);
      expect(bar.seconds).toBe(10);
    });

    it("gives a held or waiting step no more room than any other: the order only", () => {
      const steps = [DRK.hardSlash, DRK.syphon, DRK.souleater];
      const plain = chartOf(drk, rotationOf(drk, steps)).chart;
      const held = rotationOf(drk, steps);
      held.steps[1] = { a: DRK.syphon, t: 20 };
      const { result, chart } = chartOf(drk, held);
      expect(result.placed[1].at).toBeGreaterThanOrEqual(20);
      expect(chart.steps.map((s) => s.x)).toEqual(plain.steps.map((s) => s.x));
      expect(chart.width).toBe(plain.width);
    });
  });

  describe("the sizes of the icons", () => {
    /** The icons after the pull, left to right: none may overlap another. */
    const overlaps = (chart: OpenerChart) => {
      const icons = chart.steps.filter((s) => s.kind !== "prepull").sort((a, b) => a.x - b.x);
      return icons.slice(1).filter((s, k) => icons[k].x + icons[k].size / 2 > s.x - s.size / 2 + 1e-6).map((s) => s.name.en);
    };

    it("are 48 for a GCD and 32 for an oGCD at first, an ability before the pull as an oGCD", () => {
      const { chart } = chartOf(mch, exampleOf(mch, 0));
      expect(new Set(gcdsOf(chart).map((s) => s.size))).toEqual(new Set([48]));
      expect(new Set(chart.steps.filter((s) => s.kind !== "gcd").map((s) => s.size))).toEqual(new Set([32]));
      expect(overlaps(chart)).toEqual([]);
    });

    it("give a GCD cast before the pull the size of a GCD", () => {
      // Dark Knight's Unmend, before the pull
      const { chart } = chartOf(drk, exampleOf(drk), { gcdSize: 56, weaveSize: 28 });
      const prepull = chart.steps.filter((s) => s.kind === "prepull");
      expect(prepull.map((s) => [s.id, s.size])).toEqual([[DRK.tbn, 28], [DRK.unmend, 56], [-1, 28]]);
      // their tops in line
      expect(new Set(prepull.map((s) => s.y)).size).toBe(1);
    });

    it("widen a gap that holds two oGCDs when the oGCDs are larger, and nothing overlaps", () => {
      const small = chartOf(mch, exampleOf(mch, 0)).chart;
      const large = chartOf(mch, exampleOf(mch, 0), { weaveSize: 48 }).chart;
      expect(between(large, 1).map((s) => s.size)).toEqual([48, 48]);
      const gap = (chart: OpenerChart) => gcdsOf(chart)[1].x - gcdsOf(chart)[0].x;
      expect(gap(large)).toBeGreaterThan(gap(small));
      expect(overlaps(large)).toEqual([]);
      // larger GCDs too, and without names, where the GCDs stand closest
      expect(overlaps(chartOf(mch, exampleOf(mch, 0), { gcdSize: 72, weaveSize: 56, names: false }).chart)).toEqual([]);
      // a larger GCD stays below the oGCDs' names
      const tall = chartOf(mch, exampleOf(mch, 0), { gcdSize: 72, weaveSize: 20 }).chart;
      const weave = between(tall, 1)[0];
      expect(gcdsOf(tall)[0].y).toBeGreaterThanOrEqual(weave.nameY + 34);
    });

    it("keep an oGCD no larger than a GCD, and within their bounds", () => {
      expect(iconSizes()).toEqual({ gcd: 48, weave: 32 });
      expect(iconSizes(40, 56)).toEqual({ gcd: 40, weave: 40 });
      expect(iconSizes(10, 100)).toEqual({ gcd: 32, weave: 32 });
      expect(iconSizes(100, 10)).toEqual({ gcd: 72, weave: 20 });
      expect(iconSizes(NaN, NaN)).toEqual({ gcd: 48, weave: 32 });
      const { chart } = chartOf(mch, exampleOf(mch, 0), { gcdSize: 40, weaveSize: 56 });
      expect(new Set(chart.steps.map((s) => s.size))).toEqual(new Set([40]));
    });
  });

  it("is smaller without the names", () => {
    const doc = exampleOf(mch, 0);
    const named = chartOf(mch, doc).chart;
    const bare = chartOf(mch, doc, { names: false }).chart;
    expect(bare.height).toBeLessThan(named.height);
    expect(bare.rail.x2).toBeLessThan(named.rail.x2);
    expect(bare.steps.every((s) => !s.leader)).toBe(true);
  });

  it("writes seconds before the pull and lengths as the charts do", () => {
    expect([-5, -2, -0.7, -3.6, -1.75, -0.04].map(timeText)).toEqual(["-5", "-2", "-0.7", "-3.6", "-1.8", "0"]);
    expect([10, 20, 16.1, 7.5, 9.96, 30].map(roundSeconds)).toEqual([10, 20, 16, 7.5, 10, 30]);
  });
});
