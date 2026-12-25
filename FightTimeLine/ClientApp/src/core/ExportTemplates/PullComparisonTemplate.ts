import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { ExportTemplateContext, TableViewTemplate } from "../BaseExportTemplate";
import {
  BooleanOptionsSetting,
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
import { comparePull, isToldShift, shiftText, statusText, UseStatus } from "../PullComparison";
import { planClock, runningClock } from "../Checkpoints";
import { BaseColumnTemplate, IColumnTemplate } from "../TableModels";
import { pickedPhase } from "../TablePhase";
import { roleClass } from "./Columns/CheckBoxColumn";

export const PullComparisonOptions = {
  /** leave out the uses made on time, to see what went wrong */
  HideOnTime: "hideOnTime",
} as const;

/** A row of the table: a planned use and how it went, or a use of the pull not in the plan. */
export type PullComparisonRow = {
  /** The planned use (a click selects it); the ability for a use not in the plan. */
  id: string;
  job: JobMap;
  ability: AbilityMap;
  planned?: number;
  /** The log's time. */
  pullAt?: number;
  /** The time on the plan's timeline, and the shift it was moved by, in an aligned pull. */
  alignedAt?: number;
  shift?: number;
  status: UseStatus | "extra";
  delta: number;
};

/** The tone of a result in a cell (cell.component.css). */
const TONES: Record<UseStatus | "extra", string> = {
  onTime: "pull-ok",
  late: "pull-off",
  early: "pull-off",
  missed: "pull-missed",
  notReached: "muted",
  extra: "muted",
};

/**
 * The plan against a pull of its fight, from the table's link: one row per planned use, with
 * when the pull used it and whether that was on time, and one per use of the pull the plan
 * does not have. In an aligned pull with a shift to tell, a column says how far the pull was
 * ahead or behind. Read only; the pull is not part of the plan.
 */
export class PullComparisonTemplate extends TableViewTemplate<PullComparisonRow> {
  get name(): string {
    return "Pull comparison";
  }

  public override get byPhase(): boolean {
    return true;
  }

  public loadOptions(): ITableOptionSettings {
    const hideOnTime: BooleanOptionsSetting = {
      name: PullComparisonOptions.HideOnTime,
      defaultValue: false,
      displayName: marker("tableview.pullComparison.hideOnTime"),
      visible: true,
      kind: TableOptionSettingType.Boolean,
    };
    return [hideOnTime];
  }

  public override getLegendHint(): string {
    return marker("tableview.pullComparison.hint");
  }

  getColumns(context: ExportTemplateContext, withShift = false): IColumnTemplate<PullComparisonRow>[] {
    const t = context.translate || noTranslation;
    return [
      new PullJobColumn(),
      new PullAbilityColumn(),
      new PullTimeColumn("planned", "Plan"),
      new PullTimeColumn("pullAt", "Pull"),
      ...(withShift ? [new PullShiftColumn(t)] : []),
      new PullResultColumn(t),
    ];
  }

  buildTable(context: ExportTemplateContext): IExportResultSet {
    const holders = context.holders;
    const hideOnTime = !!context.options?.[PullComparisonOptions.HideOnTime];
    const all = context.pull ? pullRows(holders, context.pull.data, context.pull.onTimeMs, context.pull.align) : [];
    const columns = this.getColumns(context, all.some((row) => isToldShift(row.shift)));
    const phase = pickedPhase(holders, context.options, context.presenter);
    const rows = all
      .filter((row) => (!hideOnTime || row.status !== "onTime") && (!phase || phase.contains(rowTime(row))))
      .map((row) => ({
        cells: columns.map((c) => c.buildCell(holders, row)),
        filterData: row,
      }));
    const headers = columns.map((c) => ({ ...c.buildHeader(holders), rowSpan: 1, colSpan: 1 }));
    return {
      headers: [headers],
      columns: headers,
      rows: this.withCheckpointRows(rows, context, (row) => rowTime(row.filterData as PullComparisonRow)),
      title: this.name,
      filterByFirstEntry: false,
    };
  }
}

/** The rows of the comparison, by time: the planned uses and the uses not in the plan. */
export function pullRows(
  holders: Holders,
  pull: NonNullable<ExportTemplateContext["pull"]>["data"],
  onTimeMs: number,
  align = true
): PullComparisonRow[] {
  const result = comparePull(holders, pull, onTimeMs, align);
  const planned: PullComparisonRow[] = result.planned.map((p) => ({
    id: p.usageId,
    job: holders.jobs.get(p.jobId),
    ability: holders.abilities.get(p.abilityId),
    planned: p.planned,
    pullAt: p.pullAt,
    alignedAt: p.alignedAt,
    shift: p.shift,
    status: p.status,
    delta: p.delta,
  }));
  const extra: PullComparisonRow[] = result.extra.map((e) => ({
    id: e.abilityId,
    job: holders.jobs.get(e.jobId),
    ability: holders.abilities.get(e.abilityId),
    pullAt: e.at,
    alignedAt: e.alignedAt,
    shift: e.shift,
    status: "extra",
    delta: 0,
  }));
  return [...planned, ...extra]
    .filter((r) => r.job && r.ability)
    .sort((a, b) => rowTime(a) - rowTime(b) || a.job.job.role - b.job.job.role);
}

/** The time a row is listed at, on the plan's timeline. */
function rowTime(row: PullComparisonRow): number {
  return row.planned ?? row.alignedAt ?? row.pullAt;
}

/** A column of the table: none under it. */
abstract class PullColumn extends BaseColumnTemplate {
  override getColumns(): [] {
    return [];
  }
}

/** The job, as a tag with its icon: a click opens it. */
export class PullJobColumn extends PullColumn implements IColumnTemplate<PullComparisonRow> {
  buildHeader(): IExportColumn {
    return { text: "Job", name: "job", width: "140px", sticky: true };
  }

  buildCell(_: Holders, row: PullComparisonRow): IExportCell {
    return this.items(
      [{ type: "common", text: row.job.actorName || row.job.translated, icon: row.job.job.icon, refId: row.job.id, ignoreShowText: true }],
      { disableUnique: true, cellClass: roleClass(row.job.job.role) }
    );
  }
}

/** The ability, as a tag with its icon: a click opens the planned use, or the ability. */
export class PullAbilityColumn extends PullColumn implements IColumnTemplate<PullComparisonRow> {
  buildHeader(): IExportColumn {
    return { text: "Ability", name: "ability", width: "200px" };
  }

  buildCell(_: Holders, row: PullComparisonRow): IExportCell {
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

/** A time of the row: the plan's, by the clock of the plan, or the pull's, as the log has it; empty when there is none. */
export class PullTimeColumn extends PullColumn implements IColumnTemplate<PullComparisonRow> {
  constructor(private field: "planned" | "pullAt", private header: string) {
    super();
  }

  buildHeader(): IExportColumn {
    return { text: this.header, name: this.field, width: "80px", align: "right" };
  }

  buildCell(_: Holders, row: PullComparisonRow): IExportCell {
    const at = row[this.field];
    const clock = this.field === "planned" ? planClock(row.job.presenter) : runningClock;
    return this.items(
      at === undefined
        ? []
        : [{ type: "common", text: clock.at(at), refId: row.id, ignoreShowText: true }],
      { noTag: true, disableUnique: true, align: "right" }
    );
  }
}

/** How far the pull was ahead of the plan or behind it there; empty without a shift to tell. */
export class PullShiftColumn extends PullColumn implements IColumnTemplate<PullComparisonRow> {
  constructor(private t: Translate = noTranslation) {
    super();
  }

  buildHeader(): IExportColumn {
    return { text: "Shift", name: "shift", width: "110px", align: "right" };
  }

  buildCell(_: Holders, row: PullComparisonRow): IExportCell {
    return this.items(
      isToldShift(row.shift)
        ? [{ type: "common", text: shiftText(row.shift, this.t), refId: row.id, ignoreShowText: true }]
        : [],
      { noTag: true, disableUnique: true, align: "right" }
    );
  }
}

/** On time, late or early by how much, missed, not reached, or not in the plan. */
export class PullResultColumn extends PullColumn implements IColumnTemplate<PullComparisonRow> {
  constructor(private t: Translate = noTranslation) {
    super();
  }

  buildHeader(): IExportColumn {
    return { text: "Result", name: "result", width: "160px" };
  }

  buildCell(_: Holders, row: PullComparisonRow): IExportCell {
    return this.items(
      [
        {
          type: "common",
          text: statusText(row.status, row.delta, this.t),
          tone: TONES[row.status],
          refId: row.id,
          ignoreShowText: true,
        },
      ],
      { noTag: true, disableUnique: true }
    );
  }
}
