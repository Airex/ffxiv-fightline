import { createController, createHolders } from "../../tests/testFunctions";
import { calculateMitigationForAllAttacks } from "../Defensives/functions";
import { AttackNameColumn } from "../ExportTemplates/Columns/AttackNameColumn";
import { IExportItemCommon } from "../ExportModels";
import { DamageType, DefaultTags, defaultView, IView } from "../Models";
import { lethalPlayerNames, showsLethalAttacks } from "./Lethal";

afterEach(() => {
  localStorage.clear();
});

/** WAR with 100 000 HP and WHM with 50 000, and a raidwide of 80 000 that kills the WHM. */
function plan() {
  const holders = createHolders();
  const controller = createController(holders);
  controller.party.addJob("WAR", "WAR");
  controller.party.addJob("WHM", "WHM");
  controller.party.setJobStats("WAR", { hp: 100000 });
  controller.party.setJobStats("WHM", { hp: 50000 });
  controller.attacks.addBossAttack("", {
    offset: "0:10",
    type: DamageType.All,
    rawDamage: 80000,
    name: "Big",
    tags: [DefaultTags[1]],
  } as any);
  controller.attacks.addBossAttack("", {
    offset: "0:20",
    type: DamageType.All,
    rawDamage: 1000,
    name: "Small",
    tags: [DefaultTags[1]],
  } as any);
  const presenter = (controller as any).presenterManager;
  controller.view.applyView(presenter.view);
  const work = () => controller.overlays.setSurvival(calculateMitigationForAllAttacks(holders));
  const attack = (name: string) => holders.bossAttacks.getByName(name)[0];
  const item = (name: string) => (attack(name) as any).item as { className: string; title: string };
  const setView = (view: Partial<IView>) => {
    presenter.view = { ...presenter.view, ...view };
    controller.view.applyView(presenter.view);
  };
  return { holders, controller, presenter, work, attack, item, setView };
}

const isLethal = (className: string) => className.split(" ").includes("lethal");

describe("lethalPlayerNames", () => {
  it("names each player the attack kills once", () => {
    const { holders, attack } = plan();
    const results = calculateMitigationForAllAttacks(holders);

    expect(lethalPlayerNames(holders, results.get(attack("Big").id))).toEqual(["WHM"]);
    expect(lethalPlayerNames(holders, results.get(attack("Small").id))).toEqual([]);
    expect(lethalPlayerNames(holders, undefined)).toEqual([]);
  });
});

describe("showsLethalAttacks", () => {
  it("is on by default, also for a view saved before the option existed", () => {
    expect(showsLethalAttacks(defaultView())).toBe(true);
    const { lethalAttacks, ...older } = defaultView();
    expect(showsLethalAttacks(older)).toBe(true);
    expect(showsLethalAttacks({ ...defaultView(), lethalAttacks: false })).toBe(false);
  });
});

describe("View → Lethal Attacks on the timeline", () => {
  it("outlines the attack that kills, with who dies in its tooltip", () => {
    const { work, item } = plan();
    work();

    expect(isLethal(item("Big").className)).toBe(true);
    expect(item("Big").title).toContain("☠ WHM");
    expect(isLethal(item("Small").className)).toBe(false);
    expect(item("Small").title).not.toContain("☠");
  });

  it("follows the plan: names who die now, and nobody once nobody dies", () => {
    const { controller, work, item } = plan();
    work();

    controller.party.setJobStats("WAR", { hp: 10000 });
    work();
    expect(item("Big").title).toContain("☠ WAR, WHM");

    controller.party.setJobStats("WAR", { hp: 1000000 });
    controller.party.setJobStats("WHM", { hp: 1000000 });
    work();
    expect(isLethal(item("Big").className)).toBe(false);
    expect(item("Big").title).not.toContain("☠");
  });

  // off draws what the timeline drew before the option existed
  it("draws nothing when turned off, and outlines again when turned on", () => {
    const { work, item, setView } = plan();
    work();

    setView({ lethalAttacks: false });
    expect(isLethal(item("Big").className)).toBe(false);
    expect(item("Big").title).not.toContain("☠");

    setView({ lethalAttacks: true });
    expect(isLethal(item("Big").className)).toBe(true);
  });
});

describe("View → Lethal Attacks in the tables", () => {
  const cell = (view: IView) => {
    const { holders, attack } = plan();
    return (name: string) =>
      new AttackNameColumn({ view } as any, undefined, true).buildCell(holders, attack(name));
  };

  it("outlines the name of an attack that kills and names who dies", () => {
    const of = cell(defaultView());

    expect(of("Big").cellClass).toContain("lethal");
    expect((of("Big").items[0] as IExportItemCommon).tooltip).toContain("☠ WHM");
    expect(of("Small").cellClass || "").not.toContain("lethal");
  });

  it("leaves the cell as it was when turned off", () => {
    const of = cell({ ...defaultView(), lethalAttacks: false });

    expect(of("Big").cellClass || "").not.toContain("lethal");
    expect((of("Big").items[0] as IExportItemCommon).tooltip).toBeFalsy();
  });
});
