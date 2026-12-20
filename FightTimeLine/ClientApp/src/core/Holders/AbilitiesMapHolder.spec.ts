import { FFXIVJobRegistryService } from "../../services/jobregistry-ffxiv.service";
import { job, play } from "../../tests/testFunctions";

afterEach(() => {
  localStorage.clear();
});

describe("finding an ability by job and name", () => {
  it("finds it, any case, and nothing for another job or name", () => {
    const p = play(job("WAR"), job("PLD"));
    const rampart = p.holders.abilities.getByParentAndAbility("WAR", "Rampart");
    expect(rampart.job.id).toBe("WAR");
    expect(p.holders.abilities.getByParentAndAbility("WAR", "rAmPaRt")).toBe(rampart);
    expect(p.holders.abilities.getByParentAndAbility("PLD", "Rampart")).not.toBe(rampart);
    expect(p.holders.abilities.getByParentAndAbility("WAR", "Hallowed Ground")).toBeUndefined();
  });

  it("is right again after abilities are taken away and added back", () => {
    const p = play(job("WAR"));
    const abilities = p.holders.abilities;
    const rampart = abilities.getByParentAndAbility("WAR", "Rampart");
    abilities.remove([rampart.id]);
    expect(abilities.getByParentAndAbility("WAR", "Rampart")).toBeUndefined();
    abilities.add(rampart);
    expect(abilities.getByParentAndAbility("WAR", "Rampart")).toBe(rampart);
    abilities.clear();
    expect(abilities.getByParentAndAbility("WAR", "Rampart")).toBeUndefined();
  });

  it("finds the jobs added later", () => {
    const p = play(job("WAR"));
    expect(p.holders.abilities.getByParentAndAbility("WAR", "Rampart")).toBeDefined();
    p.controller.party.addJob("SCH", "SCH");
    expect(p.holders.abilities.getByParentAndAbility("SCH", "Adloquium")?.job.id).toBe("SCH");
  });
});

describe("finding an ability by a translated or former name", () => {
  it("finds it by its name in another language, any case", () => {
    const p = play(job("PLD"));
    const guardian = p.holders.abilities.getByParentAndAbility("PLD", "Guardian");
    expect(p.holders.abilities.getByParentAndTranslatedAbility("PLD", "Heilige Wacht")).toBe(guardian);
    expect(p.holders.abilities.getByParentAndTranslatedAbility("PLD", "garde extrême")).toBe(guardian);
  });

  it("finds it by a name it had before a rename", () => {
    const p = play(job("PLD"));
    const guardian = p.holders.abilities.getByParentAndAbility("PLD", "Guardian");
    expect(p.holders.abilities.getByParentAndTranslatedAbility("PLD", "Wächter")).toBe(guardian);
    expect(p.holders.abilities.getByParentAndTranslatedAbility("PLD", "GARDIEN")).toBe(guardian);
    expect(p.holders.abilities.getByParentAndTranslatedAbility("WAR", "Wächter")).toBeUndefined();
  });
});

describe("former names in the job data", () => {
  // the levels a plan can be made at: an ability may be there at some of them only
  const levels = [50, 60, 70, 80, 90, 100];

  it("never name another ability of the same job, so a saved use opens on the ability it was", () => {
    const clashes: string[] = [];
    for (const level of levels) {
      const registry = new FFXIVJobRegistryService();
      registry.setLevel(level);
      for (const j of registry.getJobs()) {
        const abilities = [...Object.values(j.abilities), ...(j.stances || []).map((s) => s.ability)];
        for (const a of abilities) {
          for (const former of a.formerNames || []) {
            const upper = former.toUpperCase();
            const other = abilities.find(
              (b) =>
                b.name !== a.name &&
                [b.name, ...Object.values(b.translation || {})].some((n) => !!n && n.toUpperCase() === upper)
            );
            if (other) {
              clashes.push(`${level} ${j.name}: ${a.name}'s "${former}" is ${other.name}'s`);
            }
          }
        }
      }
    }
    expect([...new Set(clashes)]).toEqual([]);
  });
});
