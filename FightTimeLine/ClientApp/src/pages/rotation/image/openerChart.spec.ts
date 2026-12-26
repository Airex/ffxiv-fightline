import { loadRotationJob, ROTATION_JOBS } from "../../../core/Rotation/jobs";
import { LATE_WEAVE, RotationDoc, RotationJob } from "../../../core/Rotation/model";
import { simulate } from "../../../core/Rotation/simulate";
import { DRK, exampleOf, rotationOf } from "../../../core/Rotation/testing";
import { ChartStep, defaultGcds, gcdsPlaced, HEADER_HEIGHT, iconSizes, imageBuffs, OpenerChart, openerChart, roundSeconds, timeText } from "./openerChart";

const MCH = { queen: 16501, anchor: 16500, drill: 16498, clean: 7413, checkmate: 36980, doubleCheck: 36979, wildfire: 2878, field: 36982, blazing: 36978 };

/** The statuses drawn unless switched off. */
const onByDefault = (job: RotationJob) => new Set(imageBuffs(job).filter((b) => b.on).map((b) => b.status.id));
const listed = (job: RotationJob) => imageBuffs(job).map((b) => `${b.status.id}${b.on ? "" : " (off)"}`);

function chartOf(
  job: RotationJob,
  doc: RotationDoc,
  options: { gcds?: number; names?: boolean; buffs?: Set<string>; gcdSize?: number; weaveSize?: number; header?: boolean; tight?: boolean } = {}
) {
  const result = simulate(job, doc);
  const chart = openerChart(job, result, doc, {
    gcds: options.gcds ?? defaultGcds(job, result, doc),
    names: options.names ?? true,
    buffs: options.buffs ?? onByDefault(job),
    gcdSize: options.gcdSize,
    weaveSize: options.weaveSize,
    ...("header" in options ? { header: options.header } : {}),
    ...("tight" in options ? { tight: options.tight } : {}),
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
  let smn: RotationJob;

  beforeAll(async () => {
    [mch, brd, drk, blm, war, smn] = await Promise.all(["MCH", "BRD", "DRK", "BLM", "WAR", "SMN"].map(loadRotationJob));
  });

  it("has the numbers it is given at their abilities, and is the same as ever without them", () => {
    const doc = exampleOf(drk);
    const result = simulate(drk, doc);
    const options = { gcds: 6, names: true, buffs: onByDefault(drk) };
    const plain = openerChart(drk, result, doc, options);
    expect(plain.steps.some((s) => "mark" in s)).toBe(false);
    expect(openerChart(drk, result, doc, { ...options, marks: new Map() })).toEqual(plain);

    const [before, first] = [plain.steps[0].index, plain.steps.find((s) => s.kind === "gcd").index];
    const marked = openerChart(drk, result, doc, { ...options, marks: new Map([[before, 1], [first, 2], [9999, 3]]) });
    expect(marked.steps.filter((s) => s.mark).map((s) => [s.index, s.mark])).toEqual([[before, 1], [first, 2]]);
    // nothing else moves
    expect({ ...marked, steps: marked.steps.map(({ mark, ...s }) => s) }).toEqual(plain);
  });

  describe("the statuses it can draw", () => {
    it("are every status of the job, in its order; those that raise damage or speed on at first, Wildfire and the Queen among them", () => {
      expect(listed(mch)).toEqual([
        "reassembled (off)", "overheated", "hypercharged (off)", "fullMetalMachinist (off)", "excavatorReady (off)", "wildfire", "queen", "bioblaster (off)", "medicated (off)",
      ]);
      expect([...onByDefault(mch)]).toEqual(["overheated", "wildfire", "queen"]);
    });

    it("take in the party buffs the job gives, and its procs, off at first", () => {
      const bard = listed(brd);
      expect(bard).toContain("ragingStrikes");
      expect(bard).toContain("battleVoice (off)");
      expect(bard).toContain("radiantFinale (off)");
      expect(bard).toContain("barrage (off)");
      expect(bard).toContain("hawksEye (off)");
      expect(bard).toContain("medicated (off)");
    });

    it("leave out the hidden ones", () => {
      const summoner = imageBuffs(smn).map((b) => b.status.id);
      expect(summoner).not.toContain("nextBahamut");
      expect(summoner).not.toContain("ifrit");
      expect(summoner.length).toBe(smn.statuses.filter((s) => !s.hidden).length);
    });

    it("are on at first as the model says, against the rule", () => {
      // the songs are party buffs in the game
      expect([...onByDefault(brd)]).toEqual(["ragingStrikes", "armysMuse"]);
      expect(listed(brd)).toContain("minuet (off)");
      // Enochian is up all fight
      expect(listed(blm)).toContain("enochian (off)");
      expect(listed(blm)).toContain("leyLines");
      // Inner Release raises no number of its own, its stacks make Fell Cleave a critical direct hit
      expect([...onByDefault(war)]).toEqual(["innerRelease"]);
      expect(listed(war)).toContain("surgingTempest (off)");
    });

    it("are off at first when the job keeps them up all fight, and the potion", () => {
      expect(listed(drk)).toContain("darkside (off)");
      expect(listed(drk)).toContain("medicated (off)");
      expect(onByDefault(drk).size).toBe(0);
    });
  });

  it("draws damage over time once it is switched on, with the icon of its ability", async () => {
    const sam = await loadRotationJob("SAM");
    expect(listed(sam)).toContain("higanbana (off)");
    const doc = exampleOf(sam);
    const result = simulate(sam, doc);
    const bar = chartOf(sam, doc, { buffs: new Set(["higanbana"]) }).chart.bars[0];
    const higanbana = sam.actions.find((a) => a.name.en === "Higanbana");
    expect(result.placed.some((p) => p.action === higanbana)).toBe(true);
    expect(bar.statusId).toBe("higanbana");
    expect(bar.icon).toBe(higanbana.icon);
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

    // evenly spaced: the same room for every GCD with no ability after it, and for every one with
    // one or two (one woven alone has the room of two, to stand early or late in it)
    const rooms = (woven: number[]) =>
      new Set(gcds.slice(0, -1).flatMap((g, k) => (woven.includes(between(chart, k + 1).length) ? [gcds[k + 1].x - g.x] : [])));
    expect(rooms([0]).size).toBe(1);
    expect(rooms([1, 2]).size).toBe(1);
    expect([...rooms([1, 2])][0]).toBeGreaterThan([...rooms([0])][0]);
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

  it("draws the Bard's 2.49 opener with the potion before the pull, and the party buffs when switched on", () => {
    const doc = exampleOf(brd, 1);
    expect(brd.def.openers[1].name).toBe("2.49 Standard Opener (comfy)");
    const all = new Set(imageBuffs(brd).map((b) => b.status.id));
    const { chart } = chartOf(brd, doc, { buffs: all });
    expect(chart.times.map((t) => t.text)).toEqual(["-0.7"]);
    expect(chart.buffsInRange).toContain("ragingStrikes");
    expect(chart.buffsInRange).toContain("medicated");
    expect(chart.buffsInRange).toContain("battleVoice");
    expect(chart.bars.some((b) => b.statusId === "battleVoice")).toBe(true);
    // Battle Voice's line starts at its use, with its icon
    const voice = chart.bars.find((b) => b.statusId === "battleVoice");
    const use = chart.steps.find((s) => s.icon === voice.icon);
    expect(use).toBeDefined();
    expect(voice.x1).toBeCloseTo(use.x, 6);
    // the potion lasts past the last ability drawn: an arrow to the edge, with its whole 30 s
    const potion = chart.bars.find((b) => b.statusId === "medicated");
    expect(potion.arrow).toBe(true);
    expect(potion.x2).toBe(chart.rail.x2);
    expect(potion.seconds).toBe(30);

    // the potion is not drawn unless switched on
    const plain = chartOf(brd, doc).chart;
    expect(plain.bars.some((b) => b.statusId === "medicated")).toBe(false);
    expect(plain.bars.some((b) => b.statusId === "ragingStrikes")).toBe(true);
    // nor the party buffs
    expect(plain.bars.some((b) => b.statusId === "battleVoice" || b.statusId === "radiantFinale")).toBe(false);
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

  describe("an ability woven alone", () => {
    const steps = [DRK.hardSlash, DRK.edge, DRK.syphon, DRK.carve, DRK.edge, DRK.souleater];
    const doc = (late: boolean) => {
      const made = rotationOf(drk, steps);
      if (late) {
        made.steps[1] = { a: DRK.edge, o: { [LATE_WEAVE]: true } };
      }
      return made;
    };
    const gap = (chart: OpenerChart, from: number) => gcdsOf(chart)[from].x - gcdsOf(chart)[from - 1].x;

    it("has the room of two, and stands left of the middle of its gap when used early, right of it when late", () => {
      const early = chartOf(drk, doc(false));
      const late = chartOf(drk, doc(true));
      expect(late.result.errors).toBe(0);
      expect(late.result.placed[1].late).toBe(true);
      for (const { chart } of [early, late]) {
        // one ability in the first gap, two in the second: the same room
        expect(between(chart, 1).length).toBe(1);
        expect(between(chart, 2).length).toBe(2);
        expect(gap(chart, 1)).toBe(gap(chart, 2));
      }
      const middle = (chart: OpenerChart) => (gcdsOf(chart)[0].x + gcdsOf(chart)[1].x) / 2;
      expect(between(early.chart, 1)[0].x).toBeLessThan(middle(early.chart));
      expect(between(late.chart, 1)[0].x).toBeGreaterThan(middle(late.chart));
      // the two woven side by side stand as they did
      expect(between(late.chart, 2).map((s) => s.x)).toEqual(between(early.chart, 2).map((s) => s.x));
      expect(late.chart.width).toBe(early.chart.width);
    });
  });

  describe("two abilities whose second is woven late", () => {
    const steps = [DRK.hardSlash, DRK.carve, DRK.edge, DRK.syphon, DRK.rampart, DRK.edge, DRK.souleater];
    const doc = (late: boolean) => {
      const made = rotationOf(drk, steps);
      if (late) {
        made.steps[2] = { a: DRK.edge, o: { [LATE_WEAVE]: true } };
      }
      return made;
    };
    const gap = (chart: OpenerChart, from: number) => gcdsOf(chart)[from].x - gcdsOf(chart)[from - 1].x;

    it("have the room of three, in its first and third places, so the space between them shows", () => {
      const early = chartOf(drk, doc(false));
      const late = chartOf(drk, doc(true));
      expect(late.result.errors).toBe(0);
      expect(late.result.placed[2].late).toBe(true);
      expect(late.result.placed[1].late).toBeUndefined();
      const [first, second] = between(late.chart, 1);
      const [earlyFirst, earlySecond] = between(early.chart, 1);
      // twice as far apart as two side by side, around the middle of the gap
      expect(second.x - first.x).toBeCloseTo(2 * (earlySecond.x - earlyFirst.x), 6);
      const middle = (chart: OpenerChart) => (gcdsOf(chart)[0].x + gcdsOf(chart)[1].x) / 2;
      expect((first.x + second.x) / 2).toBeCloseTo(middle(late.chart), 6);
      expect(gap(late.chart, 1)).toBeGreaterThanOrEqual(gap(late.chart, 2));
      // their names take turns, as for any two
      expect(first.leader).toBeUndefined();
      expect(second.leader).toBeDefined();
    });

    it("leave a pair used early side by side, as it was", () => {
      const early = chartOf(drk, doc(false));
      const late = chartOf(drk, doc(true));
      expect(early.result.placed[2].late).toBeUndefined();
      expect(gap(early.chart, 1)).toBe(gap(early.chart, 2));
      // the early pair of the second gap stands the same in both
      const spacing = (chart: OpenerChart, k: number) => between(chart, k)[1].x - between(chart, k)[0].x;
      expect(spacing(late.chart, 2)).toBeCloseTo(spacing(early.chart, 1), 6);
      expect(spacing(early.chart, 2)).toBeCloseTo(spacing(early.chart, 1), 6);
    });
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

  it("starts at the top without the title, everything else in its place", () => {
    const doc = exampleOf(mch, 0);
    const titled = chartOf(mch, doc).chart;
    const bare = chartOf(mch, doc, { header: false }).chart;
    const up = titled.timeY - bare.timeY;
    expect([titled.timeY, bare.timeY]).toEqual([HEADER_HEIGHT, 16]);
    // every vertical place is that much higher, and the chart that much lower: nothing else differs
    const moved = (chart: OpenerChart): OpenerChart => ({
      ...chart,
      height: chart.height - up,
      timeY: chart.timeY - up,
      numberY: chart.numberY - up,
      pull: { ...chart.pull, y1: chart.pull.y1 - up, y2: chart.pull.y2 - up },
      rail: { ...chart.rail, y: chart.rail.y - up },
      steps: chart.steps.map((s) => ({
        ...s, y: s.y - up, nameY: s.nameY - up, ...(s.leader ? { leader: { y1: s.leader.y1 - up, y2: s.leader.y2 - up } } : {}),
      })),
      bars: chart.bars.map((b) => ({ ...b, y: b.y - up, top: b.top - up })),
    });
    expect(titled.bars.length).toBeGreaterThan(0);
    expect(bare).toEqual(moved(titled));
    // the image asks for nothing, and has its title
    expect(chartOf(mch, doc, { header: true }).chart).toEqual(titled);
  });

  describe("asked to be tight", () => {
    const steps = [DRK.hardSlash, DRK.edge, DRK.syphon, DRK.carve, DRK.rampart, DRK.souleater, DRK.hardSlash];
    const gap = (chart: OpenerChart, from: number) => gcdsOf(chart)[from].x - gcdsOf(chart)[from - 1].x;
    /** The pairs that cover each other, by the ends of their boxes. */
    const covered = (boxes: { from: number; to: number; name: string }[]) => {
      const sorted = [...boxes].sort((a, b) => a.from - b.from);
      return sorted.slice(1).filter((s, k) => sorted[k].to > s.from + 1e-6).map((s) => s.name);
    };
    const icons = (chart: OpenerChart) =>
      covered(chart.steps.map((s) => ({ from: s.x - s.size / 2, to: s.x + s.size / 2, name: s.name.en })));
    const levels = (chart: OpenerChart) => new Set(chart.steps.map((s) => s.nameY));
    const namesCovered = (chart: OpenerChart) => [...levels(chart)].flatMap((y) =>
      covered(chart.steps.filter((s) => s.nameY === y).map((s) => ({ from: s.x - s.nameWidth / 2, to: s.x + s.nameWidth / 2, name: s.name.en }))));
    const inOrder = (chart: OpenerChart) => [...chart.steps].sort((a, b) => a.x - b.x).map((s) => s.index);

    it("is the same as ever when it is not", () => {
      for (const [job, doc] of [[mch, exampleOf(mch, 0)], [brd, exampleOf(brd, 1)], [war, exampleOf(war)], [drk, exampleOf(drk)]] as const) {
        for (const names of [true, false]) {
          expect(chartOf(job, doc, { names, tight: false }).chart).toEqual(chartOf(job, doc, { names }).chart);
        }
      }
      // the numbers of today: the images people made stay the same
      const { chart } = chartOf(mch, exampleOf(mch, 0));
      expect([chart.width, chart.height, chart.pull.x, chart.rail.x2]).toEqual([2164, 454, 230, 2132]);
      expect(gcdsOf(chart).slice(0, 4).map((s) => s.x)).toEqual([284, 412, 540, 652]);
    });

    it("has the names of the GCDs on two levels in turn, the lower with a line up to its icon, and what is under them lower", () => {
      const doc = exampleOf(mch, 0);
      const usual = chartOf(mch, doc).chart;
      const { chart } = chartOf(mch, doc, { tight: true });
      expect(chart.width).toBeLessThan(usual.width);
      const [first, second, third] = gcdsOf(chart);
      expect([first.nameY, third.nameY, first.leader]).toEqual([gcdsOf(usual)[0].nameY, first.nameY, undefined]);
      expect(second.nameY).toBe(first.nameY + 34);
      expect(second.leader).toEqual({ y1: second.y + second.size, y2: second.nameY });
      const down = chart.numberY - usual.numberY;
      expect(down).toBe(34);
      expect(chart.height).toBe(usual.height + down);
      expect(chart.bars.map((b) => [b.statusId, b.seconds, b.arrow, b.y - down, b.top - down]))
        .toEqual(usual.bars.map((b) => [b.statusId, b.seconds, b.arrow, b.y, b.top]));
      expect(chart.times.map((t) => t.text)).toEqual(usual.times.map((t) => t.text));
    });

    it("draws every step of the usual one in the same order, and nothing covers anything else, for every opener", async () => {
      for (const name of ROTATION_JOBS) {
        const job = await loadRotationJob(name);
        job.def.openers.forEach((_, index) => {
          const doc = exampleOf(job, index);
          for (const names of [true, false]) {
            const usual = chartOf(job, doc, { names }).chart;
            const sizes = names ? {} : { gcdSize: 34, weaveSize: 24 };
            const { chart } = chartOf(job, doc, { names, tight: true, ...sizes });
            const what = `${name} ${index} ${names}`;
            expect(chart.width, what).toBeLessThan(usual.width);
            expect(inOrder(chart), what).toEqual(inOrder(usual));
            expect(chart.steps.map((s) => s.index), what).toEqual(usual.steps.map((s) => s.index));
            expect(icons(chart), what).toEqual([]);
            expect(names ? namesCovered(chart) : [], what).toEqual([]);
          }
        });
      }
    });

    it("moves three abilities woven side by side apart, so that the names of the first and the third do not meet", () => {
      const three = [DRK.hardSlash, DRK.carve, DRK.rampart, DRK.reprisal, DRK.syphon, DRK.edge, DRK.souleater];
      const doc = rotationOf(drk, three);
      const { result } = chartOf(drk, doc);
      // the simulation has room for two here: the chart does not count on it
      const all = { ...result, placed: result.placed.map((p, i) => ({ ...p, ok: true, at: i })) };
      const chart = openerChart(drk, all, doc, { gcds: 3, names: true, buffs: new Set(), tight: true });
      expect(between(chart, 1)).toHaveLength(3);
      expect(between(chart, 1).map((s) => !!s.leader)).toEqual([false, true, false]);
      expect([icons(chart), namesCovered(chart)]).toEqual([[], []]);
    });

    it("gives a GCD with nothing woven after it no more than its icon without names, and one ability the room of one", () => {
      const { chart } = chartOf(drk, rotationOf(drk, steps), { tight: true, names: false, gcdSize: 34, weaveSize: 24 });
      expect(between(chart, 3)).toEqual([]);
      expect(gap(chart, 3)).toBe(34 + 6);
      expect(gap(chart, 1)).toBe(34 + 6 + 24 + 6);
      expect(between(chart, 1)[0].x).toBe((gcdsOf(chart)[0].x + gcdsOf(chart)[1].x) / 2);
      expect(gap(chart, 2)).toBe(34 + 6 + 24 + 4 + 24 + 6);
    });

    it("gives a column before the pull its icon and a little more without names", () => {
      const { chart } = chartOf(drk, exampleOf(drk), { tight: true, names: false, gcdSize: 34, weaveSize: 24 });
      const [tbn, unmend, potion] = chart.steps.filter((s) => s.kind === "prepull");
      expect([tbn.size, unmend.size, potion.size]).toEqual([24, 34, 24]);
      expect([unmend.x - tbn.x, potion.x - unmend.x]).toEqual([(34 + 44) / 2, (44 + 34) / 2]);
      expect(chart.pull.x).toBeGreaterThan(potion.x + potion.size / 2);
    });

    it("keeps the room of two for an ability woven late, on its late side", () => {
      const late = rotationOf(drk, steps);
      late.steps[1] = { a: DRK.edge, o: { [LATE_WEAVE]: true } };
      for (const names of [true, false]) {
        const { result, chart } = chartOf(drk, late, { tight: true, names });
        expect(result.placed[1].late).toBe(true);
        expect(gap(chart, 1)).toBe(gap(chart, 2));
        expect(gap(chart, 1)).toBeGreaterThan(gap(chartOf(drk, rotationOf(drk, steps), { tight: true, names }).chart, 1));
        expect(between(chart, 1)[0].x).toBeGreaterThan((gcdsOf(chart)[0].x + gcdsOf(chart)[1].x) / 2);
      }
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
