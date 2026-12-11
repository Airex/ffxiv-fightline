import { aoe, boss, damage, job, jobs, play } from "../../tests/testFunctions";
import { LocalStorageService } from "../../services/LocalStorageService";
import { IExportItemCommon, IExportResultSet, ITableOptions } from "../ExportModels";
import { PresenterManager } from "../PresentationManager";
import { CooldownUseOptions, CooldownUseTemplate } from "./CooldownUseTemplate";

/** Every message as its key and parameters, to see which one a cell gives. */
const translate = (key: string, params?: Record<string, unknown>) =>
  params ? `${key} ${JSON.stringify(params)}` : key;

describe("CooldownUseTemplate", () => {
  afterEach(() => localStorage.clear());

  const plan = () =>
    play(
      job("WHM"),
      job("WAR"),
      boss("4:30", "Raidwide", damage(10000), aoe),
      // Rampart, 90 s: 0:00, 1:30, 3:00, 4:30 fit; used at 0:45 the wait costs the one at 4:30
      jobs.WAR("0:45", "Rampart"),
      jobs.WAR("2:15", "Rampart")
    );
  const build = (p: ReturnType<typeof play>, options: ITableOptions = {}): IExportResultSet =>
    new CooldownUseTemplate().buildTable({
      holders: p.holders,
      options,
      presenter: new PresenterManager(new LocalStorageService()),
      jobRegistry: null,
      translate,
    });
  const text = (set: IExportResultSet, row: number, column: string) =>
    set.rows[row].cells[set.columns.findIndex((c) => c.name === column)].items.map((i) => (i as IExportItemCommon).text);
  const rowOf = (set: IExportResultSet, ability: string) =>
    set.rows.findIndex((r) => r.filterData.ability.ability.name === ability);

  it("has a row for each ability of each job, tanks first, with the job, the ability, its uses and its drift", () => {
    const p = plan();
    const set = build(p);
    expect(set.columns.map((c) => c.name)).toEqual(["job", "ability", "uses", "drift"]);
    expect(set.headers).toHaveLength(1);
    expect(set.rows[0].filterData.job.id).toBe("WAR");
    expect(set.rows[set.rows.length - 1].filterData.job.id).toBe("WHM");

    const rampart = rowOf(set, "Rampart");
    expect(text(set, rampart, "uses")).toEqual(['tableview.cooldown.uses {"used":2,"possible":4}']);
    expect(text(set, rampart, "drift")).toEqual(['tableview.cooldown.drift {"time":"00:45","count":1}']);
    const drift = set.rows[rampart].cells[3].items[0] as IExportItemCommon;
    expect(drift.refId).toBe(p.holders.itemUsages.getAll().find((u) => u.offset === "00:45").id);
    expect(drift.tone).toBe("drift");
  });

  it("can leave out the abilities the plan does not use", () => {
    const p = plan();
    const all = build(p);
    const used = build(p, { [CooldownUseOptions.HideUnused]: true });
    expect(all.rows.length).toBeGreaterThan(used.rows.length);
    expect(used.rows.map((r) => r.filterData.ability.ability.name)).toEqual(["Rampart"]);
  });

  it("is read only, with an option and a hint", () => {
    const tpl = new CooldownUseTemplate();
    expect(tpl.getActions()).toEqual([]);
    expect(tpl.loadOptions().map((o) => o.name)).toEqual([CooldownUseOptions.HideUnused]);
    expect(tpl.getLegendHint()).toBe("tableview.cooldown.hint");
  });
});
