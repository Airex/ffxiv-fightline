// the project has no @types/node: what this spec uses of Node, declared in this module only
declare const __dirname: string;
declare function require(id: string): any;
const { readdirSync } = require("fs");
const { join } = require("path");
import {
  buffsAt, buffsOfJob, buildBuffTimeline, cleanCustomBuff, defOf, isCustom, moveBuffUse, newCustomBuff, nextBuffStart, ownBuffs, PARTY_BUFFS,
  partyBuff, partyBuffsFor, withBuff, withoutBuff, withoutOwnBuffs,
} from "./partyBuffs";
import { RawJob, RawStatus } from "./model";
import partyStatuses from "./data/partyStatuses.json";
import { partyStatusIcon } from "./statusIcons";

describe("party buffs", () => {
  it("has a key for each buff once", () => {
    const keys = PARTY_BUFFS.map((b) => b.key);
    expect(new Set(keys).size).toBe(keys.length);
    PARTY_BUFFS.forEach((b) => expect(b.damage || b.critical || b.directHit, b.key).toBeTruthy());
  });

  it("names the actions that give each buff, every one an action of its job in the game data", async () => {
    const data = new Map<string, RawJob>();
    for (const buff of PARTY_BUFFS) {
      expect(buff.actions.length, buff.key).toBeGreaterThan(0);
      if (!data.has(buff.job)) {
        data.set(buff.job, (await import(`./data/${buff.job}.json`)).default as RawJob);
      }
      const ids = new Set(data.get(buff.job).actions.map((a) => a.id));
      buff.actions.forEach((id) => expect(ids.has(id), `${buff.key} ${id}`).toBe(true));
    }
    // a buff of the user's own is given by no action of a log
    expect(defOf({ buff: "custom:1", first: 0, custom: { name: "X", duration: 15, every: 0, damage: 0.05, critical: 0, directHit: 0 } }).actions).toEqual([]);
  });

  it("has the status each buff puts on the player, with its icon file", () => {
    const files: string[] = readdirSync(join(__dirname, "../../assets/images/statuses"));
    const statuses = partyStatuses as RawStatus[];
    for (const buff of PARTY_BUFFS) {
      expect(statuses.some((s) => s.id === buff.status), `${buff.key} ${buff.status}`).toBe(true);
      const icon = partyStatusIcon(buff.status);
      expect(icon, buff.key).toMatch(/^\/assets\/images\/statuses\/\d{6}\.webp$/);
      expect(files, buff.key).toContain(icon.split("/").pop());
    }
    // no two buffs share one, and none is there for nothing
    expect(new Set(PARTY_BUFFS.map((b) => b.status)).size).toBe(PARTY_BUFFS.length);
    expect(statuses.length).toBe(PARTY_BUFFS.length);
    // a buff of the user's own has no status, and no icon
    expect(partyStatusIcon(defOf({ buff: "custom:1", first: 0, custom: { name: "X", duration: 15, every: 0, damage: 0.05, critical: 0, directHit: 0 } }).status)).toBeUndefined();
  });

  it("leaves out the buff a job gives itself: it is one of the job's own statuses", () => {
    const dragoon = { def: { statuses: [{ id: "battleLitany", raw: 786, duration: 20, critical: 0.1, party: "DRG.litany" }, { id: "lanceCharge", raw: 1864, duration: 20 }] } };
    const tank = { def: { statuses: [{ id: "noMercy", raw: 1831, duration: 20 }] } };
    expect(ownBuffs(dragoon)).toEqual(["DRG.litany"]);
    expect(ownBuffs(tank)).toEqual([]);
    expect(ownBuffs(undefined)).toEqual([]);
    expect(partyBuffsFor(dragoon).length).toBe(PARTY_BUFFS.length - 1);
    expect(partyBuffsFor(dragoon).some((b) => b.key === "DRG.litany")).toBe(false);
    expect(partyBuffsFor(tank)).toBe(PARTY_BUFFS);
    const settings = [{ buff: "DRG.litany", first: 5.6 }, { buff: "SCH.chain", first: 7 }];
    expect(withoutOwnBuffs(dragoon, settings)).toEqual([{ buff: "SCH.chain", first: 7 }]);
    expect(withoutOwnBuffs(tank, settings)).toBe(settings);
  });

  it("offers a job's buffs at their usual times, the ones for one player off", () => {
    expect(buffsOfJob("SCH")).toEqual([{ buff: "SCH.chain", first: 7 }]);
    const dancer = buffsOfJob("DNC");
    expect(dancer.find((b) => b.buff === "DNC.technical").off).toBeUndefined();
    expect(dancer.find((b) => b.buff === "DNC.devilment").off).toBe(true);
    expect(buffsOfJob("WAR")).toEqual([]);
  });

  it("repeats a buff through the fight", () => {
    const timeline = buildBuffTimeline([{ buff: "SCH.chain", first: 7 }], 300, true);
    expect(timeline.windows.map((w) => [w.from, w.to])).toEqual([[7, 27], [127, 147], [247, 267]]);
    expect(buffsAt(timeline, 6.9)).toEqual({ damage: 1, critical: 0, directHit: 0 });
    expect(buffsAt(timeline, 7).critical).toBe(0.1);
    expect(buffsAt(timeline, 26.9).critical).toBe(0.1);
    expect(buffsAt(timeline, 27).critical).toBe(0);
    expect(buffsAt(timeline, 130).critical).toBe(0.1);
    expect(nextBuffStart(timeline, 30)).toBe(127);
    expect(nextBuffStart(timeline, 260)).toBe(Infinity);
  });

  it("multiplies damage buffs and adds rate buffs", () => {
    const timeline = buildBuffTimeline(
      [{ buff: "AST.divination", first: 7 }, { buff: "MNK.brotherhood", first: 7.5 }, { buff: "SCH.chain", first: 7 }, { buff: "DRG.litany", first: 5.6 }, { buff: "BRD.voice", first: 6.4 }],
      60, true
    );
    const peak = buffsAt(timeline, 10);
    expect(peak.damage).toBeCloseTo(1.06 * 1.05, 10);
    expect(peak.critical).toBeCloseTo(0.2, 10);
    expect(peak.directHit).toBeCloseTo(0.2, 10);
    expect(buffsAt(timeline, 6).critical).toBeCloseTo(0.1, 10);
  });

  it("leaves out a buff that is off or unknown", () => {
    const timeline = buildBuffTimeline([{ buff: "SCH.chain", first: 7, off: true }, { buff: "nope", first: 1 }], 60, true);
    expect(timeline.windows).toEqual([]);
    expect(buffsAt(timeline, 10)).toEqual({ damage: 1, critical: 0, directHit: 0 });
  });

  it("gives a card its full value only to the side it is for", () => {
    const settings = [{ buff: "AST.balance", first: 4 }];
    expect(buffsAt(buildBuffTimeline(settings, 60, true), 5).damage).toBeCloseTo(1.06, 10);
    expect(buffsAt(buildBuffTimeline(settings, 60, false), 5).damage).toBeCloseTo(1.03, 10);
    expect(partyBuff("AST.spear").single).toBe(true);
  });

  it("holds a later use back, and the ones after it", () => {
    const timeline = buildBuffTimeline([{ buff: "SCH.chain", first: 7, delays: [0, 0, 15] }], 500, true);
    expect(timeline.windows.map((w) => [w.index, w.from])).toEqual([[0, 7], [1, 127], [2, 262], [3, 382]]);
  });

  it("moves a use: the first freely, a later one only back", () => {
    const base = [{ buff: "SCH.chain", first: 7 }, { buff: "DRG.litany", first: 5.6 }];
    expect(moveBuffUse(base, "SCH.chain", 0, 3.04)[0]).toEqual({ buff: "SCH.chain", first: 10 });
    expect(moveBuffUse(base, "SCH.chain", 0, -30)[0].first).toBe(0);
    const held = moveBuffUse(base, "SCH.chain", 2, 12.26);
    expect(held[0]).toEqual({ buff: "SCH.chain", first: 7, delays: [0, 0, 12.3] });
    expect(held[1]).toBe(base[1]);
    // back to where its recast puts it: nothing is kept
    expect(moveBuffUse(held, "SCH.chain", 2, -50)[0]).toEqual({ buff: "SCH.chain", first: 7 });
    expect(moveBuffUse(base, "nope", 1, 5)).toEqual(base);
  });

  it("takes a buff of the user's own, with what they say it does", () => {
    const own = newCustomBuff([{ buff: "custom:1", first: 0 }], "Trick Attack", 61.26);
    expect(own).toEqual({ buff: "custom:2", first: 61.3, custom: { name: "Trick Attack", duration: 20, every: 120, damage: 0.05, critical: 0, directHit: 0 } });
    expect(isCustom(own.buff)).toBe(true);
    expect(isCustom("SCH.chain")).toBe(false);
    own.custom = { name: "Trick Attack", duration: 15, every: 60, damage: 0.1, critical: 0.05, directHit: 0 };
    expect(defOf(own).name.ja).toBe("Trick Attack");
    const timeline = buildBuffTimeline([own], 200, true);
    expect(timeline.windows.map((w) => [w.from, w.to])).toEqual([[61.3, 76.3], [121.3, 136.3], [181.3, 196.3]]);
    expect(buffsAt(timeline, 62)).toEqual({ damage: 1.1, critical: 0.05, directHit: 0 });
    // once only
    own.custom = { ...own.custom, every: 0 };
    expect(buildBuffTimeline([own], 200, true).windows.length).toBe(1);
    // a custom key without its definition is no buff
    expect(defOf({ buff: "custom:9", first: 0 })).toBeUndefined();
    expect(buildBuffTimeline([{ buff: "custom:9", first: 0 }], 200, true).windows).toEqual([]);
  });

  it("keeps a custom buff's numbers within what makes sense", () => {
    expect(cleanCustomBuff({ name: "  ", duration: -5, every: 1e9, damage: 7, critical: "x" as any, directHit: 0.2 }, "Buff"))
      .toEqual({ name: "Buff", duration: 1, every: 1800, damage: 1, critical: 0, directHit: 0.2 });
    expect(cleanCustomBuff(undefined, "Buff")).toEqual({ name: "Buff", duration: 20, every: 120, damage: 0, critical: 0, directHit: 0 });
  });

  it("adds, replaces and removes a buff of the settings", () => {
    const base = [{ buff: "SCH.chain", first: 7 }];
    expect(withBuff(base, { buff: "DRG.litany", first: 5.6 }).map((b) => b.buff)).toEqual(["SCH.chain", "DRG.litany"]);
    expect(withBuff(base, { buff: "SCH.chain", first: 9 })).toEqual([{ buff: "SCH.chain", first: 9 }]);
    expect(withoutBuff(base, "SCH.chain")).toEqual([]);
  });

  it("keeps a dancer's partner under Standard Finish all fight", () => {
    const timeline = buildBuffTimeline([{ buff: "DNC.standard", first: 0 }], 200, true);
    for (const time of [0, 29, 31, 95, 199]) {
      expect(buffsAt(timeline, time).damage, String(time)).toBeCloseTo(1.05, 10);
    }
  });
});
