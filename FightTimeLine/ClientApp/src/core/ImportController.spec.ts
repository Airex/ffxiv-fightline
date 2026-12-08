// the test helpers first, as the other specs: loading the commands first meets UndoRedo half loaded
import "../tests/testFunctions";
import { DefaultRoleStats } from "../Jobs/FFXIV/defaults";
import { Holders } from "./Holders";
import { ImportController, isPlausibleHp } from "./ImportController";
import { IdGenerator } from "./Generators";
import { Role } from "./Models";
import { Parser } from "./Parser";
import { defaultSettings } from "../services/SettingsService";
import { IJobRegistryService } from "../services/jobregistry.service-interface";

describe("ImportController", () => {
  let next = 0;
  const idgen = { getNextId: () => `job${++next}` } as unknown as IdGenerator;
  const holders = { bossTargets: { initialBossTarget: "boss" } } as unknown as Holders;
  const jobRegistry = {
    getJob: (name: string) => (name === "WHM" ? { name, role: Role.Healer } : undefined),
  } as unknown as IJobRegistryService;

  const parser = (jobs: string[], hp: [number, number][] = []) => ({
    players: jobs.map((job, i) => ({ id: i + 1, job, actorName: job + " player", role: 1 })),
    playerMaxHp: () => new Map(hp),
    processCollectors: jest.fn(),
  }) as unknown as Parser;

  const statsOf = (command: { serialize(): any }) => {
    const commands = command.serialize().params.commands as { name: string; params: any }[];
    const stats = commands.find((c) => c.name === "changeJobStats");
    return stats && { id: stats.params.id, stats: JSON.parse(stats.params.newData), addId: commands.find((c) => c.name === "addJob").params.id };
  };

  // without stats every shield came to 0 and each attack warned that HP was not set
  it("gives an imported job the stats of its role, as a job added by hand", () => {
    const found = statsOf(new ImportController(idgen, holders, jobRegistry).buildImportCommand(defaultSettings(), parser(["WHM"])));

    expect(found.stats).toEqual(DefaultRoleStats[Role.Healer]);
    expect(found.id).toBe(found.addId);
  });

  it("takes the player's HP from the log", () => {
    const found = statsOf(new ImportController(idgen, holders, jobRegistry)
      .buildImportCommand(defaultSettings(), parser(["WHM"], [[1, 98765]])));

    expect(found.stats).toEqual({ ...DefaultRoleStats[Role.Healer], hp: 98765 });
  });

  it("keeps the role's HP when the log's is not one a player can have", () => {
    const found = statsOf(new ImportController(idgen, holders, jobRegistry)
      .buildImportCommand(defaultSettings(), parser(["WHM"], [[1, 12]])));

    expect(found.stats.hp).toBe(DefaultRoleStats[Role.Healer].hp);
  });

  it("leaves a job it does not know without stats", () => {
    expect(statsOf(new ImportController(idgen, holders, jobRegistry)
      .buildImportCommand(defaultSettings(), parser(["XYZ"])))).toBeUndefined();
  });

  it("knows the HP a player can have", () => {
    expect(isPlausibleHp(70000)).toBe(true);
    expect(isPlausibleHp(0)).toBe(false);
    expect(isPlausibleHp(undefined)).toBe(false);
    expect(isPlausibleHp(NaN)).toBe(false);
    expect(isPlausibleHp(1e9)).toBe(false);
  });
});
