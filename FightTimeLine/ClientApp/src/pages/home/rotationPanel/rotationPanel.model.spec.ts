import { IJob, Role } from "../../../core/Models";
import type { RotationDoc } from "../../../core/Rotation/model";
import type { RotationLibrary, SavedRotation } from "../../../core/Rotation/library";
import { panelGroups, recentRotations } from "./rotationPanel.model";

function job(name: string, role: Role, icon = `/assets/${name}.png`): IJob {
  return { name, fullName: name + " full", fullNameTranslation: { en: name + " full", de: name + " voll" }, role, icon } as unknown as IJob;
}

/** The site's jobs, in its own order, which is not the planner's. */
const JOBS: IJob[] = [
  job("WHM", Role.Healer), job("BRD", Role.Range), job("DRG", Role.Melee),
  job("WAR", Role.Tank), job("PLD", Role.Tank), job("MNK", Role.Melee), job("NOICON", Role.Range, ""),
];

function saved(id: string, jobName: string, modified: number, name = id): SavedRotation {
  return { id, name, job: jobName, modified, doc: {} as RotationDoc };
}

const library = (items: SavedRotation[]): RotationLibrary => ({ version: 1, items });

describe("rotation panel", () => {
  describe("panelGroups", () => {
    it("lists the planner's jobs in its order, grouped by role in the order the roles first appear", () => {
      const groups = panelGroups(["PLD", "WAR", "MNK", "DRG", "BRD"], JOBS, "en");
      expect(groups.map(g => g.role)).toEqual([Role.Tank, Role.Melee, Role.Range]);
      expect(groups.map(g => g.jobs.map(j => j.job))).toEqual([["PLD", "WAR"], ["MNK", "DRG"], ["BRD"]]);
      expect(groups[0].jobs[0]).toEqual({ job: "PLD", name: "PLD full", icon: "/assets/PLD.png", role: Role.Tank });
    });

    it("names a job in the page's language", () => {
      expect(panelGroups(["WAR"], JOBS, "de")[0].jobs[0].name).toBe("WAR voll");
      // a language the job has no name in falls back to its English full name
      expect(panelGroups(["WAR"], JOBS, "ja")[0].jobs[0].name).toBe("WAR full");
    });

    it("leaves out a job the site does not have, and keeps one without an icon", () => {
      const groups = panelGroups(["PLD", "XYZ", "NOICON"], JOBS, "en");
      expect(groups.flatMap(g => g.jobs.map(j => j.job))).toEqual(["PLD", "NOICON"]);
      expect(groups[1].jobs[0].icon).toBe("");
    });
  });

  describe("recentRotations", () => {
    const names = ["PLD", "WAR", "DRK"];

    it("gives the rotations saved last, newest first, at most three", () => {
      const items = [saved("a", "PLD", 100), saved("b", "WAR", 400), saved("c", "DRK", 300), saved("d", "PLD", 200)];
      expect(recentRotations(library(items), names).map(r => r.id)).toEqual(["b", "c", "d"]);
      expect(recentRotations(library(items), names, 2).map(r => r.id)).toEqual(["b", "c"]);
      // the library is left as it was
      expect(items.map(r => r.id)).toEqual(["a", "b", "c", "d"]);
    });

    it("leaves out a rotation of a job the planner does not know", () => {
      const items = [saved("a", "XYZ", 500), saved("b", "WAR", 100)];
      expect(recentRotations(library(items), names).map(r => r.id)).toEqual(["b"]);
    });

    it("gives none for an empty library", () => {
      expect(recentRotations(library([]), names)).toEqual([]);
    });
  });
});
