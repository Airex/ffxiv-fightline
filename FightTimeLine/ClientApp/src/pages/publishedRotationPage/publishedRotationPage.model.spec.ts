import { loadRotationJob, ROTATION_JOBS } from "../../core/Rotation/jobs";
import { POTION, RotationDoc, RotationJob } from "../../core/Rotation/model";
import { simulate } from "../../core/Rotation/simulate";
import { DRK, exampleOf, rotationOf } from "../../core/Rotation/testing";
import { RotationSettingsComponent } from "../rotation/settings/settings.component";
import {
  chartGcds, chartScale, damageShares, IconGroup, iconGroups, madeWith, MadeWithTexts, needsTight, orderChart, rotationOrder, statRows,
  statusChips,
} from "./publishedRotationPage.model";

const COMBO = [DRK.hardSlash, DRK.syphon, DRK.souleater];
const combos = (count: number) => Array.from({ length: count }, () => COMBO).flat();
/** The ids of each group, the GCD first (0 for none). */
const idsOf = (groups: IconGroup[]) => groups.map((g) => [g.gcd?.action.id ?? 0, ...g.weaves.map((w) => w.action.id)]);

describe("what the page of a published rotation shows", () => {
  let drk: RotationJob;
  let sam: RotationJob;
  let mch: RotationJob;

  beforeAll(async () => {
    [drk, sam, mch] = await Promise.all(["DRK", "SAM", "MCH"].map(loadRotationJob));
  });

  const played = (job: RotationJob, doc: RotationDoc) => ({ job, doc, result: simulate(job, doc) });
  const orderOf = (doc: RotationDoc) => {
    const { job, result } = played(drk, doc);
    return { result, order: rotationOrder(job, result, doc) };
  };

  describe("the GCDs of the chart", () => {
    const gcds = (doc: RotationDoc) => chartGcds(simulate(drk, doc));

    it("are the opener's when a loop comes after it", () => {
      expect(gcds(rotationOf(drk, [...COMBO, DRK.edge, ...combos(3)], 4))).toBe(3);
      // a loop from the pull leaves no opener
      expect(gcds(rotationOf(drk, combos(3), 0))).toBe(0);
    });

    it("are all of them without a loop, at most 24", () => {
      expect(gcds(rotationOf(drk, combos(5)))).toBe(15);
      expect(gcds(rotationOf(drk, combos(8)))).toBe(24);
      expect(gcds(rotationOf(drk, combos(10)))).toBe(24);
      expect(gcds(rotationOf(drk, []))).toBe(0);
    });
  });

  describe("the size of the chart", () => {
    it("fits its room, no larger than it is made and no smaller than its names can be read", () => {
      expect(chartScale(900, 1000)).toBe(0.9);
      expect(chartScale(1000, 1000)).toBe(1);
      expect(chartScale(2000, 1000)).toBe(1);
      expect(chartScale(750, 1000)).toBe(0.75);
      expect(chartScale(390, 1000)).toBe(0.75);
    });

    it("is as it is made when its room was not measured", () => {
      expect(chartScale(0, 1000)).toBe(1);
      expect(chartScale(500, 0)).toBe(1);
    });

    it("is not enough for one that is too wide even at the smallest: that one is made tighter", () => {
      expect([needsTight(1000, 900), needsTight(1000, 1300), needsTight(750, 1000)]).toEqual([false, false, false]);
      expect(needsTight(749, 1000)).toBe(true);
      expect(needsTight(0, 1000)).toBe(false);
    });

    it("is less for a tight one, and least for a phone's, with every ability of the usual one", () => {
      const doc = exampleOf(sam);
      const { result } = played(sam, doc);
      const [full, tight, phone] = (["full", "tight", "phone"] as const).map((fit) => orderChart(sam, result, doc, fit));
      expect(full).toEqual(rotationOrder(sam, result, doc).chart);
      expect(tight.width).toBeLessThan(full.width);
      expect(phone.width).toBeLessThan(tight.width);
      for (const chart of [tight, phone]) {
        expect(chart.steps.map((s) => s.index)).toEqual(full.steps.map((s) => s.index));
      }
      expect(new Set(phone.steps.map((s) => s.size))).toEqual(new Set([24, 34]));
      expect(orderChart(drk, simulate(drk, rotationOf(drk, [])), rotationOf(drk, []), "phone")).toBeNull();
    });
  });

  describe("the rows of icons", () => {
    it("have a GCD and what is woven after it together, those before the first GCD on their own", () => {
      const { result } = played(drk, rotationOf(drk, [DRK.hardSlash, DRK.edge, DRK.syphon, DRK.carve, DRK.rampart, DRK.souleater]));
      expect(result.errors).toBe(0);
      expect(idsOf(iconGroups(result.placed))).toEqual([[DRK.hardSlash, DRK.edge], [DRK.syphon, DRK.carve, DRK.rampart], [DRK.souleater]]);
      // from the second step on
      expect(idsOf(iconGroups(result.placed.slice(1)))).toEqual([[0, DRK.edge], [DRK.syphon, DRK.carve, DRK.rampart], [DRK.souleater]]);
    });

    it("go by the time of the steps", () => {
      const { result } = played(drk, rotationOf(drk, [DRK.hardSlash, DRK.edge, DRK.syphon]));
      expect(idsOf(iconGroups([...result.placed].reverse()))).toEqual([[DRK.hardSlash, DRK.edge], [DRK.syphon]]);
    });

    it("leave out a step that cannot be used, or is passed over", () => {
      // Bloodspiller without Blood
      const { result } = played(drk, rotationOf(drk, [DRK.hardSlash, DRK.bloodspiller, DRK.syphon]));
      expect(idsOf(iconGroups(result.placed))).toEqual([[DRK.hardSlash], [DRK.syphon]]);
      expect(iconGroups(result.placed.map((p) => ({ ...p, skipped: true })))).toEqual([]);
    });
  });

  describe("the order of the rotation", () => {
    it("is the opener as a chart without a title, and one pass of the loop", () => {
      const { result, order } = orderOf(rotationOf(drk, [DRK.hardSlash, DRK.edge, DRK.syphon, DRK.souleater, DRK.carve, ...COMBO], 4));
      expect(result.loop.passes).toBeGreaterThan(1);
      expect(order.chart.steps.map((s) => s.id)).toEqual([DRK.hardSlash, DRK.edge, DRK.syphon, DRK.souleater]);
      expect(order.chart.timeY).toBe(16);
      expect(order.after).toEqual([]);
      expect(idsOf(order.loop)).toEqual([[0, DRK.carve], [DRK.hardSlash], [DRK.syphon], [DRK.souleater]]);
      expect(order.left).toBe(0);
    });

    it("goes on after the chart with what it did not draw, each step once", () => {
      const steps = combos(10);
      const { result, order } = orderOf(rotationOf(drk, steps));
      expect(order.chart.gcds).toBe(24);
      expect(idsOf(order.after)).toEqual(combos(2).map((id) => [id]));
      expect(order.chart.steps.length + order.after.length).toBe(result.placed.length);
      expect(order.loop).toEqual([]);
    });

    it("has no chart without a GCD in the opener and anything before the pull", () => {
      const looped = orderOf(rotationOf(drk, COMBO, 0)).order;
      expect([looped.chart, looped.after]).toEqual([null, []]);
      expect(idsOf(looped.loop)).toEqual(COMBO.map((id) => [id]));
      // what is before the pull is drawn
      const before = orderOf({ ...rotationOf(drk, COMBO, 0), prepull: [{ a: DRK.tbn, at: -3 }] }).order;
      expect(before.chart.steps.map((s) => s.id)).toEqual([DRK.tbn]);
    });

    it("has the numbers of the notes at the abilities of the chart, after it and of the loop, and none without notes", () => {
      const steps = [...combos(9), DRK.hardSlash, DRK.edge, DRK.syphon];
      const doc: RotationDoc = { ...rotationOf(drk, steps, 28), prepull: [{ a: DRK.tbn, at: -3, n: "early" }] };
      const plain = orderOf({ ...doc, prepull: [{ a: DRK.tbn, at: -3 }] }).order;
      expect(plain.notes).toEqual([]);
      expect(JSON.stringify([plain.chart, plain.after, plain.loop])).not.toContain('"mark"');

      doc.steps[1].n = "in the chart";
      doc.steps[25].n = "after it";
      doc.steps[28].n = "in the loop";
      const { order } = orderOf(doc);
      expect(order.notes.map((n) => [n.number, n.text])).toEqual([[1, "early"], [2, "in the chart"], [3, "after it"], [4, "in the loop"]]);
      expect(order.chart.steps.filter((s) => s.mark).map((s) => [s.mark, s.id])).toEqual([[1, DRK.tbn], [2, DRK.syphon]]);
      const marks = (groups: IconGroup[]) => groups.flatMap((g) => [g.gcd, ...g.weaves]).filter((s) => s?.mark).map((s) => [s.mark, s.action.id]);
      expect(marks(order.after)).toEqual([[3, DRK.syphon]]);
      expect(marks(order.loop)).toEqual([[4, DRK.edge]]);
    });

    it("has the whole opener in rows too, each step that is used once, those before the pull with their seconds", () => {
      // longer than the chart, with one that cannot be used
      const steps = [DRK.edge, DRK.bloodspiller, ...combos(9), DRK.carve, ...COMBO];
      const doc: RotationDoc = {
        ...rotationOf(drk, steps, 30), prepull: [{ a: DRK.unmend, at: -0.7 }, { a: DRK.tbn, at: -3, n: "early" }],
      };
      doc.steps[28].n = "after the chart";
      const { result, order } = orderOf(doc);
      expect(result.placed.find((p) => p.action.id === DRK.bloodspiller).ok).toBe(false);
      expect(order.rows.before.map((s) => [s.action.id, s.time, s.mark])).toEqual([[DRK.tbn, "-3", 1], [DRK.unmend, "-0.7", undefined]]);
      expect(idsOf(order.rows.groups)).toEqual([[0, DRK.edge], ...combos(9).slice(0, -1).map((id) => [id]), [DRK.souleater, DRK.carve]]);
      expect(order.after.length).toBeGreaterThan(0);
      expect(order.rows.groups.flatMap((g) => [g.gcd, ...g.weaves]).filter((s) => s?.mark).map((s) => [s.mark, s.action.id])).toEqual([[2, DRK.souleater]]);
    });

    it("tells each status of the chart's lines once, with its icon there and its seconds", async () => {
      const drg = await loadRotationJob("DRG");
      const doc = exampleOf(drg);
      const { result } = played(drg, doc);
      const { chart, statuses } = rotationOrder(drg, result, doc);
      expect(statuses.map((s) => [s.name.en, s.seconds])).toEqual([["Lance Charge", 20], ["Life of the Dragon", 20]]);
      expect(statuses[0].icon).toBe(chart.bars[0].icon);
      expect(statusChips(null)).toEqual([]);

      // a status with several lines, and one whose ability is not drawn
      const [a, b] = chart.bars;
      const { icon, ...bare } = b;
      expect(icon).toBeDefined();
      expect(statusChips({ ...chart, bars: [a, bare, { ...a, seconds: 7 }] }).map((s) => [s.id, s.icon, s.seconds]))
        .toEqual([[a.statusId, a.icon, 20], [b.statusId, undefined, 20]]);
    });

    it("counts what it leaves out in the opener and the loop, once and not in every pass", () => {
      const { result, order } = orderOf(rotationOf(drk, [DRK.hardSlash, 999999, DRK.syphon, DRK.souleater, 999999, ...COMBO], 4));
      expect(result.errors).toBeGreaterThan(2);
      expect(order.left).toBe(2);
      expect(order.chart.steps.map((s) => s.id)).toEqual(COMBO);
      expect(idsOf(order.loop)).toEqual(COMBO.map((id) => [id]));
    });
  });

  describe("where the damage comes from", () => {
    it("adds up to the whole, the largest first", () => {
      const { result } = played(mch, exampleOf(mch));
      const shares = damageShares(result);
      expect(shares.reduce((sum, s) => sum + s.share, 0)).toBeCloseTo(1, 9);
      expect(shares.reduce((sum, s) => sum + s.damage, 0) / result.total.damage).toBeCloseTo(1, 9);
      expect(shares.map((s) => s.damage)).toEqual(shares.map((s) => s.damage).sort((a, b) => b - a));
      // one row for an ability, however often it is used
      expect(new Set(shares.map((s) => s.action?.id)).size).toBe(shares.length);
    });

    it("counts damage over time with the ability that put it on, and a pet's hits with the one that called it", () => {
      const samurai = played(sam, exampleOf(sam)).result;
      const higanbana = damageShares(samurai).find((s) => s.action?.name.en === "Higanbana");
      const own = samurai.events.filter((e) => e.src >= 0 && samurai.placed[e.src].action === higanbana.action);
      expect(new Set(own.map((e) => e.kind))).toEqual(new Set(["action", "dot"]));
      expect(higanbana.damage).toBeCloseTo(own.reduce((sum, e) => sum + e.damage, 0), 6);

      const machinist = played(mch, exampleOf(mch)).result;
      expect(machinist.events.some((e) => e.kind === "pet")).toBe(true);
      expect(damageShares(machinist).find((s) => s.action?.name.en === "Automaton Queen").damage).toBeGreaterThan(0);
    });

    it("counts the uses of every pass, not what could not be used", () => {
      const { result } = played(drk, rotationOf(drk, [DRK.hardSlash, DRK.bloodspiller, DRK.syphon, DRK.souleater, ...COMBO], 4));
      const uses = result.placed.filter((p) => p.ok && p.action.id === DRK.souleater).length;
      expect(uses).toBeGreaterThan(result.loop.passes - 1);
      expect(damageShares(result).find((s) => s.action?.id === DRK.souleater).uses).toBe(uses);
      expect(result.placed.some((p) => !p.ok && p.action.id === DRK.bloodspiller)).toBe(true);
    });

    it("has a row for auto-attacks, without uses, and none for what deals no damage", () => {
      const { result } = played(drk, rotationOf(drk, [DRK.rampart, ...COMBO]));
      const shares = damageShares(result);
      expect(shares.filter((s) => !s.action).map((s) => [s.kind, s.uses])).toEqual([["auto", 0]]);
      expect(shares.some((s) => s.action?.id === DRK.rampart)).toBe(false);
      expect(damageShares(simulate(drk, rotationOf(drk, [])))).toEqual([]);
    });

    it("knows no other damage without an ability, whatever the job", async () => {
      // the page has a name for auto-attacks only
      for (const name of ROTATION_JOBS) {
        const job = await loadRotationJob(name);
        job.def.openers.forEach((_, index) => {
          const kinds = damageShares(simulate(job, exampleOf(job, index))).filter((s) => !s.action).map((s) => s.kind);
          expect(kinds.filter((kind) => kind !== "auto"), name).toEqual([]);
        });
      }
    });
  });

  describe("what it was made with", () => {
    const texts: MadeWithTexts = { number: (v) => "#" + v, name: (t) => t.en, buff: (key) => "buff " + key };
    const rowsOf = (doc: RotationDoc, job = drk) => new Map(madeWith(job, doc, texts).map((r) => [r.labelKey, r.value ?? r.valueKey]));

    it("has the stats of the planner's settings, under the labels they have there", async () => {
      for (const name of ROTATION_JOBS) {
        const job = await loadRotationJob(name);
        const panel = new RotationSettingsComponent();
        panel.job = job;
        expect(statRows(job).map((s) => ({ key: s.key, label: s.labelKey })), name).toEqual(panel.stats);
      }
    });

    it("lists the fight, the stats, the potion, the party bonus and the party buffs", () => {
      const doc = exampleOf(drk);
      expect(doc.steps.concat(doc.prepull).some((s) => s.a === POTION)).toBe(true);
      const settings = { ...doc.settings, fight: 605, partyBonus: true, party: [
        { buff: "SCH.chain", first: 7 }, { buff: "NIN.dokumori", first: 5, off: true }, { buff: "BRD.voice", first: 6 },
      ] };
      const rows = rowsOf({ ...doc, settings });
      expect([...rows.keys()]).toEqual([
        "rotation.settings.fight", ...statRows(drk).map((s) => s.labelKey), "rotation.settings.potion", "rotation.settings.partyBonus",
        "rotation.settings.party",
      ]);
      expect(rows.get("rotation.settings.fight")).toBe("10:05");
      expect(rows.get("component.job.stat.tenacity")).toBe("#" + settings.stats.tenacity);
      expect(rows.get("rotation.settings.potion")).toBe(drk.potions.find((p) => p.id === settings.potion).name.en);
      expect(rows.get("rotation.settings.partyBonus")).toBe("publishedRotation.yes");
      // the one that is off is not named
      expect(rows.get("rotation.settings.party")).toBe("buff SCH.chain, buff BRD.voice");
    });

    it("says none for a potion that is not drunk and for no party buffs", () => {
      const doc = rotationOf(drk, COMBO);
      const rows = rowsOf({ ...doc, settings: { ...doc.settings, partyBonus: false } });
      expect(rows.get("rotation.settings.potion")).toBe("publishedRotation.none");
      expect(rows.get("rotation.settings.party")).toBe("publishedRotation.none");
      expect(rows.get("rotation.settings.partyBonus")).toBe("publishedRotation.no");
    });

    it("names the enemies hit when there are several, and the downtime when there is any", () => {
      const doc = rotationOf(drk, COMBO);
      expect(rowsOf(doc).has("rotation.settings.targets")).toBe(false);
      expect(rowsOf(doc).has("rotation.settings.downtime")).toBe(false);
      const rows = rowsOf({ ...doc, settings: { ...doc.settings, targets: 3, downtime: [[60, 75], [120, 140]] } });
      expect(rows.get("rotation.settings.targets")).toBe("#3");
      expect(rows.get("rotation.settings.downtime")).toBe("1:00–1:15, 2:00–2:20");
    });
  });
});
