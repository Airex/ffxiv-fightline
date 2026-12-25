import { addPhase, aoe, boss, damage, job, jobs, play } from "../../tests/testFunctions";
import { LocalStorageService } from "../../services/LocalStorageService";
import { IExportItemCommon, IExportResultSet, ITableOptions } from "../ExportModels";
import { DamageType, IBossAbility } from "../Models";
import { packBossCasts } from "../PullAlignment";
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
  const build = (p: ReturnType<typeof play>, options: ITableOptions = {}, withPull = true, data = pull, align?: boolean): IExportResultSet =>
    new PullComparisonTemplate().buildTable({
      holders: p.holders,
      options,
      presenter: new PresenterManager(new LocalStorageService()),
      jobRegistry: null,
      translate,
      pull: withPull ? { data, onTimeMs: 3000, align } : undefined,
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

  it("lists in a phase what is in it by the time of the plan", () => {
    const p = plan();
    // the pull used Reprisal, planned at 1:00, at 1:01: after the first phase here
    const first = addPhase(p, "0:20", "1:00", "P1");
    addPhase(p, "1:01", "3:00", "P2");
    const names = (ph: string) => build(p, { ph }).rows.map((r) => r.filterData.ability.ability.name);
    expect(names(first)).toEqual(["Provoke", "Reprisal"]);
    expect(names("all")).toEqual(["Provoke", "Reprisal", "Rampart"]);
  });

  /** The plan with casts of the boss from FFLogs every 20 s to 4:00. */
  const castPlan = () => {
    const p = plan();
    for (let s = 20; s <= 240; s += 20) {
      const offset = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      p.controller.attacks.addBossAttack("", { name: "Cast " + s, offset, type: DamageType.Magical, fflogsAttackSource: "cast" } as IBossAbility);
    }
    return p;
  };
  /** The boss's casts of a pull that runs `ahead` seconds ahead from 1:40 of the plan on. */
  const bossCasts = (ahead: number) =>
    packBossCasts(Array.from({ length: 12 }, (_, i) => 20 + i * 20).map((s) => ({ name: "Cast " + s, ms: (s < 100 ? s : s - ahead) * 1000 })));

  // Rampart, planned at 2:00, pressed at 1:49 of a pull that is 11 s ahead there
  const ahead = (seconds: number): PullData => ({
    ...pull,
    casts: [...pull.casts, { player: "Tank", job: "WAR", ability: "Rampart", at: at(120 - seconds) }],
    bossCasts: bossCasts(seconds),
    durationMs: 600000,
  });

  it("has a column for how far the pull was ahead, with the log's time left as the pull's", () => {
    const set = build(castPlan(), {}, true, ahead(11));

    expect(set.columns.map((c) => c.name)).toEqual(["job", "ability", "planned", "pullAt", "shift", "result"]);
    expect(column(set, "planned")).toEqual([undefined, "01:00", "02:00"]);
    expect(column(set, "pullAt")).toEqual(["00:30", "01:01", "01:49"]);
    expect(column(set, "shift")).toEqual([undefined, undefined, 'pullComparison.shift.ahead {"seconds":11}']);
    expect(set.rows.map((r) => r.filterData.status)).toEqual(["extra", "onTime", "onTime"]);
  });

  it("has no such column without a shift of 2 s, or with following the boss's timeline off", () => {
    const names = (set: IExportResultSet) => set.columns.map((c) => c.name);
    expect(names(build(castPlan(), {}, true, ahead(1)))).not.toContain("shift");

    const off = build(castPlan(), {}, true, ahead(11), false);
    expect(names(off)).not.toContain("shift");
    expect(off.rows.map((r) => r.filterData.status)).toEqual(["extra", "onTime", "early"]);
  });

  it("keeps the column when the rows with a shift are hidden", () => {
    const set = build(castPlan(), { [PullComparisonOptions.HideOnTime]: true }, true, ahead(11));
    expect(set.columns.map((c) => c.name)).toContain("shift");
    expect(set.rows.map((r) => r.filterData.status)).toEqual(["extra"]);
  });

  it("says which planned uses the pull did not reach", () => {
    const set = build(plan(), {}, true, { ...pull, durationMs: 100000 });

    expect(column(set, "result")[2]).toBe('pullComparison.status.notReached {"seconds":0}');
    expect(column(set, "pullAt")[2]).toBeUndefined();
    const cell = set.rows[2].cells[set.columns.findIndex((c) => c.name === "result")].items[0] as IExportItemCommon;
    expect(cell.tone).toBe("muted");
  });

  it("is empty without a pull, and read only", () => {
    const template = new PullComparisonTemplate();
    expect(build(plan(), {}, false).rows).toEqual([]);
    expect(template.getActions()).toEqual([]);
    expect(template.getLegendHint()).toBe("tableview.pullComparison.hint");
  });
});
