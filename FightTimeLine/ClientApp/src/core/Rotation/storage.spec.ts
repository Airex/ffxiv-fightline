import { loadRotationJob } from "./jobs";
import { defaultSettings, POTION, RotationJob } from "./model";
import {
  cleanRotation, cleanSettings, loadLibrary, MAX_NAME, MAX_STEPS, packedJob, packRotation, readLibrary, ROTATIONS_KEY, saveLibrary,
  unpackRotation, withoutSaved, withSaved,
} from "./storage";
import { DRK as A, exampleOf } from "./testing";

describe("rotation storage", () => {
  let job: RotationJob;
  beforeAll(async () => {
    job = await loadRotationJob("DRK");
  });

  describe("links", () => {
    it("carries a rotation whole", () => {
      const doc = exampleOf(job);
      doc.name = "Opener — 開幕";
      doc.loopStart = 12;
      doc.prepull[0].o = { breaks: false };
      doc.settings = { ...doc.settings, fight: 480, party: [{ buff: "SCH.chain", first: 7.5 }, { buff: "DNC.devilment", first: 7.2, off: true }], downtime: [[100, 130]] };
      const text = packRotation(doc, job);
      expect(text).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(packedJob(text)).toBe("DRK");
      expect(unpackRotation(text, job)).toEqual(doc);
    });

    it("is short: settings at their default are left out", () => {
      const text = packRotation(exampleOf(job), job);
      expect(text.length).toBeLessThan(320);
      const changed = exampleOf(job);
      changed.settings = { ...changed.settings, targets: 3 };
      expect(packRotation(changed, job).length).toBeGreaterThan(text.length);
    });

    it("reads nothing from text that is not a rotation", () => {
      expect(packedJob("not-a-rotation")).toBeNull();
      expect(packedJob("")).toBeNull();
      expect(unpackRotation("e30", job)).toBeNull();
      expect(unpackRotation(packRotation({ ...exampleOf(job), job: "WAR" }, job), job)).toBeNull();
    });

    it("keeps only what a rotation can hold from a link someone made up", () => {
      const evil = btoa(JSON.stringify({
        v: 1, j: "DRK", n: "<img src=x onerror=alert(1)>".repeat(10), t: [3617, "x", 1e99], s: "ABCA", l: 99,
        p: [[0, -999999], "junk"], o: { 0: { breaks: "yes", other: true } },
        x: { fight: 1e9, lock: -5, targets: "many", stats: { mainStat: "lots", weaponDamage: 200 }, party: [{ buff: "nope" }, { buff: "SCH.chain", first: -4 }], potion: 12 },
      })).replace(/=+$/, "");
      const doc = unpackRotation(evil, job);
      expect(doc.name.length).toBe(MAX_NAME);
      expect(doc.steps).toEqual([{ a: 3617 }, { a: 3617 }]);
      expect(doc.loopStart).toBe(2);
      expect(doc.prepull).toEqual([{ a: 3617, at: -30 }]);
      expect(doc.settings.fight).toBe(1800);
      expect(doc.settings.lock).toBe(0.3);
      expect(doc.settings.targets).toBe(1);
      expect(doc.settings.stats.mainStat).toBe(job.def.defaultStats.mainStat);
      expect(doc.settings.stats.weaponDamage).toBe(200);
      expect(doc.settings.party).toEqual([{ buff: "SCH.chain", first: 0 }]);
      expect(doc.settings.potion).toBe(job.potions[0].id);
    });
  });

  describe("cleaning", () => {
    it("makes an empty rotation of nothing", () => {
      for (const raw of [null, undefined, 5, "text", [], {}]) {
        const doc = cleanRotation(raw, job);
        expect(doc).toEqual({ v: 1, job: "DRK", name: "", prepull: [], steps: [], loopStart: 0, settings: defaultSettings(job) });
      }
    });

    it("keeps a step's option only when the action has it and it is not the default", () => {
      const doc = cleanRotation({
        steps: [{ a: A.tbn, o: { breaks: false, junk: true } }, { a: A.tbn, o: { breaks: true } }, { a: A.hardSlash, o: { breaks: false } }, { a: 1.5 }, { b: 1 }],
      }, job);
      expect(doc.steps).toEqual([{ a: A.tbn, o: { breaks: false } }, { a: A.tbn }, { a: A.hardSlash }]);
    });

    it("limits how long a rotation can be", () => {
      const doc = cleanRotation({ steps: new Array(MAX_STEPS + 50).fill({ a: A.hardSlash }), prepull: new Array(60).fill({ a: POTION, at: -1 }) }, job);
      expect(doc.steps.length).toBe(MAX_STEPS);
      expect(doc.prepull.length).toBe(20);
    });

    it("keeps downtime that makes sense", () => {
      const settings = cleanSettings({ downtime: [[10, 5], [20, 30], ["a", 3], [1], [40, 50]] }, job);
      expect(settings.downtime).toEqual([[20, 30], [40, 50]]);
    });

    it("keeps a buff of the user's own and the uses that are held back", () => {
      const settings = cleanSettings({
        party: [
          { buff: "SCH.chain", first: 7, delays: [0, 12.26, "x", -4, 9999] },
          { buff: "custom:1", first: 30, custom: { name: "<b>Trick</b>", duration: 15, every: 60, damage: 0.1, critical: 5, directHit: 0 } },
          { buff: "custom:2", first: 30 },
          { buff: "custom:" + "9".repeat(40), first: 0, custom: {} },
        ],
      }, job);
      expect(settings.party).toEqual([
        { buff: "SCH.chain", first: 7, delays: [0, 12.3, 0, 0, 600] },
        { buff: "custom:1", first: 30, custom: { name: "<b>Trick</b>", duration: 15, every: 60, damage: 0.1, critical: 1, directHit: 0 } },
      ]);
    });

    it("takes a buff once", () => {
      const settings = cleanSettings({ party: [{ buff: "SCH.chain", first: 7 }, { buff: "SCH.chain", first: 9 }] }, job);
      expect(settings.party).toEqual([{ buff: "SCH.chain", first: 7 }]);
    });
  });

  describe("the browser's list", () => {
    const store = () => {
      const data: Record<string, unknown> = {};
      return { getObject: <T>(key: string) => data[key] as T, setObject: (key: string, value: object) => (data[key] = JSON.parse(JSON.stringify(value))), data };
    };

    it("saves newest first, one entry for an id", () => {
      const doc = { ...exampleOf(job), name: "First" };
      let library = withSaved(readLibrary(null), "a", doc, 100);
      library = withSaved(library, "b", { ...doc, name: "Second" }, 200);
      library = withSaved(library, "a", { ...doc, name: "First again" }, 300);
      expect(library.items.map((i) => [i.id, i.name, i.modified])).toEqual([["a", "First again", 300], ["b", "Second", 200]]);
      expect(withoutSaved(library, "a").items.map((i) => i.id)).toEqual(["b"]);
    });

    it("comes back from storage as it went in", () => {
      const s = store();
      const library = withSaved(readLibrary(undefined), "a", exampleOf(job), 5);
      saveLibrary(s, library);
      expect(Object.keys(s.data)).toEqual([ROTATIONS_KEY]);
      expect(loadLibrary(s)).toEqual(library);
    });

    it("leaves out entries it cannot read", () => {
      expect(readLibrary({ items: "x" }).items).toEqual([]);
      const read = readLibrary({ items: [null, { id: 5 }, { id: "ok", job: "DRK", doc: {}, name: 7, modified: "x" }] });
      expect(read.items).toEqual([{ id: "ok", name: "", job: "DRK", modified: 0, doc: {} }]);
    });
  });
});
