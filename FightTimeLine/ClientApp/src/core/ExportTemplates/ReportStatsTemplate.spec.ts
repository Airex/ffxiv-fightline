import { aoe, boss, damage, job, jobs, play } from "../../tests/testFunctions";
import { LocalStorageService } from "../../services/LocalStorageService";
import { IExportItemCommon, IExportResultSet, ITableOptions } from "../ExportModels";
import { DamageType, IBossAbility } from "../Models";
import { packBossCasts } from "../PullAlignment";
import { PresenterManager } from "../PresentationManager";
import { PullSummary } from "../ReportStats";
import { startOffsetConst } from "../Utils";
import { ReportStatsOptions, ReportStatsTemplate } from "./ReportStatsTemplate";

const translate = (key: string, params?: Record<string, unknown>) =>
  params ? `${key} ${JSON.stringify(params)}` : key;
const at = (seconds: number) => startOffsetConst + seconds * 1000;

describe("ReportStatsTemplate", () => {
  afterEach(() => localStorage.clear());

  const plan = () =>
    play(
      job("WAR"),
      boss("9:00", "Raidwide", damage(10000), aoe),
      jobs.WAR("1:00", "Reprisal"),
      jobs.WAR("2:00", "Rampart"),
      jobs.WAR("3:00", "Vengeance"),
      jobs.WAR("8:00", "Holmgang")
    );
  const pull = (fight: number, seconds: number, casts: [string, number][], deaths: PullSummary["deaths"] = []): PullSummary => ({
    code: "abc",
    fight,
    name: "Boss",
    players: [{ name: "Tank", job: "WAR" }],
    casts: casts.map(([ability, s]) => ({ player: "Tank", job: "WAR", ability, at: at(s) })),
    kill: false,
    durationMs: seconds * 1000,
    deaths,
  });
  // Reprisal on time in both; Rampart late in one; Vengeance missed in both; no pull got to Holmgang
  const pulls = [
    pull(1, 300, [["Reprisal", 60], ["Rampart", 128], ["Vengeance", 400]], [
      { player: "Tank", job: "WAR", at: at(250), ability: "Flare" },
      { player: "Other", job: "WHM", at: at(100) },
    ]),
    pull(2, 300, [["Reprisal", 61], ["Rampart", 121]], [{ player: "Tank", job: "WAR", at: at(253), ability: "Flare" }]),
  ];
  const build = (p: ReturnType<typeof play>, options: ITableOptions = {}, withPulls = true, read = pulls, align?: boolean): IExportResultSet =>
    new ReportStatsTemplate().buildTable({
      holders: p.holders,
      options,
      presenter: new PresenterManager(new LocalStorageService()),
      jobRegistry: null,
      translate,
      reportStats: withPulls ? { code: "abc", pulls: read, onTimeMs: 3000, align } : undefined,
    });
  const column = (set: IExportResultSet, name: string) =>
    set.rows.map((r) => (r.cells[set.columns.findIndex((c) => c.name === name)].items[0] as IExportItemCommon)?.text);
  const abilities = (set: IExportResultSet) => set.rows.map((r) => r.filterData.ability.ability.name);

  it("has a row for each planned use, those most often not on time first, then by time", () => {
    const set = build(plan());

    expect(set.columns.map((c) => c.name)).toEqual(["job", "ability", "planned", "reached", "onTime", "late", "early", "missed", "avgOffset"]);
    expect(abilities(set)).toEqual(["Vengeance", "Rampart", "Reprisal", "Holmgang"]);
    expect(column(set, "planned")).toEqual(["03:00", "02:00", "01:00", "08:00"]);
    expect(column(set, "reached")).toEqual(["2", "2", "2", "0"]);
    expect(column(set, "late")).toEqual(["0", "1", "0", "0"]);
    expect(column(set, "missed")).toEqual(["2", "0", "0", "0"]);
    expect(column(set, "onTime")).toEqual(["0", "1", "2", "0"]);
    expect(column(set, "avgOffset")).toEqual([undefined, "+8 s", undefined, undefined]);
  });

  it("opens the planned use from its row", () => {
    const p = plan();
    const set = build(p);
    const rampart = p.holders.itemUsages.getAll().find((u) => u.ability.ability.name === "Rampart");
    expect((set.rows[1].cells[1].items[0] as IExportItemCommon).refId).toBe(rampart.id);
  });

  it("can leave out the uses on time in every pull that reached them", () => {
    const set = build(plan(), { [ReportStatsOptions.HideOnTime]: true });
    expect(abilities(set)).toEqual(["Vengeance", "Rampart", "Holmgang"]);
  });

  it("lists the deaths by attack instead, most deaths first", () => {
    const set = build(plan(), { [ReportStatsOptions.Show]: "deaths" });

    expect(set.columns.map((c) => c.name)).toEqual(["time", "attack", "deaths", "pulls", "firstDeaths", "players"]);
    expect(column(set, "time")).toEqual(["04:10–04:13", "01:40"]);
    expect(column(set, "attack")).toEqual(["Flare", "reportStats.unknownAttack"]);
    expect(column(set, "deaths")).toEqual(["2", "1"]);
    expect(column(set, "pulls")).toEqual(["2", "1"]);
    expect(column(set, "firstDeaths")).toEqual(["1", "1"]);
    expect(column(set, "players")).toEqual(["Tank (WAR) \u00d72", "Other (WHM)"]);
  });

  it("offers the uses and the deaths to show, the uses first", () => {
    const [show] = new ReportStatsTemplate().loadOptions();
    expect(show.name).toBe(ReportStatsOptions.Show);
    expect(show.defaultValue).toBe("uses");
    expect(show.options.items.map((i: { id: string }) => i.id)).toEqual(["uses", "deaths"]);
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

  it("counts a use pressed with the boss as on time where the pull runs ahead, and not with that off", () => {
    // Rampart, planned at 2:00, pressed at 1:49 of a pull that is 11 s ahead there; its death at 4:10 is 4:21 of the plan
    const ahead = [
      { ...pull(1, 300, [["Rampart", 109]], [{ player: "Tank", job: "WAR", at: at(250), ability: "Flare" }]), bossCasts: bossCasts(11) },
    ];
    const rampart = (align: boolean) => {
      const set = build(castPlan(), {}, true, ahead, align);
      const row = abilities(set).indexOf("Rampart");
      return ["reached", "onTime", "early"].map((name) => column(set, name)[row]);
    };
    expect(rampart(true)).toEqual(["1", "1", "0"]);
    expect(rampart(false)).toEqual(["1", "0", "1"]);
    const deaths = (align: boolean) => column(build(castPlan(), { [ReportStatsOptions.Show]: "deaths" }, true, ahead, align), "time");
    expect([deaths(true), deaths(false)]).toEqual([["04:21"], ["04:10"]]);
  });

  it("is empty without pulls, and read only", () => {
    const template = new ReportStatsTemplate();
    expect(build(plan(), {}, false).rows).toEqual([]);
    expect(build(plan(), { [ReportStatsOptions.Show]: "deaths" }, false).rows).toEqual([]);
    expect(template.getActions()).toEqual([]);
    expect(template.getLegendHint()).toBe("tableview.reportStats.hint");
  });
});
