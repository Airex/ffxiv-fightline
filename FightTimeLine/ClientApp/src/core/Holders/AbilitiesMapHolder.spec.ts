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
