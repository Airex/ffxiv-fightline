import { loadRotationJob } from "./jobs";
import { defaultSettings, LATE_WEAVE, POTION, RotationJob } from "./model";
import {
  cleanRotation, cleanSettings, loadLibrary, MAX_NAME, MAX_STEPS, packedJob, packRotation, readLibrary, ROTATION_NOTES_MAX, ROTATIONS_KEY, saveLibrary,
  STEP_NOTE_MAX, unpackRotation, withoutSaved, withPublished, withSaved,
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

    it("leaves the notes and the notes on abilities out, and carries the rest", () => {
      const doc = exampleOf(job);
      const noted = {
        ...doc, notes: "## Why", steps: doc.steps.map((s, i) => (i === 2 ? { ...s, n: "weave it" } : s)),
        prepull: doc.prepull.map((s) => ({ ...s, n: "early" })),
      };
      expect(packRotation(noted, job)).toBe(packRotation(doc, job));
      expect(unpackRotation(packRotation(noted, job), job)).toEqual(doc);
    });

    it("carries a late weave", () => {
      const doc = exampleOf(job);
      const ability = doc.steps.findIndex((s) => !job.byId.get(s.a).gcd);
      doc.steps[ability] = { ...doc.steps[ability], o: { [LATE_WEAVE]: true } };
      const back = unpackRotation(packRotation(doc, job), job);
      expect(back).toEqual(doc);
      expect(back.steps[ability].o).toEqual({ late: true });
    });

    it("carries the gear set the stats came from", () => {
      const doc = exampleOf(job);
      doc.settings = { ...doc.settings, gear: { page: "bis|drk|current", set: 2, name: "2.50 — 開幕", edited: true } };
      expect(unpackRotation(packRotation(doc, job), job)).toEqual(doc);
    });

    it("is the same text as before there were gear sets, for a rotation without one", () => {
      const doc = exampleOf(job);
      doc.settings = { ...doc.settings, targets: 2, stats: { ...doc.settings.stats, speed: 500 } };
      expect(packRotation(doc, job)).toBe(
        "eyJ2IjoxLCJqIjoiRFJLIiwidCI6WzE2NDcwLDM2MTcsMTY0NzIsMzYyMywzNjMyLDczOTAsMzY5MzIsMzYzOSwzNjkyOCwyNTc1NywzNjkyOSwzNjQzLDM2OTMwLDczOTIsMjU3NTUsNzM5MywzNjI0LC0xXSwicyI6IkFCQ0RFRkdIQUlKQUtMQU1KQU5PIiwibCI6MjAsInAiOltbMTUsLTMwMF0sWzE2LC0xMDBdLFsxNywtMzBdXSwieCI6eyJzdGF0cyI6eyJ3ZWFwb25EYW1hZ2UiOjE1OCwibWFpblN0YXQiOjY0NzAsImRldGVybWluYXRpb24iOjIwODAsImNyaXRpY2FsSGl0IjozMTUwLCJkaXJlY3RIaXQiOjQyMCwic3BlZWQiOjUwMCwidGVuYWNpdHkiOjEwMTV9LCJ0YXJnZXRzIjoyfX0"
      );
    });

    it("is short: settings at their default are left out", () => {
      const text = packRotation(exampleOf(job), job);
      expect(text.length).toBeLessThan(320);
      const changed = exampleOf(job);
      changed.settings = { ...changed.settings, targets: 3 };
      expect(packRotation(changed, job).length).toBeGreaterThan(text.length);
    });

    it("carries the holds of an imported rotation, small, to a tenth of a second", () => {
      // about ten minutes of a log: a weaponskill every 2.5 s with two abilities, some without a hold
      const steps = [];
      for (let i = 0; i < 600; i++) {
        const at = Math.floor(i / 3) * 2.5 + (i % 3) * 0.71 + (i % 7) * 0.013 + 0.37;
        steps.push(i % 50 === 7 ? { a: A.hardSlash } : { a: i % 3 ? A.edge : A.hardSlash, t: Math.round(at * 100) / 100 });
      }
      // a long gap, and a hold earlier than the one before
      steps[100].t = steps[99].t + 500.04;
      steps[101].t = steps[100].t - 3.31;
      const doc = { ...exampleOf(job), steps, loopStart: steps.length, settings: { ...exampleOf(job).settings, fight: 1800 } };
      const text = packRotation(doc, job);
      const plain = packRotation({ ...doc, steps: steps.map((s) => ({ a: s.a })) }, job);
      // two characters a hold, before base64
      expect(text.length - plain.length).toBeLessThan(600 * 2 * 1.4 + 60);
      const back = unpackRotation(text, job);
      expect(back.steps.length).toBe(steps.length);
      back.steps.forEach((s, i) => {
        expect(s.a).toBe(steps[i].a);
        if (steps[i].t === undefined) {
          expect(s.t).toBeUndefined();
        } else {
          expect(Math.abs(s.t - steps[i].t)).toBeLessThanOrEqual(0.05 + 1e-9);
        }
      });
    });

    it("opens a link made before holds as it did", () => {
      const doc = exampleOf(job);
      const text = packRotation(doc, job);
      expect(JSON.parse(atob(text.replace(/-/g, "+").replace(/_/g, "/"))).h).toBeUndefined();
      expect(unpackRotation(text, job)).toEqual(doc);
      expect(unpackRotation(text, job).steps.every((s) => !("t" in s))).toBe(true);
    });

    it("carries which steps are the log's, as runs, before the pull and after", () => {
      const doc = exampleOf(job);
      const imported = {
        ...doc,
        prepull: doc.prepull.map((s) => ({ ...s, log: true as const })),
        steps: doc.steps.map((s, i) => ({ ...s, t: 0.5 + i, log: true as const })),
      };
      const text = packRotation(imported, job);
      const packed = JSON.parse(atob(text.replace(/-/g, "+").replace(/_/g, "/")));
      // an untouched import is one run
      expect(packed.g).toEqual([[0, doc.steps.length]]);
      expect(packed.gp).toEqual(doc.prepull.map((_, i) => i));
      expect(unpackRotation(text, job)).toEqual(imported);
      // a step moved or added between them breaks the run; one before the pull moved is left out
      const edited = {
        ...imported,
        prepull: imported.prepull.map((s, i) => (i === 0 ? { a: s.a, at: s.at } : s)),
        steps: imported.steps.map((s, i) => (i === 3 || i === 4 ? { a: s.a } : s)),
      };
      const editedText = packRotation(edited, job);
      const editedPacked = JSON.parse(atob(editedText.replace(/-/g, "+").replace(/_/g, "/")));
      expect(editedPacked.g).toEqual([[0, 3], [5, doc.steps.length - 5]]);
      expect(unpackRotation(editedText, job)).toEqual(edited);
      // a link made before the mark: no step is the log's
      expect(JSON.parse(atob(packRotation(doc, job).replace(/-/g, "+").replace(/_/g, "/"))).g).toBeUndefined();
      expect(unpackRotation(packRotation(doc, job), job).steps.every((s) => !("log" in s))).toBe(true);
    });

    it("reads only runs of steps there are as the log's from a link someone made up", () => {
      const made = btoa(JSON.stringify({ v: 1, j: "DRK", t: [3617], s: "AAA", l: 3, g: [[1, 99], [-1, 2], "x", [0, 0]], gp: ["a", 5] })).replace(/=+$/, "");
      expect(unpackRotation(made, job).steps).toEqual([{ a: 3617 }, { a: 3617, log: true }, { a: 3617, log: true }]);
    });

    it("leaves out of the link that a rotation came from a report that is not public", () => {
      const doc = { ...exampleOf(job), fromPrivateReport: true as const };
      const back = unpackRotation(packRotation(doc, job), job);
      expect(back.fromPrivateReport).toBeUndefined();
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

    it("keeps the notes: text with its lines, cut at its limit, none when there is nothing in them", () => {
      const notes = (raw: unknown) => cleanRotation({ notes: raw }, job).notes;
      expect(notes("  one\r\ntwo\rthree \n\n")).toBe("  one\ntwo\nthree");
      expect(notes("x".repeat(ROTATION_NOTES_MAX + 5))).toHaveLength(ROTATION_NOTES_MAX);
      // an emoji is not cut in half
      expect(notes("x".repeat(ROTATION_NOTES_MAX - 1) + "😀")).toBe("x".repeat(ROTATION_NOTES_MAX - 1));
      for (const none of ["", " \n ", 5, null, ["a"], { a: 1 }]) {
        expect("notes" in cleanRotation({ notes: none }, job)).toBe(false);
      }
    });

    it("keeps the note on an ability, before the pull too: one line, cut at its limit, none when it is empty", () => {
      const doc = cleanRotation({
        steps: [
          { a: A.edge, n: " weave\r\n  it \t late " }, { a: A.edge, n: "x".repeat(STEP_NOTE_MAX + 1) }, { a: A.edge, n: " \n" }, { a: A.edge, n: 7 },
        ],
        prepull: [{ a: A.tbn, at: -3, n: "early" }, { a: A.tbn, at: -2, n: {} }],
      }, job);
      expect(doc.steps).toEqual([{ a: A.edge, n: "weave it late" }, { a: A.edge, n: "x".repeat(STEP_NOTE_MAX) }, { a: A.edge }, { a: A.edge }]);
      expect(doc.prepull).toEqual([{ a: A.tbn, at: -3, n: "early" }, { a: A.tbn, at: -2 }]);
    });

    it("keeps a step's option only when the action has it and it is not the default", () => {
      const doc = cleanRotation({
        steps: [{ a: A.tbn, o: { breaks: false, junk: true } }, { a: A.tbn, o: { breaks: true } }, { a: A.hardSlash, o: { breaks: false } }, { a: 1.5 }, { b: 1 }],
      }, job);
      expect(doc.steps).toEqual([{ a: A.tbn, o: { breaks: false } }, { a: A.tbn }, { a: A.hardSlash }]);
    });

    it("keeps a late weave only for an ability after the pull, and only when it is on", () => {
      const doc = cleanRotation({
        steps: [
          { a: A.hardSlash, o: { [LATE_WEAVE]: true } }, { a: A.edge, o: { [LATE_WEAVE]: true } }, { a: A.edge, o: { [LATE_WEAVE]: false } },
          { a: A.edge, o: { [LATE_WEAVE]: "yes" } }, { a: A.tbn, o: { breaks: false, [LATE_WEAVE]: true } }, { a: 99999, o: { [LATE_WEAVE]: true } },
        ],
        prepull: [{ a: A.edge, at: -1, o: { [LATE_WEAVE]: true } }],
      }, job);
      expect(doc.steps).toEqual([
        { a: A.hardSlash }, { a: A.edge, o: { late: true } }, { a: A.edge }, { a: A.edge }, { a: A.tbn, o: { breaks: false, late: true } }, { a: 99999 },
      ]);
      expect(doc.prepull).toEqual([{ a: A.edge, at: -1 }]);
    });

    it("keeps a hold within the fight, in hundredths, only for steps after the pull", () => {
      const doc = cleanRotation({
        steps: [{ a: A.hardSlash, t: 1.234 }, { a: A.syphon, t: 0 }, { a: A.syphon, t: -2 }, { a: A.syphon, t: 1801 }, { a: A.syphon, t: "3" }, { a: A.syphon, t: NaN }, { a: A.syphon, t: 1800 }, { a: A.syphon, t: 0.001 }],
        prepull: [{ a: A.unmend, at: -1, t: 4 }],
      }, job);
      expect(doc.steps).toEqual([{ a: A.hardSlash, t: 1.23 }, { a: A.syphon }, { a: A.syphon }, { a: A.syphon }, { a: A.syphon }, { a: A.syphon }, { a: A.syphon, t: 1800 }, { a: A.syphon }]);
      expect(doc.prepull).toEqual([{ a: A.unmend, at: -1 }]);
    });

    it("keeps that a step is the log's only when it says so with true", () => {
      const doc = cleanRotation({
        steps: [{ a: A.hardSlash, t: 1, log: true }, { a: A.syphon, log: "yes" }, { a: A.syphon, log: 1 }, { a: A.syphon, log: false }],
        prepull: [{ a: A.unmend, at: -1, log: true }, { a: A.tbn, at: -3, log: {} }],
      }, job);
      expect(doc.steps).toEqual([{ a: A.hardSlash, t: 1, log: true }, { a: A.syphon }, { a: A.syphon }, { a: A.syphon }]);
      expect(doc.prepull).toEqual([{ a: A.unmend, at: -1, log: true }, { a: A.tbn, at: -3 }]);
    });

    it("keeps that a rotation came from a report that is not public, and nothing else in its place", () => {
      expect(cleanRotation({ fromPrivateReport: true }, job).fromPrivateReport).toBe(true);
      expect("fromPrivateReport" in cleanRotation({ fromPrivateReport: "yes" }, job)).toBe(false);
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

    it("keeps a gear set, and nothing that is not one", () => {
      const gear = { page: "bis|drk|current", set: 2, name: "2.50" };
      expect(cleanSettings({ gear: { ...gear, more: 1 } }, job).gear).toEqual(gear);
      for (const raw of [undefined, null, "x", { ...gear, page: "javascript:alert(1)" }, { ...gear, set: -1 }]) {
        expect("gear" in cleanSettings({ gear: raw }, job)).toBe(false);
      }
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

    it("keeps the mark of a published rotation through a save and the storage", () => {
      const id = "0123456789abcdef0123456789abcdef";
      const doc = exampleOf(job);
      let library = withSaved(withSaved(readLibrary(null), "a", doc, 100), "b", doc, 200);
      library = withPublished(library, "a", id);
      // marked where it is, neither moved nor saved again
      expect(library.items.map((i) => [i.id, i.modified, i.published])).toEqual([["b", 200, undefined], ["a", 100, id]]);
      library = withSaved(readLibrary(JSON.parse(JSON.stringify(library))), "a", { ...doc, name: "Changed" }, 300);
      expect(library.items[0]).toMatchObject({ id: "a", name: "Changed", published: id });
      expect("published" in withPublished(library, "a", null).items[0]).toBe(false);
      // neither the rotation nor its link knows
      expect(JSON.stringify(library.items[0].doc)).not.toContain(id);
    });

    it("drops a mark that is no id of a published rotation", () => {
      const read = (published: unknown) => readLibrary({ items: [{ id: "a", job: "DRK", doc: {}, published }] }).items[0];
      expect(read("01234567-89ab-cdef-0123-456789abcdef").published).toBe("01234567-89ab-cdef-0123-456789abcdef");
      for (const bad of ["", "abc", "../x", 5, null, {}, "g".repeat(32)]) {
        expect("published" in read(bad)).toBe(false);
      }
      expect("published" in withPublished(withSaved(readLibrary(null), "a", exampleOf(job)), "a", "nope").items[0]).toBe(false);
    });

    it("leaves out entries it cannot read", () => {
      expect(readLibrary({ items: "x" }).items).toEqual([]);
      const read = readLibrary({ items: [null, { id: 5 }, { id: "ok", job: "DRK", doc: {}, name: 7, modified: "x" }] });
      expect(read.items).toEqual([{ id: "ok", name: "", job: "DRK", modified: 0, doc: {} }]);
    });
  });
});
