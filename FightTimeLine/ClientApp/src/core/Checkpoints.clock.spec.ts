import { LocalStorageService } from "../services/LocalStorageService";
import { addCheckpoint, addPhase, aoe, boss, damage, hp, job, jobs, magical, placeUse, play } from "../tests/testFunctions";
import { autoPlanJobs, outcomeOf } from "../dialogs/autoPlanDialog/autoPlan.model";
import { planClock } from "./Checkpoints";
import { IExportItemCheckbox, IExportItemCommon, IExportResultSet, trimCheckpointRows } from "./ExportModels";
import { BossAttackAndMitigationAbilities } from "./ExportTemplates/BossAttackAndMitigationAbilities";
import { CheatSheetTemplate } from "./ExportTemplates/CheatSheetTemplate";
import { CooldownUseTemplate } from "./ExportTemplates/CooldownUseTemplate";
import { DamageTakenOptions, DamageTakenTemplate } from "./ExportTemplates/DamageTakenTemplate";
import { PullComparisonTemplate } from "./ExportTemplates/PullComparisonTemplate";
import { ReportStatsTemplate } from "./ExportTemplates/ReportStatsTemplate";
import { VersionDiffTemplate } from "./ExportTemplates/VersionDiffTemplate";
import { ExportTemplateContext, TableViewTemplate } from "./BaseExportTemplate";
import { PresenterManager } from "./PresentationManager";
import { IFightSerializeData } from "./SerializeController";
import { mitigationCurve, mitigationCurveItem } from "./Survival/MitigationCurve";
import { startOffsetConst, Utils } from "./Utils";
import { PHASE_OPTION, WHOLE_FIGHT } from "./TablePhase";
import { versionMarkItems, diffPlans, planCheckpoints } from "./PlanVersionDiff";
import { clockWith } from "./Checkpoints";

// The times of a plan with a checkpoint at 6:00 as they are shown, with the View option on and off.

type Plan = ReturnType<typeof play>;
const translate = (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key);
const presenterOf = (p: Plan) => (p.controller as any).presenterManager as PresenterManager;
const clockOff = (p: Plan) => {
  const presenter = presenterOf(p);
  presenter.view = { ...presenter.view, checkpointClock: false };
};
const build = (p: Plan, template: TableViewTemplate, more: Partial<ExportTemplateContext> = {}) =>
  template.buildTable({
    holders: p.holders,
    presenter: presenterOf(p),
    jobRegistry: (p.controller as any).ctx.gameService.jobRegistry,
    options: Object.fromEntries((template.loadOptions(p.holders) || []).map((o) => [o.name, o.defaultValue])),
    translate,
    ...more,
  });
/** The first text of each row in the column, and what a Checkpoint row says. */
const column = (set: IExportResultSet, name: string) =>
  set.rows.map((r) => r.checkpoint ?? (r.cells[set.columns.findIndex((c) => c.name === name)].items[0] as IExportItemCommon)?.text);

const plan = () => {
  const p = play(job("WAR", hp(100000)), boss("5:55", "Before", aoe, damage(1000)), boss("6:00", "At", aoe, damage(1000)), boss("6:33", "After", aoe, damage(1000)));
  addCheckpoint(p, "5:30", "6:00");
  return p;
};

afterEach(() => localStorage.clear());

describe("the tables of attacks", () => {
  it("start the times again after the checkpoint, with a row where the fight restarts", () => {
    const p = plan();
    expect(column(build(p, new BossAttackAndMitigationAbilities()), "time")).toEqual(["05:55", "checkpoint.label", "00:00", "00:33"]);

    clockOff(p);
    // the row says where the fight restarts whatever the clock
    expect(column(build(p, new BossAttackAndMitigationAbilities()), "time")).toEqual(["05:55", "checkpoint.label", "06:00", "06:33"]);
  });

  it("have no such row in a plan without a checkpoint, nor one that nothing comes after", () => {
    const p = play(job("WAR"), boss("5:55", "Before"));
    expect(column(build(p, new BossAttackAndMitigationAbilities()), "time")).toEqual(["05:55"]);
    addCheckpoint(p, "5:30", "6:00");
    expect(column(build(p, new BossAttackAndMitigationAbilities()), "time")).toEqual(["05:55"]);
  });

  it("say when an ability is ready again by the clock of its part, and are free from the checkpoint on", () => {
    const p = plan();
    placeUse(p, "WAR", "Reprisal", "5:40");
    const cells = () => {
      const set = build(p, new BossAttackAndMitigationAbilities());
      const i = set.columns.findIndex((c) => c.name === "Reprisal");
      return set.rows.filter((r) => !r.checkpoint).map((r) => r.cells[i].items[0] as IExportItemCheckbox);
    };
    expect(cells().map((c) => c.state)).toEqual(["covered", "available", "available"]);

    p.controller.items.handleDelete(p.holders.itemUsages.getIds());
    placeUse(p, "WAR", "Reprisal", "5:20");
    expect(cells()[0].state).toBe("cooldown");
    expect(cells()[0].tooltip).toContain('"time":"5:20","ready":"6:00"');

    placeUse(p, "WAR", "Reprisal", "6:30");
    expect(cells()[2]).toMatchObject({ state: "covered", label: "0:30" });
    clockOff(p);
    expect(cells()[2]).toMatchObject({ state: "covered", label: "6:30" });
  });

  it("drop the row with what comes after it in Damage taken", () => {
    const p = play(job("WAR", hp(100000)), boss("5:55", "Before", aoe, damage(1000)), boss("6:33", "Nobody", damage(1000), (_, b) => ({ ...b, hitPattern: "targeted", hitTargets: [] })));
    addCheckpoint(p, "5:30", "6:00");
    const template = new DamageTakenTemplate();
    const rows = (hideNobody: boolean) =>
      column(build(p, template, { options: { [DamageTakenOptions.HideNobody]: hideNobody } }), "time");
    expect(rows(false)).toEqual(["05:55", "checkpoint.label", "00:33"]);
    expect(rows(true)).toEqual(["05:55"]);
  });

  it("of one phase have no such row before the first one, and keep one between two", () => {
    const p = plan();
    const times = (phase: string) =>
      column(build(p, new DamageTakenTemplate(), { options: { [PHASE_OPTION]: phase } }), "time");
    const after = addPhase(p, "6:00", "7:00", "P2");
    const across = addPhase(p, "5:40", "6:50", "Burn");
    expect(times(after)).toEqual(["00:00", "00:33"]);
    expect(times(across)).toEqual(["05:55", "checkpoint.label", "00:00", "00:33"]);
    // the whole fight is as without the option
    expect(times(WHOLE_FIGHT)).toEqual(["05:55", "checkpoint.label", "00:00", "00:33"]);

    const late = play(job("WAR", hp(100000)), boss("6:33", "After", aoe, damage(1000)));
    addCheckpoint(late, "5:30", "6:00");
    expect(column(build(late, new DamageTakenTemplate()), "time")).toEqual(["checkpoint.label", "00:33"]);
  });

  it("have none before the first row either when Damage taken leaves out the attack before it", () => {
    const p = play(job("WAR", hp(100000)), boss("5:55", "Nobody", damage(1000), (_, b) => ({ ...b, hitPattern: "targeted", hitTargets: [] })), boss("6:33", "After", aoe, damage(1000)));
    addCheckpoint(p, "5:30", "6:00");
    const options = { [PHASE_OPTION]: addPhase(p, "5:40", "6:50", "Burn"), [DamageTakenOptions.HideNobody]: true };
    expect(column(build(p, new DamageTakenTemplate(), { options }), "time")).toEqual(["00:33"]);
  });

  it("trims only the Checkpoint rows at the end", () => {
    const rows = ["c", "a", "c", "b", "c", "c"];
    expect(trimCheckpointRows(rows, (r) => r === "c")).toEqual(["c", "a", "c", "b"]);
    expect(trimCheckpointRows(["c"], (r) => r === "c")).toEqual([]);
  });
});

describe("the other tables", () => {
  it("the cheat sheet: the time to press, and the attacks each use is for up to the checkpoint", () => {
    const p = plan();
    placeUse(p, "WAR", "Reprisal", "5:50");
    placeUse(p, "WAR", "Rampart", "6:30");
    const set = build(p, new CheatSheetTemplate());

    expect(column(set, "time")).toEqual(["05:50", "checkpoint.label", "00:30"]);
    const forOf = (row: number) => set.rows[row].cells[2].items.map((i) => (i as IExportItemCommon).text);
    expect(forOf(0)).toEqual(["Before 05:55"]);
    expect(forOf(2)).toEqual(["After 00:33"]);
  });

  it("Cooldown use: when a use drifted", () => {
    const p = play(job("WAR"), boss("7:40", "Last"));
    addCheckpoint(p, "5:30", "6:00");
    placeUse(p, "WAR", "Rampart", "6:20");
    const drift = () => column(build(p, new CooldownUseTemplate()), "drift").filter(Boolean);
    expect(drift()).toEqual(['tableview.cooldown.drift {"time":"00:20","count":1}']);
    clockOff(p);
    expect(drift()).toEqual(['tableview.cooldown.drift {"time":"06:20","count":1}']);
  });

  it("Pull comparison: the planned times; the log's stay as the log has them", () => {
    const p = plan();
    placeUse(p, "WAR", "Reprisal", "5:50");
    placeUse(p, "WAR", "Rampart", "6:20");
    const pull = {
      data: {
        code: "a", fight: 1, name: "Boss", players: [{ name: "T", job: "WAR" }],
        casts: [{ player: "T", job: "WAR", ability: "Rampart", at: startOffsetConst + 381_000 }],
      },
      onTimeMs: 3000,
    };
    const set = build(p, new PullComparisonTemplate(), { pull });
    expect(column(set, "planned")).toEqual(["05:50", "checkpoint.label", "00:20"]);
    expect(column(set, "pullAt")).toEqual([undefined, "checkpoint.label", "06:21"]);
  });

  it("Report statistics: the planned uses and the deaths, without a row for the checkpoint", () => {
    const p = plan();
    placeUse(p, "WAR", "Rampart", "6:20");
    const death = { player: "T", job: "WAR", ability: "After", at: startOffsetConst + 394_000 };
    const reportStats = {
      code: "a", onTimeMs: 3000,
      pulls: [{ code: "a", fight: 1, name: "Boss", players: [{ name: "T", job: "WAR" }], casts: [], kill: false, durationMs: 400_000, deaths: [death] }],
    };
    expect(column(build(p, new ReportStatsTemplate(), { reportStats, options: {} }), "planned")).toEqual(["00:20"]);
    expect(column(build(p, new ReportStatsTemplate(), { reportStats, options: { show: "deaths" } }), "time")).toEqual(["00:34"]);
  });

  it("Version differences: each side by its own checkpoints, and a switched phase", () => {
    const p = play(job("WAR"), jobs.WAR("6:20", "Rampart"));
    const save = () => JSON.parse(p.controller.createSerializer().serializeFight().data) as IFightSerializeData;
    p.controller.downtimes.addDownTime({ start: Utils.getDateFromOffset("5:30"), startId: "s", end: Utils.getDateFromOffset("6:00"), endId: "e" }, "#fff", "Adds");
    const before = save();
    p.controller.downtimes.setDownTimeCheckpoint(p.holders.bossDownTime.getIds()[0], true);
    const use = p.holders.itemUsages.getAll()[0];
    p.controller.items.moveSelection(10, [use.id]);
    const after = save();

    const changes = diffPlans(before, after).changes;
    expect(changes.map((c) => [c.subject, c.kind, c.fields])).toEqual([
      ["phase", "changed", ["checkpoint"]],
      ["use", "moved", undefined],
    ]);
    // the differences themselves tell the running clock
    expect(changes[1]).toMatchObject({ valueA: "06:20", valueB: "06:30" });

    const set = build(p, new VersionDiffTemplate(), { versionDiff: { a: { name: "A", data: before }, b: { name: "B", data: after } } });
    expect(column(set, "change")).toEqual(["versions.kind.changed: versions.field.checkpoint", "checkpoint.label", "versions.kind.moved"]);
    expect(column(set, "a")).toEqual(["05:30 · 05:30–06:00 · Adds", "checkpoint.label", "06:20"]);
    expect(column(set, "b")).toEqual(["05:30 · 05:30–06:00 · Adds · checkpoint.label", "checkpoint.label", "00:30"]);

    // the marks tell the version's times by the version's clock
    const marks = versionMarkItems(p.holders, diffPlans(after, before), "V", translate, clockWith(planCheckpoints(after)));
    expect(marks.uses[0].content).toContain("00:30");
  });
});

describe("what else tells a time", () => {
  it("the warnings: the message of a use after the checkpoint", () => {
    const p = play(job("WHM"), jobs.WHM("6:20", "Divine Caress"));
    const messages = () => p.warnings().map((w) => w.message);
    expect(messages()).toEqual(["Only within 30 s after Temperance @ 06:20"]);
    addCheckpoint(p, "5:30", "6:00");
    expect(messages()).toEqual(["Only within 30 s after Temperance @ 00:20"]);
    clockOff(p);
    expect(messages()).toEqual(["Only within 30 s after Temperance @ 06:20"]);
  });

  it("the mitigation curve's tooltips", () => {
    const p = plan();
    placeUse(p, "WAR", "Reprisal", "5:50");
    const content = mitigationCurveItem(mitigationCurve(p.holders), translate, planClock(presenterOf(p))).content as string;
    const decoded = content.replace(/&quot;/g, '"');
    expect(decoded).toContain('"from":"05:50","to":"06:00"');
    expect(decoded).toContain('"name":"After","time":"00:33"');
  });

  it("the hits Auto-plan could not cover, and the time of what is dragged", () => {
    const p = play(job("WAR", hp(100000)), boss("6:33", "After", aoe, magical, damage(1000)));
    addCheckpoint(p, "5:30", "6:00");
    expect(autoPlanJobs(p.holders)).toHaveLength(1);
    const result = { remove: [], add: [], attacks: 1, uncovered: [{ attackId: p.attackId("After"), reason: "noDamage" as const }] };
    expect(outcomeOf(p.holders, result, 0).uncovered[0].time).toBe("00:33");

    const attack = p.holders.bossAttacks.getAll()[0];
    expect(p.controller.items.tooltipOnItemUpdateTime({ id: attack.id, start: Utils.getDateFromOffset("6:40"), content: "" })).toBe("00:40");
    // what is written keeps the running clock
    expect(attack.offset).toBe("06:33");
    p.controller.items.notifyMove([{ id: attack.id, start: Utils.getDateFromOffset("6:40"), content: "" }]);
    expect(attack.attack.offset).toBe("06:40");
  });

  it("the time axis", () => {
    const at = (offset: string) => Utils.getDateFromOffset(offset);
    const checkpoint = (time: string) => (t: number) => (t >= at(time).valueOf() ? at(time).valueOf() : startOffsetConst);
    const labels = (from: string, scale: string, step: number, ...ticks: string[]) =>
      ticks.map((o) => Utils.format(checkpoint(from)).minorLabels(at(o), scale, step));

    expect(labels("6:00", "second", 10, "-0:10", "5:50", "6:00", "6:10", "7:00")).toEqual(["-10", "50", "0:00", "10", "1:00"]);
    // the ticks are at whole tens of the running clock: the first of each minute says its minute
    expect(labels("6:13", "second", 10, "6:10", "6:20", "6:30", "7:10", "7:20")).toEqual(["10", "0:07", "17", "57", "1:07"]);
    expect(labels("6:13", "minute", 1, "6:00", "7:00", "8:00")).toEqual(["6:00", "0:47", "1:47"]);
  });
});
