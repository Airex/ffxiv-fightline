import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { ExportTemplateContext, TableViewTemplate } from "../BaseExportTemplate";
import {
  BooleanOptionsSetting,
  ChoiceOptionsSetting,
  IExportCell,
  IExportColumn,
  IExportResultSet,
  ITableOptionSettings,
  noTranslation,
  TableOptionSettingType,
  Translate,
} from "../ExportModels";
import { Holders } from "../Holders";
import { AbilityMap, JobMap } from "../Maps";
import { DeathGroup, deathAttackName, notOnTimeShare, reportStats, signedSeconds, UseStats } from "../ReportStats";
import { PlanClock, planClock, runningClock } from "../Checkpoints";
import { BaseColumnTemplate, IColumnTemplate } from "../TableModels";
import { roleClass } from "./Columns/CheckBoxColumn";

export const ReportStatsOptions = {
  /** what the table lists: the planned uses, or the deaths */
  Show: "show",
  /** leave out the uses on time in every pull that reached them */
  HideOnTime: "hideOnTime",
} as const;

export type ReportStatsShow = "uses" | "deaths";

/** A row of the uses: a planned use and how it went over the pulls that reached it. */
export type ReportStatsUseRow = UseStats & {
  /** The planned use: a click opens it. */
  id: string;
  job: JobMap;
  ability: AbilityMap;
};

/** A row of the deaths: a group of deaths to one attack at about one time. */
export type ReportStatsDeathRow = DeathGroup & {
  id: string;
};

/**
 * The plan against every pull of a boss in a report, from the table's link: one row per planned
 * use, with how often the pulls that reached it used it on time, late, early or not at all; or
 * one row per group of deaths to the same attack. Read only; the pulls are not part of the plan.
 */
export class ReportStatsTemplate extends TableViewTemplate<ReportStatsUseRow | ReportStatsDeathRow> {
  get name(): string {
    return "Report statistics";
  }

  public loadOptions(): ITableOptionSettings {
    const show: ChoiceOptionsSetting = {
      name: ReportStatsOptions.Show,
      defaultValue: "uses",
      displayName: marker("tableview.reportStats.show"),
      kind: TableOptionSettingType.Choice,
      visible: true,
      options: {
        items: [
          { id: "uses", text: marker("tableview.reportStats.uses") },
          { id: "deaths", text: marker("tableview.reportStats.deaths") },
        ],
      },
    };
    const hideOnTime: BooleanOptionsSetting = {
      name: ReportStatsOptions.HideOnTime,
      defaultValue: false,
      displayName: marker("tableview.reportStats.hideOnTime"),
      visible: true,
      kind: TableOptionSettingType.Boolean,
    };
    return [show, hideOnTime];
  }

  public override getLegendHint(): string {
    return marker("tableview.reportStats.hint");
  }

  /** What the table lists: the uses unless the deaths are chosen. */
  public show(context: ExportTemplateContext): ReportStatsShow {
    return context.options?.[ReportStatsOptions.Show] === "deaths" ? "deaths" : "uses";
  }

  getColumns(context: ExportTemplateContext): IColumnTemplate<ReportStatsUseRow | ReportStatsDeathRow>[] {
    const t = context.translate || noTranslation;
    if (this.show(context) === "deaths") {
      return [
        new DeathTimeColumn(planClock(context.presenter)),
        new DeathAttackColumn(t),
        new CountColumn<ReportStatsDeathRow>("deaths", "Deaths", (r) => r.deaths),
        new CountColumn<ReportStatsDeathRow>("pulls", "Pulls", (r) => r.pulls),
        new CountColumn<ReportStatsDeathRow>("firstDeaths", "First deaths", (r) => r.firstDeaths),
        new DeathPlayersColumn(),
      ] as IColumnTemplate<ReportStatsUseRow | ReportStatsDeathRow>[];
    }
    return [
      new StatsJobColumn(),
      new StatsAbilityColumn(),
      new PlanTimeColumn(),
      new CountColumn<ReportStatsUseRow>("reached", "Pulls", (r) => r.reached),
      new CountColumn<ReportStatsUseRow>("onTime", "On time", (r) => r.onTime, "pull-ok"),
      new CountColumn<ReportStatsUseRow>("late", "Late", (r) => r.late, "pull-off"),
      new CountColumn<ReportStatsUseRow>("early", "Early", (r) => r.early, "pull-off"),
      new CountColumn<ReportStatsUseRow>("missed", "Missed", (r) => r.missed, "pull-missed"),
      new AvgOffsetColumn(),
    ] as IColumnTemplate<ReportStatsUseRow | ReportStatsDeathRow>[];
  }

  buildTable(context: ExportTemplateContext): IExportResultSet {
    const holders = context.holders;
    const columns = this.getColumns(context);
    const stats = context.reportStats;
    const rows: (ReportStatsUseRow | ReportStatsDeathRow)[] = !stats
      ? []
      : this.show(context) === "deaths"
        ? deathRows(reportStats(holders, stats.pulls, stats.onTimeMs, stats.align).deaths)
        : useRows(holders, reportStats(holders, stats.pulls, stats.onTimeMs, stats.align).uses, !!context.options?.[ReportStatsOptions.HideOnTime]);
    const headers = columns.map((c) => ({ ...c.buildHeader(holders), rowSpan: 1, colSpan: 1 }));
    return {
      headers: [headers],
      columns: headers,
      rows: rows.map((row) => ({
        cells: columns.map((c) => c.buildCell(holders, row)),
        filterData: row,
      })),
      title: this.name,
      filterByFirstEntry: false,
    };
  }
}

/**
 * The rows of the uses: those not on time most often first, then by time. A use no pull reached
 * comes last; with `hideOnTime`, the uses on time in every pull that reached them are left out.
 */
export function useRows(holders: Holders, uses: readonly UseStats[], hideOnTime: boolean): ReportStatsUseRow[] {
  return uses
    .map((s) => ({ ...s, id: s.usageId, job: holders.jobs.get(s.jobId), ability: holders.abilities.get(s.abilityId) }))
    .filter((r) => r.job && r.ability)
    .filter((r) => !hideOnTime || r.reached === 0 || notOnTimeShare(r) > 0)
    .sort(
      (a, b) =>
        Number(b.reached > 0) - Number(a.reached > 0) ||
        notOnTimeShare(b) - notOnTimeShare(a) ||
        a.planned - b.planned ||
        a.job.job.role - b.job.job.role
    );
}

/** The rows of the deaths, as the groups come: most deaths first, then by time. */
export function deathRows(groups: readonly DeathGroup[]): ReportStatsDeathRow[] {
  return groups.map((g, i) => ({ ...g, id: "death" + i }));
}

/** A column of the table: none under it. */
abstract class StatsColumn extends BaseColumnTemplate {
  override getColumns(): [] {
    return [];
  }
}

/** The job, as a tag with its icon: a click opens it. */
class StatsJobColumn extends StatsColumn implements IColumnTemplate<ReportStatsUseRow> {
  buildHeader(): IExportColumn {
    return { text: "Job", name: "job", width: "140px", sticky: true };
  }

  buildCell(_: Holders, row: ReportStatsUseRow): IExportCell {
    return this.items(
      [{ type: "common", text: row.job.actorName || row.job.translated, icon: row.job.job.icon, refId: row.job.id, ignoreShowText: true }],
      { disableUnique: true, cellClass: roleClass(row.job.job.role) }
    );
  }
}

/** The ability, as a tag with its icon: a click opens the planned use. */
class StatsAbilityColumn extends StatsColumn implements IColumnTemplate<ReportStatsUseRow> {
  buildHeader(): IExportColumn {
    return { text: "Ability", name: "ability", width: "200px" };
  }

  buildCell(_: Holders, row: ReportStatsUseRow): IExportCell {
    return this.items(
      [
        {
          type: "common",
          text: row.ability.translated || row.ability.ability.name,
          icon: row.ability.ability.icon,
          refId: row.id,
          ignoreShowText: true,
        },
      ],
      { disableUnique: true }
    );
  }
}

/** When the use is planned. */
class PlanTimeColumn extends StatsColumn implements IColumnTemplate<ReportStatsUseRow> {
  buildHeader(): IExportColumn {
    return { text: "Plan", name: "planned", width: "80px", align: "right" };
  }

  buildCell(_: Holders, row: ReportStatsUseRow): IExportCell {
    return this.items([{ type: "common", text: planClock(row.job.presenter).at(row.planned), refId: row.id, ignoreShowText: true }], {
      noTag: true,
      disableUnique: true,
      align: "right",
    });
  }
}

/** A number of the row; in the tone of its marks when it is not 0. */
class CountColumn<Row extends { id: string }> extends StatsColumn implements IColumnTemplate<Row> {
  constructor(
    private name: string,
    private header: string,
    private value: (row: Row) => number,
    private tone?: string
  ) {
    super();
  }

  buildHeader(): IExportColumn {
    return { text: this.header, name: this.name, width: "80px", align: "right" };
  }

  buildCell(_: Holders, row: Row): IExportCell {
    const n = this.value(row);
    return this.items(
      [{ type: "common", text: String(n), refId: row.id, ignoreShowText: true, tone: n && this.tone ? this.tone : n ? undefined : "muted" }],
      { noTag: true, disableUnique: true, align: "right" }
    );
  }
}

/** The average of the late and the early uses, signed: "+4 s"; empty when all were on time or missed. */
class AvgOffsetColumn extends StatsColumn implements IColumnTemplate<ReportStatsUseRow> {
  buildHeader(): IExportColumn {
    return { text: "Avg offset", name: "avgOffset", width: "100px", align: "right" };
  }

  buildCell(_: Holders, row: ReportStatsUseRow): IExportCell {
    return this.items(
      row.avgOffsetMs === undefined
        ? []
        : [{ type: "common", text: `${signedSeconds(row.avgOffsetMs)} s`, refId: row.id, ignoreShowText: true }],
      { noTag: true, disableUnique: true, align: "right" }
    );
  }
}

/** When the group's deaths happened: the earliest, to the latest when they are apart. */
class DeathTimeColumn extends StatsColumn implements IColumnTemplate<ReportStatsDeathRow> {
  constructor(private clock: PlanClock = runningClock) {
    super();
  }

  buildHeader(): IExportColumn {
    return { text: "Time", name: "time", width: "110px", align: "right" };
  }

  buildCell(_: Holders, row: ReportStatsDeathRow): IExportCell {
    const from = this.clock.at(row.at);
    const text = row.spreadMs >= 1000 ? `${from}–${this.clock.at(row.at + row.spreadMs)}` : from;
    return this.items([{ type: "common", text, refId: row.id, ignoreShowText: true }], {
      noTag: true,
      disableUnique: true,
      align: "right",
    });
  }
}

/** The attack that killed, as FFLogs names it. */
class DeathAttackColumn extends StatsColumn implements IColumnTemplate<ReportStatsDeathRow> {
  constructor(private t: Translate = noTranslation) {
    super();
  }

  buildHeader(): IExportColumn {
    return { text: "Attack", name: "attack", width: "220px" };
  }

  buildCell(_: Holders, row: ReportStatsDeathRow): IExportCell {
    return this.items(
      [{ type: "common", text: deathAttackName(row, this.t), refId: row.id, ignoreShowText: true, tone: row.ability ? "dmg-dead" : "muted" }],
      { noTag: true, disableUnique: true }
    );
  }
}

/** Who died: "Name (WHM) ×2", most often first. */
class DeathPlayersColumn extends StatsColumn implements IColumnTemplate<ReportStatsDeathRow> {
  buildHeader(): IExportColumn {
    return { text: "Players", name: "players", width: "320px" };
  }

  buildCell(_: Holders, row: ReportStatsDeathRow): IExportCell {
    const text = row.players.map((p) => `${p.name} (${p.job})` + (p.count > 1 ? ` \u00d7${p.count}` : "")).join(", ");
    return this.items([{ type: "common", text, refId: row.id, ignoreShowText: true }], { noTag: true, disableUnique: true });
  }
}
