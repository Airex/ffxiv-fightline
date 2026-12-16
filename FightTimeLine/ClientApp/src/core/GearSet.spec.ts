import {
  bisPage, cleanGear, editedGear, findSet, GearSet, GearSource, gearUrl, parseGearLink, planStatsOf, rotationStatsOf, sameGear, setsFor,
} from "./GearSet";
import { Role } from "./Models";
import type { JobDef } from "./Rotation/model";

const UUID = "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";
const SHARED = `sl|${UUID}`;

const setOf = (index: number, name: string, change: Partial<GearSet> = {}): GearSet => ({
  index, name, job: "WAR", level: 100,
  stats: { weaponDamage: 158, mainStat: 6472, determination: 2567, criticalHit: 3344, directHit: 1234, skillSpeed: 420, spellSpeed: 421, tenacity: 900, hp: 309782 },
  ...change,
});

describe("gear sets", () => {
  const source: GearSource = { page: SHARED, set: 2, name: "2.50 GCD" };

  describe("cleanGear", () => {
    it("takes a source as it is, and only what a source has", () => {
      expect(cleanGear(source)).toEqual(source);
      expect(cleanGear({ ...source, edited: true, more: 1 })).toEqual({ ...source, edited: true });
      expect(cleanGear({ ...source, page: "bis|sge|endwalker|anabaseios", set: 0, name: "" })).toEqual({ page: "bis|sge|endwalker|anabaseios", set: 0, name: "" });
    });

    it("trims and cuts the name, and takes only `true` for edited", () => {
      expect(cleanGear({ ...source, name: `  ${"a".repeat(300)}`, edited: "yes" })).toEqual({ ...source, name: "a".repeat(100) });
    });

    it.each([
      [undefined], [null], ["sl"], [[]], [{}],
      [{ ...source, page: undefined }], [{ ...source, page: "javascript:alert(1)" }], [{ ...source, page: `${SHARED}&x=1` }], [{ ...source, page: `${SHARED}\n` }],
      [{ ...source, page: "bis|war" }], [{ ...source, page: "bis|war|../a" }], [{ ...source, page: SHARED.toUpperCase() }],
      [{ ...source, set: -1 }], [{ ...source, set: 1.5 }], [{ ...source, set: 1000 }], [{ ...source, set: "2" }], [{ ...source, set: NaN }],
      [{ ...source, name: 5 }], [{ ...source, name: undefined }],
    ])("takes nothing else: %j", (raw) => {
      expect(cleanGear(raw)).toBeUndefined();
    });
  });

  it("compares sources by what they are", () => {
    expect(sameGear(source, { name: source.name, set: 2, page: SHARED })).toBe(true);
    expect(sameGear(source, editedGear(source))).toBe(false);
    expect(sameGear(source, undefined)).toBe(false);
    expect(sameGear({ page: "x" }, undefined)).toBe(true);
  });

  it("marks a source as edited in a new one, and none stays none", () => {
    expect(editedGear(source)).toEqual({ ...source, edited: true });
    expect(source.edited).toBeUndefined();
    expect(editedGear(undefined)).toBeUndefined();
  });

  it("makes an address from a source only", () => {
    expect(gearUrl(source)).toBe(`https://xivgear.app/?page=sl%7C${UUID}&onlySetIndex=2`);
    expect(gearUrl({ ...source, page: "https://example.com/" })).toBeNull();
    expect(gearUrl({ ...source, set: "2&x=1" })).toBeNull();
    expect(gearUrl(undefined)).toBeNull();
  });

  describe("parseGearLink", () => {
    it.each([
      [`https://xivgear.app/?page=${SHARED}`, { page: SHARED }],
      [`  https://xivgear.app/?page=sl%7C${UUID}\n`, { page: SHARED }],
      [`http://www.xivgear.app/?page=${SHARED.toUpperCase()}`, { page: SHARED }],
      [`https://xivgear.app/?page=${SHARED}&onlySetIndex=3&selectedIndex=1`, { page: SHARED, set: 3 }],
      [`https://xivgear.app/?page=bis%7Cwar%7Ccurrent&selectedIndex=0`, { page: "bis|war|current", set: 0 }],
      [`https://xivgear.app/?page=${SHARED}&onlySetIndex=-1`, { page: SHARED }],
      [`https://xivgear.app/?page=embed%7Csl%7C${UUID}&onlySetIndex=2`, { page: SHARED, set: 2 }],
      [`https://xivgear.app/#/sl/${UUID}`, { page: SHARED }],
      [`https://xivgear.app/#/embed/sl/${UUID}`, { page: SHARED }],
      ["https://xivgear.app/#/bis/sge/endwalker/anabaseios", { page: "bis|sge|endwalker|anabaseios" }],
      [`https://share.xivgear.app/share/${UUID}`, { page: SHARED }],
      [`xivgear.app/?page=${SHARED}`, { page: SHARED }],
    ])("reads %s", (text, expected) => {
      expect(parseGearLink(text)).toEqual(expected);
    });

    it.each([
      [""], ["2.50 GCD"], [UUID], [SHARED], ["https://xivgear.app/"], ["https://xivgear.app/?page=home"], ["https://xivgear.app/?page=bis|war"],
      [`https://example.com/?page=${SHARED}`], [`https://xivgear.app.example.com/?page=${SHARED}`], [`https://example.com/xivgear.app/?page=${SHARED}`],
      [`https://api.xivgear.app/?page=${SHARED}`], [`https://xivgear.app:8080/?page=${SHARED}`], [`https://xivgear.app@example.com/?page=${SHARED}`],
      [`ftp://xivgear.app/?page=${SHARED}`], [`javascript:alert(1)//xivgear.app/?page=${SHARED}`], [`javascript://xivgear.app/?page=${SHARED}`],
      ["https://xivgear.app/#/sl/%E0%A4%A"], [`https://share.xivgear.app/other/${UUID}`], [`https://share.xivgear.app/share/${UUID}/more`],
      [`https://xivgear.app/?page=${SHARED}&x=${"a".repeat(2000)}`],
    ])("is no link to a set: %s", (text) => {
      expect(parseGearLink(text)).toBeNull();
    });

    it("gives a link the address of a source comes back from", () => {
      expect(parseGearLink(gearUrl(source))).toEqual({ page: source.page, set: source.set });
    });
  });

  it("names the job's current best-in-slot sheet", () => {
    expect(bisPage("WAR")).toBe("bis|war|current");
  });

  it("takes the sets of a job from a sheet of several", () => {
    const war = setOf(0, "a");
    expect(setsFor({ page: SHARED, name: "", sets: [war, setOf(1, "b", { job: "PLD" })] }, "WAR")).toEqual([war]);
  });

  describe("findSet", () => {
    const sets = [setOf(0, "A"), setOf(2, "B"), setOf(3, "B"), setOf(4, "")];

    it("finds the set at its place when the name there is the same", () => {
      expect(findSet(sets, { ...source, set: 3, name: "B" })).toBe(sets[2]);
      expect(findSet(sets, { ...source, set: 4, name: "" })).toBe(sets[3]);
    });

    it("follows a set that moved by its name, the first of several", () => {
      expect(findSet(sets, { ...source, set: 9, name: "A" })).toBe(sets[0]);
      expect(findSet(sets, { ...source, set: 0, name: "B" })).toBe(sets[1]);
    });

    it("finds nothing when the name is gone, whatever is at its place", () => {
      expect(findSet(sets, { ...source, set: 0, name: "C" })).toBeUndefined();
    });
  });

  describe("the stats of a set", () => {
    const now = { weaponDamage: 1, mainStat: 2, determination: 3, criticalHit: 4, directHit: 5, speed: 6, tenacity: 7 };

    it("are the rotation planner's, with the speed the job uses", () => {
      const of = (speed: JobDef["speed"]) => rotationStatsOf(setOf(0, "a"), { speed } as JobDef, now);
      expect(of("sks")).toEqual({ weaponDamage: 158, mainStat: 6472, determination: 2567, criticalHit: 3344, directHit: 1234, speed: 420, tenacity: 900 });
      expect(of("sps").speed).toBe(421);
      expect(now.speed).toBe(6);
    });

    it("are a plan's, with tenacity for a tank only", () => {
      const stats = { attackMagicPotency: 6472, weaponDamage: 158, determination: 2567, criticalHit: 3344, directHit: 1234, hp: 309782 };
      expect(planStatsOf(setOf(0, "a"), Role.Tank, { tenacity: 615 })).toEqual({ ...stats, tenacity: 900 });
      expect(planStatsOf(setOf(0, "a"), Role.Melee, { tenacity: 615 })).toEqual({ ...stats, tenacity: 615 });
      expect(planStatsOf(setOf(0, "a"), Role.Healer, {})).toEqual(stats);
    });
  });
});
