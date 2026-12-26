import { loadRotationJob } from "../../core/Rotation/jobs";
import { POTION, RotationDoc, RotationJob } from "../../core/Rotation/model";
import { releaseHolds } from "../../core/Rotation/edit";
import { simulate } from "../../core/Rotation/simulate";
import { DRK as A, exampleOf, rotationOf } from "../../core/Rotation/testing";
import { defOf, partyBuff } from "../../core/Rotation/partyBuffs";
import { partyStatusIcon } from "../../core/Rotation/statusIcons";
import {
  burstBands, clock, clockTenths, damageBars, DEFAULT_VIEW, downtimeBands, dropIndex, effectParts, errorText, gapDrop, gaugeCharts, makeScale, partyLanes, readView, seconds, VIEW_OPTIONS,
  shownEnd, statusLanes, StepBox, stepBoxes, ticks, toTime, toX, valueAt, warningsOf, wastedToTell,
} from "./rotation.view";

describe("rotation page view model", () => {
  let job: RotationJob;
  beforeAll(async () => {
    job = await loadRotationJob("DRK");
  });

  it("reads the stored view, whatever is stored", () => {
    expect(readView(null)).toEqual(DEFAULT_VIEW);
    expect(readView({ names: false, damage: "no", extra: 1 })).toEqual({ ...DEFAULT_VIEW, names: false });
  });

  it("has the status icons on for a view stored before there were any, and off once they are switched off", () => {
    expect(DEFAULT_VIEW.statusIcons).toBe(true);
    expect(readView({ names: true, statuses: true, party: true, gauges: true, damage: true, repeats: true, bursts: true, holds: false }).statusIcons).toBe(true);
    expect(readView({ statusIcons: false }).statusIcons).toBe(false);
  });

  it("has the notes on abilities on for a view stored before there were any, and off once they are switched off", () => {
    expect(DEFAULT_VIEW.notes).toBe(true);
    expect(readView({ names: true, holds: false }).notes).toBe(true);
    expect(readView({ notes: false }).notes).toBe(false);
    const keys = VIEW_OPTIONS.map((o) => o.key);
    expect(keys.indexOf("notes")).toBe(keys.indexOf("holds") + 1);
  });

  it("writes the time of a hold as a clock with tenths", () => {
    expect(clockTenths(83.44)).toBe("1:23.4");
    expect(clockTenths(5)).toBe("0:05.0");
    expect(clockTenths(59.96)).toBe("1:00.0");
    expect(clockTenths(600.1)).toBe("10:00.1");
  });

  it("writes times as a clock after the pull and in seconds before it", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(65.4)).toBe("1:05");
    expect(clock(599.99)).toBe("9:59");
    expect(clock(-3)).toBe("-3");
    expect(seconds(12.449)).toBe("12.4");
  });

  it("makes room before the pull and keeps two abilities apart at any zoom", () => {
    const scale = makeScale(44, -3, 21.5, 0.65);
    expect(scale.before).toBe(5);
    expect(toX(scale, 0)).toBe(220);
    expect(toTime(scale, toX(scale, 7.25))).toBeCloseTo(7.25, 10);
    expect(scale.weave).toBeLessThanOrEqual(0.65 * 44);
    expect(makeScale(44, -12, 20, 0.65).before).toBe(14);
    const small = makeScale(14, 0, 600, 0.65);
    expect(small.weave).toBe(14);
    expect(small.gcd).toBeGreaterThan(small.weave);
  });

  it("labels the axis in round steps, and every second before the pull", () => {
    const axis = ticks(makeScale(44, -3, 21.5, 0.65));
    expect(axis.filter((t) => t.label).map((t) => t.label).slice(0, 7)).toEqual(["-4", "-3", "-2", "-1", "0:05", "0:10", "0:15"]);
    expect(axis.find((t) => t.time === 0).label).toBe("");
    // zoomed out: a label every five seconds, none for single seconds before the pull
    const far = ticks(makeScale(14, 0, 600, 0.65)).filter((t) => t.label).map((t) => t.label);
    expect(far.slice(0, 3)).toEqual(["0:05", "0:10", "0:15"]);
    expect(far).toContain("1:00");
  });

  it("places each step at its time, numbers the weaponskills and alternates the weaves", () => {
    const result = simulate(job, exampleOf(job));
    const scale = makeScale(44, -3, result.end, 0.65);
    const boxes = stepBoxes(result, scale, true);
    expect(boxes.length).toBe(result.placed.length);
    const hard = boxes.find((b) => b.placed.action.id === A.hardSlash);
    expect(hard.x).toBeCloseTo(toX(scale, 1.5), 6);
    expect(hard.number).toBe(1);
    expect(hard.rail).toBeCloseTo(2.5 * 44, 6);
    expect(boxes.filter((b) => b.number).map((b) => b.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    // Salted Earth then Edge of Shadow after Disesteem: on two levels
    const salted = boxes.findIndex((b) => b.placed.action.id === A.saltedEarth);
    expect([boxes[salted].lane, boxes[salted + 1].lane]).toEqual([0, 1]);
    // Unmend before the pull has no number
    expect(boxes.find((b) => b.placed.action.id === A.unmend).number).toBe(0);
  });

  it("leaves the repeats of the loop out when they are hidden", () => {
    const doc = rotationOf(job, [A.hardSlash, A.syphon, A.souleater], 0);
    doc.settings.fight = 30;
    const result = simulate(job, doc);
    const scale = makeScale(44, 0, result.end, 0.65);
    expect(stepBoxes(result, scale, true).length).toBe(12);
    expect(stepBoxes(result, scale, false).length).toBe(3);
  });

  describe("where the track ends", () => {
    /** A three-step loop from the pull, played to the end of a fight of `fight` seconds. */
    const looped = (fight: number) => {
      const doc = rotationOf(job, [A.hardSlash, A.syphon, A.souleater], 0);
      doc.settings.fight = fight;
      return simulate(job, doc);
    };

    it("is the end of the fight while the repeats are shown", () => {
      const result = looped(30);
      expect(result.loop.passes).toBeGreaterThan(1);
      expect(shownEnd(result, true)).toBe(result.end);
    });

    it("is where the second pass starts when the repeats are hidden", () => {
      const result = looped(30);
      const second = result.placed.find((p) => p.pass === 1);
      expect(shownEnd(result, false)).toBeCloseTo(second.at, 6);
      expect(shownEnd(result, false)).toBeLessThan(result.end);
      // never after the end of the fight
      expect(shownEnd({ ...result, loop: { ...result.loop, period: 1000 } }, false)).toBe(result.end);
    });

    it("is the end of the fight without a loop, or with a single pass", () => {
      const open = simulate(job, rotationOf(job, [A.hardSlash, A.syphon]));
      expect(open.loop).toBeUndefined();
      expect(shownEnd(open, false)).toBe(open.end);
      const once = looped(5);
      expect(once.loop.passes).toBe(1);
      expect(shownEnd(once, false)).toBe(once.end);
    });

    it("stops the rail of the last weaponskill drawn there", () => {
      const result = looped(30);
      const scale = makeScale(44, 0, result.end, 0.65);
      const boxes = stepBoxes(result, scale, false);
      const last = boxes[boxes.length - 1];
      expect(last.placed.action.id).toBe(A.souleater);
      expect(last.x + last.rail).toBeLessThanOrEqual(toX(scale, shownEnd(result, false)) + 1e-6);
    });
  });

  describe("steps that cannot be used", () => {
    /** The boxes of a rotation at the default zoom, with the default animation lock of 0.5 s. */
    const boxesOf = (doc: RotationDoc, pps = 44) => {
      const result = simulate(job, doc);
      return stepBoxes(result, makeScale(pps, 0, result.end, 0.5), true);
    };
    const levels = (boxes: StepBox[]) => boxes.map((b) => [b.placed.action?.id ?? 0, b.placed.at, b.placed.ok, b.stack]);

    it("raise an ability pressed where a used one is drawn, a level for each", () => {
      // Shadowbringer needs Darkside: pressed at 0.5 s twice, where Rampart is used
      const boxes = boxesOf(rotationOf(job, [A.hardSlash, A.shadowbringer, A.shadowbringer, A.rampart]));
      expect(levels(boxes)).toEqual([
        [A.hardSlash, 0, true, 0],
        [A.shadowbringer, 0.5, false, 1],
        [A.shadowbringer, 0.5, false, 2],
        [A.rampart, 0.5, true, 0],
      ]);
    });

    it("leave an ability that covers nothing on its row", () => {
      // a third weave at 1.5 s: Reprisal is 0.5 s before it, the next weaponskill is on the other row
      const boxes = boxesOf(rotationOf(job, [A.hardSlash, A.rampart, A.reprisal, A.oblation, A.hardSlash]));
      const oblation = boxes.find((b) => b.placed.action.id === A.oblation);
      expect(oblation.placed.ok).toBe(false);
      expect(oblation.placed.at).toBeCloseTo(1.5, 6);
      expect(boxes.map((b) => b.stack)).toEqual([0, 0, 0, 0, 0]);
    });

    it("lower a weaponskill pressed where a used one is drawn, on the row of weaponskills", () => {
      // Bloodspiller without Blood Gauge, pressed at 2.5 s, where Syphon Strike is used
      const boxes = boxesOf(rotationOf(job, [A.hardSlash, A.bloodspiller, A.syphon]));
      expect(levels(boxes)).toEqual([
        [A.hardSlash, 0, true, 0],
        [A.bloodspiller, 2.5, false, 1],
        [A.syphon, 2.5, true, 0],
      ]);
    });

    it("never move the steps that are used, even where the zoom makes them cover each other", () => {
      const boxes = boxesOf(exampleOf(job), 14);
      const weaves = boxes.filter((b) => !b.placed.action.gcd);
      // two abilities woven 0.5 s apart are 7 px apart, in boxes 14 px wide
      expect(weaves.some((b, i) => i > 0 && b.x - weaves[i - 1].x < 13)).toBe(true);
      expect(boxes.every((b) => b.placed.ok)).toBe(true);
      expect(boxes.every((b) => b.stack === 0)).toBe(true);
    });

    it("raise a potion of the loop that is passed over, like a step that cannot be used", () => {
      const doc = rotationOf(job, [A.hardSlash, POTION, A.edge, A.syphon, A.souleater], 0);
      doc.settings.fight = 20;
      const boxes = boxesOf(doc);
      const potions = boxes.filter((b) => b.placed.action.id === POTION);
      expect(potions.map((b) => [b.placed.pass, !!b.placed.skipped, b.stack])).toEqual([[0, false, 0], [1, true, 1], [2, true, 1]]);
      // drawn where the Edge of Shadow of its pass is used
      const edges = boxes.filter((b) => b.placed.action.id === A.edge && b.placed.pass === 1);
      expect(edges[0].x).toBeCloseTo(potions[1].x, 6);
      expect(edges[0].stack).toBe(0);
    });
  });

  it("finds where a dropped action goes", () => {
    const doc = rotationOf(job, [A.hardSlash, A.edge, A.syphon, A.souleater, A.hardSlash, A.syphon], 3);
    doc.settings.fight = 30;
    const result = simulate(job, doc);
    const half = 0.4;
    // before Hard Slash, between it and its weave, after the weave
    expect(dropIndex(result, 0.1, 6, 3, half)).toEqual({ index: 0, intoLoop: false });
    expect(dropIndex(result, 0.6, 6, 3, half)).toEqual({ index: 1, intoLoop: false });
    expect(dropIndex(result, 1.5, 6, 3, half)).toEqual({ index: 2, intoLoop: false });
    // the loop starts with Souleater at 5 s: just before it is still the opener
    expect(dropIndex(result, 4, 6, 3, half)).toEqual({ index: 3, intoLoop: false });
    expect(dropIndex(result, 5.5, 6, 3, half)).toEqual({ index: 4, intoLoop: true });
    // on a repeat of the loop, or after everything: at the end of the loop
    expect(dropIndex(result, 25, 6, 3, half)).toEqual({ index: 6, intoLoop: true });
    const open = simulate(job, rotationOf(job, [A.hardSlash]));
    expect(dropIndex(open, 9, 1, 1, half)).toEqual({ index: 1, intoLoop: false });
  });

  describe("a drop in the gap between two GCDs", () => {
    const half = 0.4;
    const placedAt = (result: ReturnType<typeof simulate>, index: number) => result.placed.find((p) => p.part !== "prepull" && p.pass === 0 && p.index === index);

    it("in an empty gap asks for a late weave in its right half, from the middle of one icon to the middle of the next", () => {
      // Hard Slash at 0, Edge of Shadow, Syphon Strike at 2.5, nothing, Souleater at 5
      const doc = rotationOf(job, [A.hardSlash, A.edge, A.syphon, A.souleater]);
      const result = simulate(job, doc);
      expect(placedAt(result, 3).at).toBeCloseTo(5, 6);
      // the gap runs from 2.9 to 5.4: its middle is 4.15
      expect(gapDrop(result, 3.0, 4, 4, half)).toEqual({ index: 3, intoLoop: false, wantsLate: false });
      expect(gapDrop(result, 4.1, 4, 4, half)).toEqual({ index: 3, intoLoop: false, wantsLate: false });
      expect(gapDrop(result, 4.2, 4, 4, half)).toEqual({ index: 3, intoLoop: false, wantsLate: true });
      // over the left half of Souleater's icon still
      expect(gapDrop(result, 5.3, 4, 4, half)).toEqual({ index: 3, intoLoop: false, wantsLate: true });
      // the loop starting at Souleater: over its icon the drop joins the loop, as by `dropIndex`
      const looped = simulate(job, rotationOf(job, [A.hardSlash, A.edge, A.syphon, A.souleater, A.hardSlash], 3));
      expect(gapDrop(looped, 4.2, 5, 3, half)).toMatchObject({ index: 3, intoLoop: false });
      expect(gapDrop(looped, 4.7, 5, 3, half)).toMatchObject({ index: 3, intoLoop: true });
    });

    it("with one ability: its left half in front of it, its right half behind it and late, woven early or late", () => {
      const doc = rotationOf(job, [A.hardSlash, A.edge, A.syphon]);
      const early = simulate(job, doc);
      // early Edge of Shadow stands near Hard Slash: by its middle, 1.2 would already be behind it
      expect(placedAt(early, 1).at).toBeLessThan(1);
      expect(gapDrop(early, 1.2, 3, 3, half)).toEqual({ index: 1, intoLoop: false, wantsLate: false });
      expect(gapDrop(early, 1.7, 3, 3, half)).toEqual({ index: 2, intoLoop: false, wantsLate: true });

      doc.steps[1].o = { late: true };
      const late = simulate(job, doc);
      // late it stands near Syphon Strike: by its middle, 2.0 would still be in front of it
      expect(placedAt(late, 1).late).toBe(true);
      expect(placedAt(late, 1).at + half).toBeGreaterThan(2.0);
      expect(gapDrop(late, 1.6, 3, 3, half)).toEqual({ index: 1, intoLoop: false, wantsLate: false });
      expect(gapDrop(late, 2.0, 3, 3, half)).toEqual({ index: 2, intoLoop: false, wantsLate: true });
    });

    it("with two: thirds; the one dragged does not count, so it can change places with the other", () => {
      const doc = rotationOf(job, [A.hardSlash, A.edge, A.livingShadow, A.syphon]);
      const result = simulate(job, doc);
      // the gap runs from 0.4 to 2.9: thirds at 1.23 and 2.07
      expect(gapDrop(result, 1.0, 4, 4, half)).toEqual({ index: 1, intoLoop: false, wantsLate: false });
      // the middle third is past the gap's middle (1.65), but the drop does not go last: no late weave
      expect(gapDrop(result, 1.8, 4, 4, half)).toEqual({ index: 2, intoLoop: false, wantsLate: false });
      // the last third goes behind both, a third ability, and asks for late all the same
      expect(gapDrop(result, 2.5, 4, 4, half)).toEqual({ index: 3, intoLoop: false, wantsLate: true });
      // Edge of Shadow dragged: Living Shadow alone, by halves, behind it late
      const edge = { part: "main" as const, index: 1 };
      expect(gapDrop(result, 1.0, 4, 4, half, edge)).toEqual({ index: 2, intoLoop: false, wantsLate: false });
      expect(gapDrop(result, 2.0, 4, 4, half, edge)).toEqual({ index: 3, intoLoop: false, wantsLate: true });
      // a step before the pull or from the bar counts nothing out
      expect(gapDrop(result, 1.6, 4, 4, half, { part: "prepull", index: 1 }).index).toBe(2);
    });

    it("is none before the middle of the first GCD, after the middle of the last and before the pull", () => {
      const result = simulate(job, rotationOf(job, [A.hardSlash, A.edge, A.syphon]));
      expect(gapDrop(result, 0.2, 3, 3, half)).toBeNull();
      expect(gapDrop(result, 3.0, 3, 3, half)).toBeNull();
      expect(gapDrop(result, -1, 3, 3, half)).toBeNull();
      // a rotation of one GCD has no gap
      expect(gapDrop(simulate(job, rotationOf(job, [A.hardSlash])), 2, 1, 1, half)).toBeNull();
    });
  });

  it("draws a lane for each status that was up", () => {
    const result = simulate(job, exampleOf(job));
    const scale = makeScale(44, -3, result.end, 0.65);
    const lanes = statusLanes(result, job, scale);
    expect(lanes.map((l) => l.key)).toEqual(["darkside", "darkArts", "bloodWeapon", "delirium", "scorn", "saltedEarth", "medicated"]);
    const darkside = lanes[0].bars[0];
    // Edge of Shadow right after the potion placed 0.3 s before the pull
    expect(darkside.from).toBeCloseTo(0.2, 6);
    expect(darkside.to).toBe(result.end);
    expect(darkside.width).toBeCloseTo((result.end - 0.2) * 44, 6);
    // Dark Arts ends when the second Edge of Shadow spends it
    expect(lanes[1].bars[0].to).toBeCloseTo(10, 6);
    expect(statusLanes(simulate(job, rotationOf(job, [A.hardSlash])), job, scale)).toEqual([]);
  });

  it("ends the lanes of the statuses where it is told", () => {
    const result = simulate(job, exampleOf(job));
    const scale = makeScale(44, -3, result.end, 0.65);
    const lanes = statusLanes(result, job, scale, 9);
    // Darkside is up across 9 s: it ends there
    const darkside = lanes.find((l) => l.key === "darkside").bars[0];
    expect(darkside.to).toBe(9);
    expect(darkside.width).toBeCloseTo((9 - 0.2) * 44, 6);
    expect(lanes.every((l) => l.bars.every((b) => b.from < 9 && b.to <= 9))).toBe(true);
    // a status that only comes up after it has no lane
    const late = result.spans.filter((s) => s.from >= 9).map((s) => job.statuses[s.status].id);
    const early = new Set(result.spans.filter((s) => s.from < 9).map((s) => job.statuses[s.status].id));
    const gone = late.filter((id) => !early.has(id));
    expect(gone.length).toBeGreaterThan(0);
    const keys = lanes.map((l) => l.key);
    expect(gone.filter((id) => keys.includes(id))).toEqual([]);
  });

  it("draws no lane for a status the model keeps hidden", () => {
    const result = simulate(job, exampleOf(job));
    const scale = makeScale(44, -3, result.end, 0.65);
    const marked: RotationJob = { ...job, statuses: job.statuses.map((s) => (s.id === "darkside" ? { ...s, hidden: true } : s)) };
    const keys = statusLanes(result, marked, scale).map((l) => l.key);
    expect(keys).not.toContain("darkside");
    expect(keys).toEqual(statusLanes(result, job, scale).map((l) => l.key).filter((k) => k !== "darkside"));
  });

  describe("the status icons", () => {
    const icon = (id: number) => `/assets/images/statuses/${id}.webp`;
    let sam: RotationJob;
    beforeAll(async () => {
      sam = await loadRotationJob("SAM");
    });
    /** The first bar of Meikyo Shisui (icons 219641 to 219643) for a span made by hand, at 20 pixels a second. */
    const meikyoBar = (from: number, to: number, stacks: [number, number][], end = 60) => {
      const status = sam.statuses.find((s) => s.id === "meikyo").index;
      const result = { ...simulate(sam, exampleOf(sam)), spans: [{ status, from, to, stacks }] };
      return statusLanes(result, sam, makeScale(20, 0, 60, 0.65), end, true)[0].bars[0];
    };

    it("are not there when they are off: the lanes are what they were", () => {
      const result = simulate(sam, exampleOf(sam));
      const scale = makeScale(44, -15, result.end, 0.65);
      const off = statusLanes(result, sam, scale, result.end, false);
      expect(off).toEqual(statusLanes(result, sam, scale));
      for (const lane of off) {
        expect(Object.keys(lane)).toEqual(["key", "name", "bars"]);
        lane.bars.forEach((b) => expect(Object.keys(b)).toEqual(["from", "to", "x", "width"]));
      }
      // on, only the icons come in: the bars are where they were
      const on = statusLanes(result, sam, scale, result.end, true);
      expect(on.map((l) => ({ key: l.key, name: l.name, bars: l.bars.map(({ marks, ...b }) => b) }))).toEqual(off);
    });

    it("stand at the name and on the bar, the number following the stacks: Meikyo Shisui 3, 2, 1", () => {
      const result = simulate(sam, exampleOf(sam));
      const scale = makeScale(44, -15, result.end, 0.65);
      const lane = statusLanes(result, sam, scale, result.end, true).find((l) => l.key === "meikyo");
      const span = result.spans.find((s) => sam.statuses[s.status].id === "meikyo");
      expect(lane.icon).toBe(icon(219643));
      expect(lane.bars[0].marks.map((m) => m.icon)).toEqual([icon(219643), icon(219642), icon(219641)]);
      expect(lane.bars[0].marks[0].x).toBe(0);
      // each where the count changed
      lane.bars[0].marks.forEach((m, i) => expect(m.x).toBeCloseTo((span.stacks[i][0] - span.from) * 44, 6));
    });

    it("of a status without a count stand once, at the start of each bar", () => {
      const result = simulate(sam, exampleOf(sam));
      const lanes = statusLanes(result, sam, makeScale(44, -15, result.end, 0.65), result.end, true);
      const higanbana = lanes.find((l) => l.key === "higanbana");
      expect(higanbana.bars[0].marks).toEqual([{ x: 0, icon: higanbana.icon }]);
      expect(higanbana.icon).toBe(sam.statuses.find((s) => s.id === "higanbana").icon);
    });

    it("of one that counts, where the game draws no numbers, stand once too: Wildfire", async () => {
      const mch = await loadRotationJob("MCH");
      const result = simulate(mch, exampleOf(mch));
      const wildfire = mch.statuses.find((s) => s.id === "wildfire");
      expect(result.spans.find((s) => s.status === wildfire.index).stacks.length).toBeGreaterThan(3);
      // far out too, where the first weaponskill comes within an icon's width of the start
      for (const pps of [44, 14]) {
        const bar = statusLanes(result, mch, makeScale(pps, -5, result.end, 0.65), result.end, true).find((l) => l.key === "wildfire").bars[0];
        expect(bar.marks).toEqual([{ x: 0, icon: wildfire.icon }]);
      }
    });

    it("stay at the highest number the game draws while the count is above it", () => {
      expect(meikyoBar(0, 20, [[0, 5], [0.2, 4], [0.4, 3], [6, 2]]).marks).toEqual([{ x: 0, icon: icon(219643) }, { x: 120, icon: icon(219642) }]);
    });

    it("are left out where the next one leaves no room for them", () => {
      // 3 stacks for 10 pixels, 2 for 90, 1 for 10
      expect(meikyoBar(0, 5.5, [[0, 3], [0.5, 2], [5, 1]]).marks).toEqual([{ x: 10, icon: icon(219642) }]);
      // room for one but for none of them: the first
      expect(meikyoBar(0, 1, [[0, 3], [0.5, 2]]).marks).toEqual([{ x: 0, icon: icon(219643) }]);
      // no room at all
      expect(meikyoBar(0, 0.6, [[0, 3]]).marks).toEqual([]);
      expect(meikyoBar(0, 0.6, [[0, 3], [0.3, 2]]).marks).toEqual([]);
    });

    it("tell only what the track shows of the bar", () => {
      // the track ends at 4 s: what changes after it is not there
      expect(meikyoBar(0, 10, [[0, 3], [2, 2], [6, 1]], 4).marks.map((m) => m.icon)).toEqual([icon(219643), icon(219642)]);
      // it begins 5 s before the pull: the bar starts with the count it has then
      expect(meikyoBar(-20, 5, [[-20, 3], [-10, 2], [0, 1]]).marks).toEqual([{ x: 0, icon: icon(219642) }, { x: 100, icon: icon(219641) }]);
    });

    it("of a party buff are at its name always, and on its bars only when they are on; a buff of one's own has none", () => {
      const doc = exampleOf(job);
      doc.settings.party = [
        { buff: "SCH.chain", first: 7 },
        { buff: "custom:1", first: 2, custom: { name: "Mine", duration: 10, every: 0, damage: 0.1, critical: 0, directHit: 0 } },
      ];
      const result = simulate(job, doc);
      const scale = makeScale(44, -3, result.end, 0.65);
      const names = (key: string) => {
        const buff = defOf(doc.settings.party.find((b) => b.buff === key));
        return { name: { en: key, de: key, fr: key, ja: key, cn: key }, icon: partyStatusIcon(buff.status) };
      };
      const lanes = (icons: boolean) => partyLanes(result.cfg.buffs.windows, ["SCH.chain", "custom:1"], scale, result.end, names, icons);
      const chain = partyStatusIcon(partyBuff("SCH.chain").status);
      expect(lanes(false).map((l) => l.icon)).toEqual([chain, undefined]);
      expect(lanes(false).flatMap((l) => l.bars).some((b) => "marks" in b)).toBe(false);
      expect(lanes(true).map((l) => l.icon)).toEqual([chain, undefined]);
      expect(lanes(true).map((l) => l.bars.map((b) => b.marks))).toEqual([[[{ x: 0, icon: chain }]], [[]]]);
    });
  });

  it("draws the downtime up to where it is told", () => {
    const scale = makeScale(44, 0, 60, 0.65);
    const bands = downtimeBands([[10, 20], [30, 40], [50, 55]], scale, 35);
    expect(bands.map((b) => [b.from, b.to])).toEqual([[10, 20], [30, 35]]);
    expect(bands[0]).toEqual({ from: 10, to: 20, x: toX(scale, 10), width: 10 * 44 });
    expect(bands[1].width).toBe(5 * 44);
  });

  it("draws the party's buffs and the shade of the ones for everyone", () => {
    const doc = exampleOf(job);
    doc.settings.fight = 200;
    doc.settings.party = [{ buff: "SCH.chain", first: 7 }, { buff: "DRG.litany", first: 5.6 }, { buff: "DNC.devilment", first: 7.2 }];
    const result = simulate(job, { ...doc, loopStart: 0 });
    const scale = makeScale(44, -3, result.end, 0.65);
    const windows = result.cfg.buffs.windows;
    const keys = doc.settings.party.map((b) => b.buff);
    const lanes = partyLanes(windows, keys, scale, result.end, (key) => ({ name: { en: key, de: key, fr: key, ja: key, cn: key } }));
    // in the order of the settings, each bar with the number of its use
    expect(lanes.map((l) => [l.key, l.bars.length])).toEqual([["SCH.chain", 2], ["DRG.litany", 2], ["DNC.devilment", 2]]);
    expect(lanes[0].bars.map((b) => b.index)).toEqual([0, 1]);
    // a buff that is off keeps its lane, empty
    expect(partyLanes([], ["SCH.chain"], scale, result.end, () => ({ name: null }))[0].bars).toEqual([]);
    // Battle Litany 5.6-25.6 and Chain Stratagem 7-27 are one stretch; Devilment is for one player
    const bands = burstBands(windows, scale, result.end);
    expect(bands.map((b) => [b.from, b.to])).toEqual([[5.6, 27], [125.6, 147]]);
  });

  it("says what a buff does, in texts to translate", () => {
    const keys = (buff: string, melee = true) => effectParts(partyBuff(buff), melee).map((p) => [p.key.split(".").pop(), p.params]);
    expect(keys("AST.divination")).toEqual([["damage", { percent: 6 }], ["timing", { duration: 20, every: 120 }]]);
    expect(keys("DNC.devilment")).toEqual([["critical", { percent: 20 }], ["directHit", { percent: 20 }], ["timing", { duration: 20, every: 120 }], ["single", {}]]);
    // a tank is on the Balance's side of the cards
    expect(keys("AST.balance")[0]).toEqual(["damage", { percent: 6 }]);
    expect(keys("AST.balance", false)[0]).toEqual(["damage", { percent: 3 }]);
    const own = defOf({ buff: "custom:1", first: 0, custom: { name: "X", duration: 15, every: 0, damage: 0.075, critical: 0, directHit: 0 } });
    expect(effectParts(own, true).map((p) => [p.key.split(".").pop(), p.params])).toEqual([["damage", { percent: 7.5 }], ["once", { duration: 15 }]]);
  });

  it("draws a gauge as steps and reads its value at a time", () => {
    const result = simulate(job, exampleOf(job));
    const scale = makeScale(44, -3, result.end, 0.65);
    const [blood, mp] = gaugeCharts(result, job, scale, 30);
    expect(blood.key).toBe("blood");
    expect(blood.path.startsWith("M")).toBe(true);
    expect(blood.path).not.toContain("L");
    expect(blood.area.endsWith("Z")).toBe(true);
    expect(valueAt(blood.points, 7)).toBe(20);
    expect(valueAt(blood.points, 20)).toBe(0);
    expect(valueAt(mp.points, 0.1)).toBe(7600);
    expect(valueAt(mp.points, 0.3)).toBe(4600);
    expect(mp.max).toBe(10000);
  });

  it("ends a gauge where it is told", () => {
    const result = simulate(job, exampleOf(job));
    const scale = makeScale(44, -3, result.end, 0.65);
    const [whole] = gaugeCharts(result, job, scale, 30);
    const [cut] = gaugeCharts(result, job, scale, 30, 9);
    expect(whole.points.some(([time]) => time >= 9)).toBe(true);
    expect(cut.points.length).toBeGreaterThan(1);
    expect(cut.points.slice(1).every(([time]) => time < 9)).toBe(true);
    expect(cut.path.endsWith(`H${+toX(scale, 9).toFixed(1)}`)).toBe(true);
    expect(whole.path.endsWith(`H${+toX(scale, result.end).toFixed(1)}`)).toBe(true);
    // the same line as the whole one up to there
    expect(valueAt(cut.points, 7)).toBe(valueAt(whole.points, 7));
  });

  it("sums damage in bars of a global cooldown", () => {
    const result = simulate(job, exampleOf(job));
    const scale = makeScale(44, -3, result.end, 0.65);
    const bars = damageBars(result.events, result.cfg.perPotency, scale, result.end, 2.5);
    expect(bars.length).toBe(9);
    expect(bars[0].from).toBe(0);
    expect(bars[8].to).toBe(21.5);
    const total = bars.reduce((sum, b) => sum + b.dps * (b.to - b.from), 0);
    expect(total).toBeCloseTo(result.total.damage, 3);
    expect(Math.max(...bars.map((b) => b.share))).toBe(1);
    expect(bars[1].pps).toBeCloseTo(bars[1].dps / result.cfg.perPotency, 6);
    expect(damageBars([], 1, scale, 0, 2.5)).toEqual([]);
  });

  it("sums damage only up to where it is told", () => {
    const result = simulate(job, exampleOf(job));
    const scale = makeScale(44, -3, result.end, 0.65);
    const whole = damageBars(result.events, result.cfg.perPotency, scale, result.end, 2.5);
    const bars = damageBars(result.events, result.cfg.perPotency, scale, 10, 2.5);
    expect(bars.length).toBe(4);
    expect(bars[3].to).toBe(10);
    // what was dealt after 10 s is not put in the last bar
    const before = result.events.filter((e) => e.at < 10).reduce((sum, e) => sum + e.damage, 0);
    expect(bars.reduce((sum, b) => sum + b.dps * (b.to - b.from), 0)).toBeCloseTo(before, 3);
    expect(bars[3].dps).toBeCloseTo(whole[3].dps, 6);
  });

  it("draws no chart for a count the game does not show, and says what a gauge shuts out", async () => {
    const monk = await loadRotationJob("MNK");
    // Dragon Kick, Perfect Balance, Leaping Opo, then Perfect Balance again with a Beast Chakra open
    const result = simulate(monk, rotationOf(monk, [74, 69, 36945, 69]));
    const charts = gaugeCharts(result, monk, makeScale(44, 0, result.end, 0.65), 30);
    expect(charts.map((c) => c.key)).not.toContain("beast");
    expect(charts.map((c) => c.key)).toContain("opoChakra");
    const list = warningsOf(result, monk);
    expect(list.map((w) => [w.key, w.other?.en])).toContainEqual(["rotation.warning.gaugeHeld", "Beast Chakra"]);
  });

  it("says an ability only for the fight was placed before the pull", async () => {
    const machinist = await loadRotationJob("MCH");
    // Barrel Stabilizer before the pull, then Heated Split Shot
    const doc = rotationOf(machinist, [7411]);
    doc.prepull = [{ a: 7414, at: -2 }];
    const list = warningsOf(simulate(machinist, doc), machinist);
    expect(list.map((w) => [w.level, w.key, w.action?.id])).toEqual([["error", "rotation.warning.inCombat", 7414]]);
  });

  describe("warnings", () => {
    it("finds nothing to fix in the usual opener", () => {
      expect(warningsOf(simulate(job, exampleOf(job)), job)).toEqual([]);
    });

    it("tells why a step cannot be used, errors first", () => {
      const result = simulate(job, rotationOf(job, [
        A.hardSlash, A.rampart, A.reprisal, A.oblation, A.hardSlash, A.souleater, A.bloodspiller, A.shadowbringer, 424242,
      ]));
      const list = warningsOf(result, job);
      // a weaponskill that cannot be used takes no time: what follows it is pressed before its turn
      expect(list.map((w) => [w.level, w.key.split(".").pop()])).toEqual([
        ["error", "noRoom"], ["error", "needsStatus"], ["error", "unknown"], ["error", "needsResource"], ["warning", "combo"], ["warning", "down"],
      ]);
      expect(list[3].params).toEqual({ amount: 50, has: 0 });
      expect(list[3].other.en).toBe("Blood Gauge");
      expect(list[1].other.en).toBe("Darkside");
      expect(list[4].other.en).toBe("Syphon Strike");
      expect(list[0].action.id).toBe(A.oblation);
      expect(list[5].id).toBe(-1);
    });

    it("tells a trouble of the loop once, with the pass it starts in", () => {
      const doc = rotationOf(job, [A.hardSlash, A.syphon, A.souleater, A.livingShadow], 0);
      doc.settings.fight = 40;
      const list = warningsOf(simulate(job, doc), job).filter((w) => w.key.endsWith("notReady"));
      expect(list.length).toBe(1);
      expect(list[0].pass).toBe(1);
    });

    it("tells what a gauge loses and a weaponskill held up before the pull", () => {
      const combo = [A.hardSlash, A.syphon, A.souleater];
      const doc = rotationOf(job, [...combo, ...combo, ...combo, ...combo, ...combo, ...combo]);
      doc.prepull = [{ a: POTION, at: -0.2 }];
      const list = warningsOf(simulate(job, doc), job);
      expect(list[0].key).toBe("rotation.warning.clip");
      expect(list[0].params).toEqual({ seconds: "0.30" });
      // MP is full and nothing spends it: every Syphon Strike loses its 600; the last Souleater 20 Blood
      const wasted = list.filter((w) => w.key === "rotation.warning.wasted");
      expect(wasted.filter((w) => w.other.en === "MP").map((w) => w.params.amount)).toEqual([600, 600, 600, 600, 600, 600]);
      expect(wasted.filter((w) => w.other.en === "Blood Gauge").map((w) => w.params.amount)).toEqual([20]);
      expect(list[list.length - 1].key).toBe("rotation.warning.down");
    });

    it("tells nothing of a share of a chakra lost by chance, and a whole one lost for sure", async () => {
      const monk = await loadRotationJob("MNK");
      const chakra = monk.resources.find((r) => r.id === "chakra").index;
      // five at the pull: Dragon Kick, Twin Snakes and Demolish each lose their chance of one; Leaping Opo in its form loses a whole one
      const result = simulate(monk, rotationOf(monk, [74, 61, 66, 36945]));
      const lost = result.placed.map((p) => p.wasted.filter((w) => w.resource === chakra).reduce((sum, w) => sum + w.amount, 0));
      expect(lost.slice(0, 3).every((amount) => amount > 0 && amount < 0.5)).toBe(true);
      expect(lost[3]).toBeCloseTo(1, 6);
      expect(result.placed.map((p) => wastedToTell(p).length)).toEqual([0, 0, 0, 1]);
      const wasted = warningsOf(result, monk).filter((w) => w.key === "rotation.warning.wasted");
      expect(wasted.map((w) => [w.action.id, w.params.amount])).toEqual([[36945, 1]]);
    });

    describe("of a rotation from a log", () => {
      // what an import makes of a pull: each step the log's, held to when it was pressed
      const steps = [A.hardSlash, A.rampart, A.reprisal, A.oblation, A.hardSlash, A.souleater, A.bloodspiller, A.shadowbringer, A.syphon, A.carve, A.souleater, A.carve];
      const logged = (): RotationDoc => {
        const doc = rotationOf(job, steps);
        const placed = simulate(job, doc).placed;
        return { ...doc, steps: doc.steps.map((s, i) => ({ ...s, t: Math.max(0.01, placed[i].at), log: true as const })) };
      };

      it("tells nothing: no error, no clip, no combo missed, no gauge lost, no status down", () => {
        const doc = logged();
        const result = simulate(job, doc);
        expect(result.errors).toBe(0);
        expect(result.placed.some((p) => p.overruled)).toBe(true);
        expect(result.placed.some((p) => p.comboMissed)).toBe(true);
        expect(result.down.some((d) => d.seconds > 0.5)).toBe(true);
        expect(warningsOf(result, job, doc)).toEqual([]);
        // without the rotation, the page cannot tell the log's steps
        expect(warningsOf(result, job).length).toBeGreaterThan(0);
      });

      it("tells of the planner's steps among them, and of a status down once a step is the planner's", () => {
        const doc = logged();
        // Shadowbringer is the planner's: it needs Darkside
        const mixed = { ...doc, steps: doc.steps.map((s, i) => (i === 7 ? { a: s.a } : s)) };
        const list = warningsOf(simulate(job, mixed), job, mixed);
        expect(list.map((w) => [w.level, w.key.split(".").pop()])).toEqual([["error", "needsStatus"], ["warning", "down"]]);
        expect(list[0].action.id).toBe(A.shadowbringer);
      });

      it("tells everything again once the holds are released", () => {
        const released = releaseHolds(logged());
        const list = warningsOf(simulate(job, released), job, released);
        const plain = rotationOf(job, steps);
        expect(list).toEqual(warningsOf(simulate(job, plain), job));
        expect(list.filter((w) => w.level === "error").length).toBeGreaterThan(2);
      });

      it("words what the model says of a step the log overrules as its error", () => {
        const result = simulate(job, logged());
        const spiller = result.placed.find((p) => p.action.id === A.bloodspiller);
        expect(errorText(spiller.overruled, job)).toEqual({ key: "rotation.warning.needsResource", params: { amount: 50, has: 0 }, other: job.resources[0].name });
        expect(errorText({ code: "notReady", wait: 1.24 }, job)).toEqual({ key: "rotation.warning.notReady", params: { seconds: "1.2" } });
      });
    });
  });
});
