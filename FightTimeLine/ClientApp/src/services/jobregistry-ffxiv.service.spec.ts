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
