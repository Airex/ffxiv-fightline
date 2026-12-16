// the test helpers first, as the other specs: loading the commands first meets UndoRedo half loaded
import "../tests/testFunctions";
import { defaultStats } from "../Jobs/FFXIV/defaults";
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

  const healer = (level: number) => defaultStats({ name: "WHM", role: Role.Healer }, level);

  const parser = (jobs: string[], hp: [number, number][] = [], privateReport = false) => ({
    players: jobs.map((job, i) => ({ id: i + 1, job, actorName: job + " player", role: 1 })),
    playerMaxHp: () => new Map(hp),
    processCollectors: jest.fn(),
    privateReport,
  }) as unknown as Parser;

  const settingOf = (command: { serialize(): any }) =>
    (command.serialize().params.commands as { name: string; params: any }[]).find((c) => c.name === "setPlanSetting")?.params;

  const statsOf = (command: { serialize(): any }) => {
    const commands = command.serialize().params.commands as { name: string; params: any }[];
    const stats = commands.find((c) => c.name === "changeJobStats");
    return stats && { id: stats.params.id, stats: JSON.parse(stats.params.newData), addId: commands.find((c) => c.name === "addJob").params.id };
  };

  // without stats every shield came to 0 and each attack warned that HP was not set
  it("gives an imported job the stats of its role, as a job added by hand", () => {
    const found = statsOf(new ImportController(idgen, holders, jobRegistry).buildImportCommand(defaultSettings(), parser(["WHM"])));

    expect(found.stats).toEqual(healer(100));
    expect(found.id).toBe(found.addId);
  });

  it("takes the player's HP from the log", () => {
    const found = statsOf(new ImportController(idgen, holders, jobRegistry)
      .buildImportCommand(defaultSettings(), parser(["WHM"], [[1, 98765]])));

    expect(found.stats).toEqual({ ...healer(100), hp: 98765 });
  });

  it("keeps the role's HP when the log's is not one a player can have", () => {
    const found = statsOf(new ImportController(idgen, holders, jobRegistry)
      .buildImportCommand(defaultSettings(), parser(["WHM"], [[1, 12]])));

    expect(found.stats.hp).toBe(healer(100).hp);
  });

  it("takes the defaults of the plan's level, and the HP from the log all the same", () => {
    const at70 = { ...holders, level: 70 } as unknown as Holders;
    const found = statsOf(new ImportController(idgen, at70, jobRegistry)
      .buildImportCommand(defaultSettings(), parser(["WHM"], [[1, 17000]])));

    expect(found.stats).toEqual({ ...healer(70), hp: 17000 });
    expect(found.stats).not.toEqual({ ...healer(100), hp: 17000 });
  });

  it("leaves a job it does not know without stats", () => {
    expect(statsOf(new ImportController(idgen, holders, jobRegistry)
      .buildImportCommand(defaultSettings(), parser(["XYZ"])))).toBeUndefined();
  });

  it("marks a plan imported from a report that is not public on FFLogs", () => {
    const controller = new ImportController(idgen, holders, jobRegistry);

    expect(settingOf(controller.buildImportCommand(defaultSettings(), parser(["WHM"], [], true))))
      .toEqual({ setting: "fromPrivateReport", prev: false, value: true });
    expect(settingOf(controller.buildImportCommand(defaultSettings(), parser(["WHM"])))).toBeUndefined();
  });

  it("marks a plan that takes the boss's attacks from such a report", () => {
    const withAttacks = { ...holders, bossAttacks: { getAll: () => [] } } as unknown as Holders;

    expect(settingOf(new ImportController(idgen, withAttacks, jobRegistry).buildImportBossAttacksCommand(defaultSettings(), parser([], [], true))))
      .toEqual({ setting: "fromPrivateReport", prev: false, value: true });
  });

  it("does not mark a plan that is marked already", () => {
    const marked = { ...holders, fromPrivateReport: true } as unknown as Holders;

    expect(settingOf(new ImportController(idgen, marked, jobRegistry).buildImportCommand(defaultSettings(), parser(["WHM"], [], true))))
      .toBeUndefined();
  });

  it("knows the HP a player can have", () => {
    expect(isPlausibleHp(70000)).toBe(true);
    expect(isPlausibleHp(0)).toBe(false);
    expect(isPlausibleHp(undefined)).toBe(false);
    expect(isPlausibleHp(NaN)).toBe(false);
    expect(isPlausibleHp(1e9)).toBe(false);
  });
});
