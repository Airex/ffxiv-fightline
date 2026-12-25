import { jobs, job, play } from "../../tests/testFunctions";
import { createMember, createParty, PartyStorage } from "../../core/Parties";
import { SupportedLanguages } from "../../core/Models";
import { FFXIVJobRegistryService } from "../../services/jobregistry-ffxiv.service";
import { changeJobData, previewOf } from "./changeJob.model";

describe("the Change job dialog's model", () => {
  const registry = new FFXIVJobRegistryService();
  const none: PartyStorage = { version: 1, parties: [] };
  const open = (id: string, uses: ((data: any) => any)[], options: { level?: number; language?: string; parties?: PartyStorage } = {}) => {
    const { holders, controller } = play(...uses);
    const level = options.level ?? 100;
    registry.setLevel(level);
    return changeJobData(
      { controller, holders, registry, level, language: (options.language as SupportedLanguages) ?? SupportedLanguages.en, parties: options.parties ?? none },
      id
    );
  };

  afterEach(() => {
    registry.setLevel(100);
    localStorage.clear();
  });

  it("offers the jobs to change to, then the role slot, and marks those the plan has", () => {
    const data = open("WAR", [job("WAR"), job("PLD"), job("WHM")]);
    expect(data.jobs.map((j) => [j.name, j.label, j.inPlan])).toEqual([
      ["PLD", "Paladin", true], ["DRK", "Dark Knight", false], ["GNB", "Gunbreaker", false], ["Tank", "Any tank", false],
    ]);
    expect(data.player).toMatchObject({ title: "Warrior", subtitle: undefined });
  });

  it("offers a role slot the jobs and slots of its role, after the jobs", () => {
    const offered = (name: string) => open(name, [job(name)]).jobs.map((j) => j.name);
    expect(offered("Tank")).toEqual(["WAR", "PLD", "DRK", "GNB"]);
    expect(offered("Pure healer")).toEqual(["AST", "SCH", "SGE", "WHM", "Barrier healer"]);
    expect(offered("BRD").slice(-3)).toEqual(["Melee", "Ranged", "Caster"]);
    expect(offered("Ranged").slice(-2)).toEqual(["Melee", "Caster"]);
  });

  it("previews what a slot's stand-ins become", () => {
    const use = (time: string, ability: string) => (data: any) => ({
      ...data, Tank: { abilities: [...(data.Tank?.abilities || []), { ability, time }] },
    });
    const data = open("Tank", [use("0:10", "Major cooldown"), use("0:20", "Rampart")]);
    expect(data.player).toMatchObject({ title: "Any tank", icon: "/assets/images/slots/tank.svg" });
    const preview = previewOf(data, "PLD", data.counterparts("PLD"));
    expect(preview.rows.map((r) => [r.ability.name, r.choice])).toEqual([["Major cooldown", "Guardian"]]);
    expect(preview.same.map((a) => a.name)).toEqual(["Rampart"]);
    expect(data.abilities("PLD").map((a) => a.name)).toContain("Guardian");
  });

  it("has nothing for a player the plan does not have", () => {
    expect(open("WAR", [job("PLD")])).toBeUndefined();
  });

  it("lists the abilities with uses only, by their names in the language of the site", () => {
    const data = open("WAR", [jobs.WAR("0:10", "Holmgang"), jobs.WAR("0:20", "Rampart"), jobs.WAR("3:20", "Rampart")], { language: "de" });
    expect(data.used.map((a) => [a.name, a.label, a.uses]).sort()).toEqual([["Holmgang", "Holmgang", 1], ["Rampart", "Schutzwall", 2]]);
    expect(data.jobs[0].label).toBe("Paladin");
  });

  it("offers every ability the new job has at the fight level", () => {
    const names = open("WAR", [job("WAR")], { level: 80 }).abilities("PLD").map((a) => a.name);
    expect(names).toEqual(expect.arrayContaining(["Sentinel", "Cover", "Passage of Arms", "Fight or Flight", "Rampart"]));
    expect(names).not.toContain("Guardian");
    expect(names).not.toContain("Holy Sheltron");
  });

  it("shows each ability with its counterpart, and those that stay the same as one line", () => {
    const data = open("WAR", [
      jobs.WAR("0:05", "Inner Release"), jobs.WAR("0:10", "Rampart"), jobs.WAR("0:12", "Reprisal"),
      jobs.WAR("0:20", "Holmgang"), jobs.WAR("4:50", "Holmgang"),
    ]);
    const preview = previewOf(data, "PLD", data.counterparts("PLD"));

    expect(preview.same.map((a) => a.name).sort()).toEqual(["Rampart", "Reprisal"]);
    expect(preview.rows.map((r) => [r.ability.name, r.choice, r.ability.uses, r.doesNotFit])).toEqual(
      expect.arrayContaining([["Holmgang", "Hallowed Ground", 2, 1], ["Inner Release", null, 1, 0]])
    );
    expect(preview.rows).toHaveLength(2);
    expect([preview.carried, preview.leftOut, preview.all]).toEqual([3, 2, 5]);
  });

  it("gives an ability of the same name a line of its own when some of its uses do not fit", () => {
    const data = open("WAR", [jobs.WAR("0:10", "Holmgang"), jobs.WAR("0:20", "Rampart")]);
    // Holmgang carried to Rampart too takes its recast
    const preview = previewOf(data, "PLD", { ...data.counterparts("PLD"), Holmgang: "Rampart" });
    expect(preview.same).toEqual([]);
    expect(preview.rows.find((r) => r.ability.name === "Rampart")).toMatchObject({ choice: "Rampart", doesNotFit: 1 });
    // and one the user gives to none
    const without = previewOf(data, "PLD", { ...data.counterparts("PLD"), Rampart: null });
    expect(without.rows.find((r) => r.ability.name === "Rampart")).toMatchObject({ choice: null, doesNotFit: 0 });
    expect(without.leftOut).toBe(1);
  });

  it("names the saved party that has the player's stats for the new job", () => {
    const { holders, controller } = play(job("PLD"));
    controller.party.addJob("bob", "WAR", "Bob");
    const parties: PartyStorage = { version: 1, parties: [createParty("Static", [createMember("Bob", "PLD", { hp: 1 })])] };
    const data = changeJobData({ controller, holders, registry, level: 100, language: SupportedLanguages.en, parties }, "bob");
    expect([data.party("PLD"), data.party("GNB")]).toEqual(["Static", undefined]);
    expect(data.player).toMatchObject({ title: "Bob", subtitle: "Warrior" });
  });
});
