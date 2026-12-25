import type { PullData } from "./PullComparison";
import type { PullSummary } from "./ReportStats";
import type { VersionDiffInput } from "./PlanVersionDiff";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { Utils } from "./Utils";
import { checkpointsOf } from "./Checkpoints";
import {
  IExportCell,
  IExportColumn,
  IExportResultSet,
  IExportRow,
  noTranslation,
  ITableLegendEntry,
  ITableOptions,
  Translate,
  ITableOptionSettings,
  TableOptionSettingType,
  BooleanOptionsSetting,
} from "./ExportModels";
import { PresenterManager } from "./PresentationManager";
import { Holders } from "./Holders";
import { IJobRegistryService } from "../services/jobregistry.service-interface";
import { IColumnTemplate, wholeSecond } from "./TableModels";
import { pickedPhase } from "./TablePhase";
import { BossAttackMap } from "./Maps";
import { Subject } from "rxjs";
import { Command } from "./UndoRedo";
import {
  attackActions,
  attackEditors,
  TableAction,
  TableCellEditor,
} from "./TableActions";

export type ExportTemplateContext = {
  presenter: PresenterManager;
  jobRegistry: IJobRegistryService;
  options?: ITableOptions;
  holders?: Holders;
  /** the texts the table writes itself, as tooltips, in the language of the page */
  translate?: Translate;
  /** The pull of the table's link, for the Pull comparison table; not part of the plan. */
  pull?: { data: PullData; onTimeMs: number; align?: boolean };
  /** The pulls of the table's link, for the Report statistics table; not part of the plan. */
  reportStats?: { code: string; pulls: PullSummary[]; onTimeMs: number; align?: boolean };
  /** The two sides of the table's link, for the Version differences table; not part of the plan. */
  versionDiff?: VersionDiffInput;
  /** The name of the plan, for the title of a picture of the table. */
  fightName?: string;
};

export abstract class TableViewTemplate<RowType = any> {
  public abstract get name(): string;

  public onExecuted = new Subject<Command>;

  abstract getColumns(
    context: ExportTemplateContext
  ): IColumnTemplate<RowType>[];

  abstract buildTable(context: ExportTemplateContext): IExportResultSet;

  public abstract loadOptions(holders?: Holders): ITableOptionSettings | null;

  /** The table is in time order and can show one phase only: it has the Phase option (see TablePhase). */
  public get byPhase(): boolean {
    return false;
  }

  /**
   * What can be done to the plan from this table (see TableActions). A table offers
   * nothing by default: it is read only.
   */
  public getActions(): TableAction[] {
    return [];
  }

  /** The columns whose cells are edited in place, by a double click. */
  public getEditors(): TableCellEditor[] {
    return [];
  }

  /** What the states of its cells mean, shown above the table. None by default. */
  public getLegend(): ITableLegendEntry[] {
    return [];
  }

  /** The translation key of how to use its cells, shown after the legend where the table is edited. */
  public getLegendHint(): string | undefined {
    return marker("tableview.legend.hint");
  }

  /**
   * The translation key of what the table says while it has no rows; none: what every table says.
   * A table read from its link says why it is empty: a link that is broken is not "nothing here".
   */
  public getEmptyText(context: ExportTemplateContext): string | undefined {
    return undefined;
  }

  /** The title a picture of the table starts with; none: the name of the plan. */
  public imageTitle(context: ExportTemplateContext): string | undefined {
    return undefined;
  }

  /**
   * The rows of a table in time order with a row "Checkpoint" before the first one at or after
   * each checkpoint of the plan. A table of one phase has none before its first row: where the
   * fight restarted before the phase is not told there.
   * @param timeOf the time of a row; undefined for one without a time, which comes before all others
   * @param checkpoints other checkpoints than the plan's, for a table of another plan
   */
  protected withCheckpointRows(
    rows: IExportRow[],
    context: ExportTemplateContext,
    timeOf: (row: IExportRow) => number | undefined,
    checkpoints: readonly number[] = checkpointsOf(context.holders)
  ): IExportRow[] {
    if (!checkpoints.length) {
      return rows;
    }
    const text = (context.translate || noTranslation)(marker("checkpoint.label"));
    const result: IExportRow[] = [];
    const first = pickedPhase(context.holders, context.options)
      ? rows.map(timeOf).find((at) => at !== undefined)
      : undefined;
    let next = first === undefined ? 0 : checkpoints.filter((c) => c <= first).length;
    for (const row of rows) {
      const at = timeOf(row);
      while (at !== undefined && next < checkpoints.length && checkpoints[next] <= at) {
        result.push({ cells: [], checkpoint: text, filterData: { id: "checkpoint_" + checkpoints[next] } });
        next++;
      }
      result.push(row);
    }
    return result;
  }

  offsetCompareFn(a: string, b: string): number {
    const d = new Date();
    return (
      Utils.getDateFromOffset(a).valueOf() -
      Utils.getDateFromOffset(b).valueOf()
    );
  }
}

export abstract class AttackRowExportTemplate extends TableViewTemplate<BossAttackMap> {
  public override get byPhase(): boolean {
    return true;
  }

  /** A row is an attack: attacks are added, edited, copied and removed, and so are cooldowns shown. */
  public override getActions(): TableAction[] {
    return attackActions;
  }

  /** The time and the name of an attack are edited in their cells. */
  public override getEditors(): TableCellEditor[] {
    return attackEditors;
  }

  public loadOptions(holders?: Holders): ITableOptionSettings | null {
    return [ffLogsSourceOption(holders)];
  }

  /** Whether the table has a row for the attack, which its options can leave out; every attack by default. */
  protected hasRow(attack: BossAttackMap, context: ExportTemplateContext): boolean {
    return true;
  }

  buildTable(context: ExportTemplateContext): IExportResultSet {
    const phase = pickedPhase(context.holders, context.options, context.presenter);
    const ffSource = ffLogsSourceOf(context.options);

    // the columns under each column are asked for once: for some columns it takes
    // working out when every ability of a job can be used
    const tree = resolveColumns(
      this.getColumns(context),
      context.holders,
      context.options
    );
    const leaves = leavesOf(tree);

    const rows = context.holders.bossAttacks
      .getAll()
      .filter((a) => a.isForFfLogs(ffSource) && (!phase || phase.contains(a.startAsNumber)) && this.hasRow(a, context))
      .map((attack) => ({ attack, at: wholeSecond(attack.startAsNumber) }))
      .sort((a, b) => a.at - b.at)
      .map(({ attack }) => ({
        cells: leaves.map(
          (node) =>
            node.column.buildCell(context.holders, attack) || emptyCell()
        ),
        filterData: attack,
      }));

    return {
      headers: headerRows(tree),
      columns: leaves.map((node) => ({ ...node.header })),
      rows: this.withCheckpointRows(rows, context, (row) => (row.filterData as BossAttackMap).startAsNumber),
      title: this.name,
      filterByFirstEntry: true,
    } as IExportResultSet;
  }
}

/** The option of which attacks imported from FFLogs a table lists: their casts or their damage. */
export function ffLogsSourceOption(holders?: Holders): BooleanOptionsSetting {
  return {
    name: "fflogs",
    defaultValue: false,
    displayName: "FFLogs attack source",
    kind: TableOptionSettingType.Boolean,
    // it picks attacks imported from FFLogs: a plan without any has nothing to pick
    visible: !holders || holders.bossAttacks.getAll().some((a) => a.fromFFLogs),
    options: {
      true: "Cast",
      false: "Damage",
    },
  };
}

/** The attacks imported from FFLogs the options pick, as BossAttackMap.isForFfLogs takes it. */
export function ffLogsSourceOf(options: ITableOptions | undefined): "cast" | "damage" {
  return options?.["fflogs"] ? "cast" : "damage";
}

/** A column with what is under it, resolved once for a build. */
type ColumnNode = {
  column: IColumnTemplate<BossAttackMap>;
  header: IExportColumn;
  children: ColumnNode[];
  /** rows of headers it takes, itself included */
  depth: number;
  /** columns of cells under it */
  width: number;
};

function resolveColumns(
  columns: IColumnTemplate<BossAttackMap>[],
  holders: Holders,
  options?: ITableOptions
): ColumnNode[] {
  return columns.map((column) => {
    const children = resolveColumns(
      column.getColumns(holders, options) || [],
      holders,
      options
    );
    return {
      column,
      header: column.buildHeader(holders),
      children,
      depth: 1 + Math.max(0, ...children.map((c) => c.depth)),
      width: children.length
        ? children.reduce((sum, c) => sum + c.width, 0)
        : 1,
    };
  });
}

// the columns that hold cells (no columns under them), in the order they are declared
function leavesOf(nodes: ColumnNode[]): ColumnNode[] {
  return nodes.flatMap((n) => (n.children.length ? leavesOf(n.children) : [n]));
}

/** The rows of headers: a column spans the columns under it, one with none spans the rows below. */
function headerRows(nodes: ColumnNode[]): IExportColumn[][] {
  const maxDepth = Math.max(0, ...nodes.map((n) => n.depth));
  const rows = Array.from({ length: maxDepth }, () => [] as IExportColumn[]);

  const fill = (node: ColumnNode, level: number) => {
    const leaf = !node.children.length;
    rows[level].push({
      ...node.header,
      rowSpan: leaf ? maxDepth - level : 1,
      colSpan: leaf ? 1 : node.width,
    });
    node.children.forEach((child) => fill(child, level + 1));
  };

  nodes.forEach((node) => fill(node, 0));
  return rows;
}

// a column that gives no cell (a group left without columns) shows an empty one
function emptyCell(): IExportCell {
  return { items: [] };
}
