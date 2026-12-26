import { moveStep, setStepNote } from "./edit";
import { loadRotationJob } from "./jobs";
import { RotationDoc, RotationJob } from "./model";
import { abilityIcons, abilityKey, abilityNotes } from "./notes";
import { simulate } from "./simulate";
import { DRK, rotationOf } from "./testing";

describe("what is shown of a rotation's notes", () => {
  let job: RotationJob;
  beforeAll(async () => {
    job = await loadRotationJob("DRK");
  });

  describe("the icons of the abilities", () => {
    it("are found by the name in each of the five languages, in capitals or not", () => {
      const icons = abilityIcons(job);
      const { name, icon } = job.byId.get(DRK.edge);
      const names = [name.en, name.de, name.fr, name.ja, name.cn];
      expect(new Set(names).size).toBeGreaterThan(3);
      for (const text of names) {
        expect(icons.get(abilityKey(text)), text).toBe(icon);
      }
      expect(icons.get(abilityKey("  EDGE OF SHADOW "))).toBe(icon);
      expect(icons.get(abilityKey("Fire IV"))).toBeUndefined();
    });

    it("are of every ability of the job, the first one's where two have the same name", () => {
      const icons = abilityIcons(job);
      for (const action of job.actions) {
        expect(icons.has(abilityKey(action.name.en)), action.name.en).toBe(true);
      }
      const [first, second] = job.actions;
      const same = { ...job, actions: [first, { ...second, name: first.name }] } as RotationJob;
      expect(abilityIcons(same).get(abilityKey(first.name.en))).toBe(first.icon);
    });
  });

  describe("the notes on the abilities", () => {
    const noted = (doc: RotationDoc, index: number, text: string) => setStepNote(doc, { part: "main", index }, text);
    const told = (doc: RotationDoc) => abilityNotes(simulate(job, doc), doc).map((n) => [n.number, n.action.id, n.text]);

    it("are numbered in the order the abilities are used, those before the pull first, each once however often the loop goes", () => {
      let doc: RotationDoc = {
        ...rotationOf(job, [DRK.hardSlash, DRK.edge, DRK.syphon, DRK.souleater, DRK.hardSlash, DRK.syphon, DRK.souleater], 4),
        // by their time, not by their place
        prepull: [{ a: DRK.rampart, at: -1, n: "late" }, { a: DRK.tbn, at: -3, n: "early" }],
      };
      doc = noted(noted(noted(doc, 1, "weave it"), 5, "in the loop"), 0, "start");
      const result = simulate(job, doc);
      expect(result.loop.passes).toBeGreaterThan(1);
      expect(told(doc)).toEqual([
        [1, DRK.tbn, "early"], [2, DRK.rampart, "late"], [3, DRK.hardSlash, "start"], [4, DRK.edge, "weave it"], [5, DRK.syphon, "in the loop"],
      ]);
      // the place of each in what is played
      for (const note of abilityNotes(result, doc)) {
        expect(result.placed[note.index].action).toBe(note.action);
        expect(result.placed[note.index].pass).toBe(0);
      }
    });

    it("leave out an ability that cannot be used, and count on without it", () => {
      // Bloodspiller without Blood, and an ability the job does not have
      const doc = noted(noted(noted(rotationOf(job, [DRK.hardSlash, DRK.bloodspiller, 999999, DRK.syphon]), 1, "no"), 2, "no"), 3, "yes");
      expect(told(doc)).toEqual([[1, DRK.syphon, "yes"]]);
    });

    it("are none without a note, and follow an ability that is moved", () => {
      const doc = rotationOf(job, [DRK.hardSlash, DRK.syphon, DRK.souleater, DRK.edge]);
      expect(told(doc)).toEqual([]);
      expect(told(moveStep(noted(doc, 3, "after the first"), 3, 1))).toEqual([[1, DRK.edge, "after the first"]]);
    });
  });
});
