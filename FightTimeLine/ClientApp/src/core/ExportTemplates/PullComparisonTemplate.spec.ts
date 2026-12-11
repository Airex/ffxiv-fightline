import { aoe, boss, damage, job, jobs, play } from "../../tests/testFunctions";
import { LocalStorageService } from "../../services/LocalStorageService";
import { IExportItemCommon, IExportResultSet, ITableOptions } from "../ExportModels";
import { PresenterManager } from "../PresentationManager";
import { PullData } from "../PullComparison";
import { startOffsetConst } from "../Utils";
import { PullComparisonOptions, PullComparisonTemplate } from "./PullComparisonTemplate";

const translate = (key: string, params?: Record<string, unknown>) =>
  params ? `${key} ${JSON.stringify(params)}` : key;
const at = (seconds: number) => startOffsetConst + seconds * 1000;

describe("PullComparisonTemplate", () => {
  afterEach(() => localStorage.clear());

  const plan = () =>
    play(job("WAR"), boss("5:00", "Raidwide", damage(10000), aoe), jobs.WAR("1:00", "Reprisal"), jobs.WAR("2:00", "Rampart"));
  const pull: PullData = {
    code: "abc",
    fight: 3,
    name: "Fight",
    players: [{ name: "Tank", job: "WAR" }],
    casts: [
      { player: "Tank", job: "WAR", ability: "Reprisal", at: at(61) },
      { player: "Tank", job: "WAR", ability: "Provoke", at: at(30) },
    ],
  };
  const build = (p: ReturnType<typeof play>, options: ITableOptions = {}, withPull = true): IExportResultSet =>
    new PullComparisonTemplate().buildTable({
      holders: p.holders,
      options,
      presenter: new PresenterManager(new LocalStorageService()),
      jobRegistry: null,
      translate,
      pull: withPull ? { data: pull, onTimeMs: 3000 } : undefined,
    });
  const column = (set: IExportResultSet, name: string) =>
    set.rows.map((r) => (r.cells[set.columns.findIndex((c) => c.name === name)].items[0] as IExportItemCommon)?.text);

  it("has a row for each planned use and each use not in the plan, by time", () => {
    const set = build(plan());
    expect(set.columns.map((c) => c.name)).toEqual(["job", "ability", "planned", "pullAt", "result"]);
    expect(set.rows.map((r) => r.filterData.ability.ability.name)).toEqual(["Provoke", "Reprisal", "Rampart"]);
    expect(column(set, "planned")).toEqual([undefined, "01:00", "02:00"]);
    expect(column(set, "pullAt")).toEqual(["00:30", "01:01", undefined]);
    expect(column(set, "result")).toEqual([
      'pullComparison.status.extra {"seconds":0}',
      'pullComparison.status.onTime {"seconds":1}',
      'pullComparison.status.missed {"seconds":0}',
    ]);
  });

  it("opens the planned use from its row", () => {
    const p = plan();
    const set = build(p);
    const reprisal = p.holders.itemUsages.getAll().find((u) => u.ability.ability.name === "Reprisal");
    const cell = set.rows[1].cells[1].items[0] as IExportItemCommon;
    expect(cell.refId).toBe(reprisal.id);
  });

  it("can leave out the uses on time", () => {
    const set = build(plan(), { [PullComparisonOptions.HideOnTime]: true });
    expect(set.rows.map((r) => r.filterData.status)).toEqual(["extra", "missed"]);
  });

  it("is empty without a pull, and read only", () => {
    const template = new PullComparisonTemplate();
    expect(build(plan(), {}, false).rows).toEqual([]);
    expect(template.getActions()).toEqual([]);
    expect(template.getLegendHint()).toBe("tableview.pullComparison.hint");
  });
});
