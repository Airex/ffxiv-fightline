import { createController, createHolders } from "../../tests/testFunctions";
import { LocalStorageService } from "../../services/LocalStorageService";
import { tableTemplateOf } from "../../pages/fightline/menu/menu.model";
import { IExportCell, IExportItemCommon, IExportResultSet, ITableOptions } from "../ExportModels";
import { FightTimeLineController } from "../FightTimeLineController";
import { Holders } from "../Holders";
import { BossAttackFFlogs, IBossAbility, TimeOffset } from "../Models";
import { PresenterManager } from "../PresentationManager";
import { DamageTakenOptions, DamageTakenTemplate } from "./DamageTakenTemplate";

/** Every message as its key and parameters, to see which one a cell gives. */
const translate = (key: string, params?: Record<string, unknown>) =>
  params ? `${key} ${JSON.stringify(params)}` : key;

describe("DamageTakenTemplate", () => {
  let holders: Holders;
  let c: FightTimeLineController;
  let tpl: DamageTakenTemplate;

  const addAttack = (offset: string, name: string, rawDamage: number, more: Partial<IBossAbility> = {}) =>
    c.attacks.addBossAttack(null, { offset: offset as TimeOffset, name, rawDamage, tags: ["AoE"], ...more } as IBossAbility);
  const imported = (fflogsData: BossAttackFFlogs): Partial<IBossAbility> => ({
    fflogsAttackSource: "damage",
    fflogsData,
  });
  const defaults = (): ITableOptions =>
    Object.fromEntries(tpl.loadOptions(holders).map((o) => [o.name, o.defaultValue]));
  const build = (options: ITableOptions = defaults()): IExportResultSet =>
    tpl.buildTable({
      holders,
      options,
      presenter: new PresenterManager(new LocalStorageService()),
      jobRegistry: null,
      translate,
    });
  const names = (set: IExportResultSet) =>
    set.rows.map((r) => (r.cells[set.columns.findIndex((col) => col.name === "boss")].items[0] as IExportItemCommon).text);
  const cellAt = (set: IExportResultSet, attack: string, job: string): IExportCell => {
    const row = set.rows[names(set).indexOf(attack)];
    return row.cells[set.columns.findIndex((col) => col.name === "dmg" + job)];
  };
  const lines = (cell: IExportCell) =>
    cell.items.map((i) => [(i as IExportItemCommon).text, (i as IExportItemCommon).tone]);

  beforeEach(() => {
    localStorage.clear();
    holders = createHolders();
    c = createController(holders);
    tpl = new DamageTakenTemplate();
    c.party.addJob("WHM", "WHM");
    c.party.addJob("WAR", "WAR");
    holders.jobs.get("WHM").replaceStats({ hp: 60000 });
    holders.jobs.get("WAR").replaceStats({ hp: 100000 });
  });

  it("has the time, the attack and its damage, then a column per player, tanks first", () => {
    addAttack("00:10", "Raidwide", 50000);
    const set = build();

    expect(set.columns.map((col) => col.name)).toEqual(["time", "boss", "bossDamage", "dmgWAR", "dmgWHM"]);
    // the column of a player: a defensive is added to it, and the job is removed from it
    const head = set.columns[4];
    expect([head.refId, head.jobId]).toEqual(["WHM", "WHM"]);
  });

  it("shows each player's damage and the HP the hit leaves", () => {
    addAttack("00:10", "Raidwide", 50000);
    const cell = cellAt(build(), "Raidwide", "WHM");

    expect(cell.lines).toBe(true);
    expect(lines(cell)).toEqual([["50k → 10k 17%", "dmg"]]);
    expect((cell.items[0] as IExportItemCommon).tooltip).toBe(
      'tableview.dmg.tipPlan {"damage":"50k","left":"10k","max":"60k","percent":17}'
    );
  });

  it("marks a hit that kills, with the overkill", () => {
    addAttack("00:10", "Raidwide", 70000);
    const set = build();

    expect(lines(cellAt(set, "Raidwide", "WHM"))).toEqual([["70k → ☠ -10k", "dmg-dead"]]);
    expect(lines(cellAt(set, "Raidwide", "WAR"))).toEqual([["70k → 30k 30%", "dmg"]]);
    expect(tpl.getLegend().map((e) => e.state)).toEqual(["death"]);
  });

  it("shows a dash for a player with no HP", () => {
    holders.jobs.get("WHM").replaceStats({});
    addAttack("00:10", "Raidwide", 50000);

    expect(lines(cellAt(build(), "Raidwide", "WHM"))).toEqual([["—", "muted"]]);
  });

  it("adds the pull's numbers and the logged damage under an imported attack", () => {
    addAttack("00:10", "Raidwide", 50000, imported({ WHM: { amount: 38000, absorbed: 2000, unmitigated: 40000 } }));
    const set = build();

    expect(lines(cellAt(set, "Raidwide", "WHM"))).toEqual([
      ["50k → 10k 17%", "dmg"],
      ['tableview.dmg.pullLine {"hit":"40k → 20k 33%"}', "dmg-sub"],
      ['tableview.dmg.loggedLine {"amount":"40k"}', "dmg-sub"],
    ]);
    // the pull did not hit the warrior: only the plan's line
    expect(lines(cellAt(set, "Raidwide", "WAR"))).toEqual([["50k → 50k 50%", "dmg"]]);
  });

  it("leaves the pull's lines out when the option is off", () => {
    addAttack("00:10", "Raidwide", 50000, imported({ WHM: { amount: 38000, unmitigated: 40000 } }));

    expect(tpl.loadOptions(holders).find((o) => o.name === DamageTakenOptions.Logged).visible).toBe(true);
    const set = build({ ...defaults(), [DamageTakenOptions.Logged]: false });
    expect(lines(cellAt(set, "Raidwide", "WHM"))).toEqual([["50k → 10k 17%", "dmg"]]);
  });

  it("offers the logged lines only in a plan with imported attacks", () => {
    addAttack("00:10", "Raidwide", 50000);

    expect(tpl.loadOptions(holders).find((o) => o.name === DamageTakenOptions.Logged).visible).toBe(false);
  });

  it("hides the attacks that hit nobody when asked", () => {
    addAttack("00:10", "Raidwide", 50000);
    addAttack("00:20", "Nobody", 50000, { tags: [], hitPattern: "targeted", hitTargets: [] });

    expect(names(build())).toEqual(["Raidwide", "Nobody"]);
    expect(names(build({ ...defaults(), [DamageTakenOptions.HideNobody]: true }))).toEqual(["Raidwide"]);
    // a player the attack does not hit has an empty cell
    expect(cellAt(build(), "Nobody", "WHM").items).toEqual([]);
  });

  it("adds a defensive from a player's cell, as well as editing the attacks", () => {
    const ids = tpl.getActions().map((a) => a.id);
    expect(ids).toContain("addCooldown");
    expect(ids).toContain("deleteAttack");
  });

  it("is a table the menus and links know", () => {
    expect(tableTemplateOf("damagetaken")).toBe("damageTaken");
    expect(tpl.name).toBe("Damage taken");
  });
});
