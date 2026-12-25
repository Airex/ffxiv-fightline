import { FFXIVJobRegistryService } from "./jobregistry-ffxiv.service";

describe("FFXIVJobRegistryService.getJob", () => {
  const registry = new FFXIVJobRegistryService();

  it("gives the job of a name it has", () => {
    expect(registry.getJob("WAR").name).toBe("WAR");
  });

  // a saved plan can hold any text as a job's name: what every object has is no job
  it.each(["constructor", "toString", "__proto__", "hasOwnProperty", ""])("gives no job for %p", (name) => {
    expect(registry.getJob(name)).toBeUndefined();
  });
});

describe("FFXIVJobRegistryService.getSlots", () => {
  const registry = new FFXIVJobRegistryService();

  it("gives the six role slots, which getJobs does not list", () => {
    expect(registry.getSlots().map((s) => s.name)).toEqual(["Tank", "Pure healer", "Barrier healer", "Melee", "Ranged", "Caster"]);
    expect(registry.getJobs()).toHaveLength(21);
    expect(registry.getJobs().filter((j) => j.slot)).toEqual([]);
  });

  it("finds a slot and its abilities by name, as a job's", () => {
    expect(registry.getJob("Tank").slot.jobs).toEqual(["WAR", "PLD", "DRK", "GNB"]);
    expect(registry.getAbilityForJob("Tank", "Major cooldown").standIn.countedAs).toEqual({ job: "WAR", ability: "Damnation" });
    expect(registry.getAbilityForJob("Tank", "Damnation")).toBeUndefined();
  });

  it("builds the slots again for another level", () => {
    const other = new FFXIVJobRegistryService();
    other.setLevel(80);
    expect(other.getAbilityForJob("Tank", "Major cooldown").standIn.countedAs).toEqual({ job: "GNB", ability: "Nebula" });
    other.setLevel(100);
    expect(other.getAbilityForJob("Tank", "Major cooldown").standIn.countedAs).toEqual({ job: "WAR", ability: "Damnation" });
  });
});
