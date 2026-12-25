import { IJob, Role, SupportedLanguages } from "../../../core/Models";
import { FFXIVJobRegistryService } from "../../../services/jobregistry-ffxiv.service";
import { findJob, jobColumns, jobCounts, jobTile, moveFocus, positionOf, ROLE_GROUPS } from "./addJob.model";

const registry = new FFXIVJobRegistryService();
const jobs = registry.getJobs();
const slots = registry.getSlots();
const en = SupportedLanguages.en;
const names = (list: { name: string }[]) => list.map(j => j.name);

describe("the jobs of the Add Job panel", () => {
  it("has a column for every role a job can have", () => {
    const roles = Object.values(Role).filter(r => typeof r === "number");

    expect(ROLE_GROUPS.map(g => g.role).sort()).toEqual(roles.sort());
    expect(new Set(ROLE_GROUPS.map(g => g.labelKey)).size).toBe(ROLE_GROUPS.length);
  });

  it("lists every job once, under its role", () => {
    const columns = jobColumns(jobs, en);

    expect(columns.map(c => c.id)).toEqual(["tank", "healer", "melee", "ranged", "caster"]);
    expect(columns.flatMap(c => c.jobs)).toHaveLength(jobs.length);
    expect(names(columns[0].jobs)).toEqual(["WAR", "PLD", "DRK", "GNB"]);
    expect(columns.every(c => c.jobs.every(j => j.role === c.role))).toBe(true);
  });

  it("gives the damage dealers one colour and tanks and healers their own", () => {
    expect(jobColumns(jobs, en).map(c => c.color)).toEqual(["tank", "healer", "dps", "dps", "dps"]);
  });

  it("leaves out a role without jobs", () => {
    const tanks = jobs.filter(j => j.role === Role.Tank);

    expect(jobColumns(tanks, en).map(c => c.id)).toEqual(["tank"]);
    expect(jobColumns(undefined, en)).toEqual([]);
  });

  it("shows the abbreviation and the full name of the language", () => {
    const whm = jobs.find(j => j.name === "WHM")!;

    expect(jobTile(whm, en)).toMatchObject({ name: "WHM", abbr: "WHM", fullName: "White Mage" });
    expect(jobTile(whm, SupportedLanguages.de)).toMatchObject({ name: "WHM", abbr: "WMA", fullName: "Weißmagier" });
    expect(jobTile(whm, SupportedLanguages.ja).fullName).toBe("白魔道士");
  });

  it("falls back to the English names", () => {
    const job = { name: "XYZ", fullName: "Example", role: Role.Tank, abilities: {} } as IJob;

    expect(jobTile(job, SupportedLanguages.fr)).toMatchObject({ abbr: "XYZ", fullName: "Example" });
    expect(jobTile(job, undefined)).toMatchObject({ abbr: "XYZ", fullName: "Example" });
    expect(jobTile({ ...job, fullName: undefined }, en).fullName).toBe("XYZ");
  });

  // the panel shows these names: a job without one, or one written in lower case, stands out
  it.each(Object.values(SupportedLanguages))("has a full name for every job in %s, starting with a capital", (language) => {
    const bad = jobs
      .map(j => jobTile(j, language))
      .filter(t => !t.fullName || t.fullName === t.name || t.fullName[0] !== t.fullName[0].toLocaleUpperCase())
      .map(t => t.name + ": " + t.fullName);

    expect(bad).toEqual([]);
  });
});

describe("the role slots of the Add Job panel", () => {
  const columns = jobColumns(jobs, en, slots);

  it("head the column of their role, before its jobs", () => {
    expect(columns.map(c => names(c.jobs).slice(0, 3))).toEqual([
      ["Tank", "WAR", "PLD"], ["Pure healer", "Barrier healer", "AST"], ["Melee", "DRG", "MNK"], ["Ranged", "BRD", "DNC"], ["Caster", "BLM", "RDM"],
    ]);
    expect(columns.flatMap(c => c.jobs).filter(j => j.slot).map(j => j.name)).toEqual(names(slots));
  });

  it("have names in every language", () => {
    for (const language of Object.values(SupportedLanguages)) {
      expect(slots.map(s => jobTile(s, language)).filter(t => !t.abbr || !t.fullName || t.fullName[0] !== t.fullName[0].toLocaleUpperCase())).toEqual([]);
    }
  });

  it("are found by typing only where no job is", () => {
    const found = (typed: string) => findJob(columns, typed)?.name;
    expect(found("ba")).toBe("BRD");
    expect(found("bar")).toBe("BRD");
    expect(found("barr")).toBe("Barrier healer");
    expect(found("tank")).toBe("Tank");
    expect(found("pure")).toBe("Pure healer");
    expect(found("m")).toBe("MNK");
    // what found a job without the slots finds the same one with them
    const without = jobColumns(jobs, en);
    for (const a of "abcdefghijklmnopqrstuvwxyz") {
      for (const b of ["", ..."abcdefghijklmnopqrstuvwxyz"]) {
        const job = findJob(without, a + b);
        if (job) {
          expect([a + b, found(a + b)]).toEqual([a + b, job.name]);
        }
      }
    }
  });

  it("are the first lines of their column for the arrow keys", () => {
    expect(positionOf(columns, "Barrier healer")).toEqual({ column: 1, row: 1 });
    expect(positionOf(columns, "WAR")).toEqual({ column: 0, row: 1 });
    expect(moveFocus(columns, { column: 0, row: 0 }, "ArrowDown")).toEqual({ column: 0, row: 1 });
    expect(moveFocus(columns, { column: 0, row: 0 }, "ArrowRight")).toEqual({ column: 1, row: 0 });
    expect(moveFocus(columns, { column: 0, row: 0 }, "ArrowUp")).toBeNull();
  });
});

describe("how many of each job the plan has", () => {
  it("counts the jobs by name", () => {
    expect(jobCounts(["WAR", "WHM", "WAR"])).toEqual({ WAR: 2, WHM: 1 });
    expect(jobCounts([])).toEqual({});
  });
});

describe("finding a job by typing", () => {
  const columns = jobColumns(jobs, en);
  const found = (typed: string, list = columns) => findJob(list, typed)?.name;

  it("finds a job by the start of its abbreviation", () => {
    expect(found("w")).toBe("WAR");
    expect(found("wh")).toBe("WHM");
    expect(found("PLD")).toBe("PLD");
  });

  it("finds a job by the start of its name", () => {
    expect(found("pal")).toBe("PLD");
    expect(found("white")).toBe("WHM");
  });

  it("prefers an abbreviation to a name", () => {
    // Sage also starts with "sa"
    expect(found("sa")).toBe("SAM");
    expect(found("sag")).toBe("SGE");
  });

  it("finds a job by a later word of its name", () => {
    expect(found("knight")).toBe("DRK");
    expect(found("mage")).toBe("WHM");
  });

  it("finds a job by its names in the language of the site and by the English ones", () => {
    const german = jobColumns(jobs, SupportedLanguages.de);

    expect(found("krg", german)).toBe("WAR");
    expect(found("krieger", german)).toBe("WAR");
    expect(found("war", german)).toBe("WAR");
    expect(found("warrior", german)).toBe("WAR");
    expect(found("白", jobColumns(jobs, SupportedLanguages.ja))).toBe("WHM");
  });

  it("finds nothing for text no job has, and for no text", () => {
    expect(found("zzz")).toBeUndefined();
    expect(found("  ")).toBeUndefined();
  });
});

describe("moving between jobs with the arrow keys", () => {
  // tank 4, healer 4, melee 6, ranged 3, caster 4
  const columns = jobColumns(jobs, en);

  it("starts at the first job", () => {
    expect(moveFocus(columns, null, "ArrowDown")).toEqual({ column: 0, row: 0 });
    expect(moveFocus(columns, null, "ArrowLeft")).toEqual({ column: 0, row: 0 });
  });

  it("moves up and down inside a role and stops at its ends", () => {
    expect(moveFocus(columns, { column: 0, row: 0 }, "ArrowDown")).toEqual({ column: 0, row: 1 });
    expect(moveFocus(columns, { column: 0, row: 3 }, "ArrowDown")).toBeNull();
    expect(moveFocus(columns, { column: 0, row: 0 }, "ArrowUp")).toBeNull();
  });

  it("moves to the role beside it and stops at the first and the last role", () => {
    expect(moveFocus(columns, { column: 0, row: 2 }, "ArrowRight")).toEqual({ column: 1, row: 2 });
    expect(moveFocus(columns, { column: 0, row: 2 }, "ArrowLeft")).toBeNull();
    expect(moveFocus(columns, { column: 4, row: 0 }, "ArrowRight")).toBeNull();
  });

  it("lands on the last job of a role that has fewer", () => {
    // from the sixth melee to the ranged, which are three
    expect(moveFocus(columns, { column: 2, row: 5 }, "ArrowRight")).toEqual({ column: 3, row: 2 });
  });

  it("ignores other keys and a panel without jobs", () => {
    expect(moveFocus(columns, { column: 0, row: 0 }, "Enter")).toBeNull();
    expect(moveFocus([], null, "ArrowDown")).toBeNull();
  });

  it("knows where a job is", () => {
    expect(positionOf(columns, "SCH")).toEqual({ column: 1, row: 1 });
    expect(positionOf(columns, "BLU")).toBeNull();
  });
});
