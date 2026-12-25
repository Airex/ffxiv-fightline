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
import { planClock } from "../Checkpoints";
import { Holders } from "../Holders";
import { AbilityMap, JobMap } from "../Maps";
import { CooldownUse, cooldownUsesOfJob } from "../Survival/CooldownUse";
import { BaseColumnTemplate, IColumnTemplate } from "../TableModels";
import { roleClass } from "./Columns/CheckBoxColumn";

export const CooldownUseOptions = {
  /** leave out the abilities the plan does not use */
  HideUnused: "hideUnused",
} as const;

/** A row of the table: an ability of a job, with how much of its cooldown the plan uses. */
export type CooldownUseRow = {
  /** The ability's id: a click on the row opens it. */
  id: string;
  job: JobMap;
  ability: AbilityMap;
  use: CooldownUse;
};

/**
 * One row per ability of each job with a cooldown: its uses in the plan against the uses
 * that fit in the fight, and the uses placed so late that a later one no longer fits.
 * Read only.
 */
export class CooldownUseTemplate extends TableViewTemplate<CooldownUseRow> {
  get name(): string {
    return "Cooldown use";
  }

  public loadOptions(): ITableOptionSettings {
    const hideUnused: BooleanOptionsSetting = {
      name: CooldownUseOptions.HideUnused,
      defaultValue: false,
      displayName: marker("tableview.cooldown.hideUnused"),
      visible: true,
      kind: TableOptionSettingType.Boolean,
    };
    return [hideUnused];
  }

  public override getLegendHint(): string {
    return marker("tableview.cooldown.hint");
  }

  getColumns(context: ExportTemplateContext): IColumnTemplate<CooldownUseRow>[] {
    const t = context.translate || noTranslation;
    return [new CooldownJobColumn(), new CooldownAbilityColumn(), new CooldownUsesColumn(t), new CooldownDriftColumn(t)];
  }

  buildTable(context: ExportTemplateContext): IExportResultSet {
    const holders = context.holders;
    const columns = this.getColumns(context);
    const hideUnused = !!context.options?.[CooldownUseOptions.HideUnused];
    const rows = holders.jobs
      .getAll()
      .sort((a, b) => a.job.role - b.job.role)
      .flatMap((job) =>
        cooldownUsesOfJob(holders, job.id).map(
          (use) => ({ id: use.abilityId, job, ability: holders.abilities.get(use.abilityId), use }) as CooldownUseRow
        )
      )
      .filter((row) => !hideUnused || row.use.used > 0)
      .map((row) => ({
        cells: columns.map((c) => c.buildCell(holders, row)),
        filterData: row,
      }));
    const headers = columns.map((c) => ({ ...c.buildHeader(holders), rowSpan: 1, colSpan: 1 }));
    return {
      headers: [headers],
      columns: headers,
      rows,
      title: this.name,
      filterByFirstEntry: false,
    };
  }
}

/** A column of the table: none under it. */
abstract class CooldownColumn extends BaseColumnTemplate {
  override getColumns(): [] {
    return [];
  }
}

/** The job, as a tag with its icon: a click opens it. */
export class CooldownJobColumn extends CooldownColumn implements IColumnTemplate<CooldownUseRow> {
  buildHeader(): IExportColumn {
    return { text: "Job", name: "job", width: "140px", sticky: true };
  }

  buildCell(_: Holders, row: CooldownUseRow): IExportCell {
    return this.items(
      [{ type: "common", text: row.job.translated || row.job.job.name, icon: row.job.job.icon, refId: row.job.id, ignoreShowText: true }],
      { disableUnique: true, cellClass: roleClass(row.job.job.role) }
    );
  }
}

/** The ability, as a tag with its icon: a click opens it. */
export class CooldownAbilityColumn extends CooldownColumn implements IColumnTemplate<CooldownUseRow> {
  buildHeader(): IExportColumn {
    return { text: "Ability", name: "ability", width: "200px" };
  }

  buildCell(_: Holders, row: CooldownUseRow): IExportCell {
    return this.items(
      [
        {
          type: "common",
          text: row.ability.translated || row.ability.ability.name,
          icon: row.ability.ability.icon,
          refId: row.ability.id,
          ignoreShowText: true,
        },
      ],
      { disableUnique: true }
    );
  }
}

/** "4 of 6": its uses in the plan, against the uses that fit in the fight. */
export class CooldownUsesColumn extends CooldownColumn implements IColumnTemplate<CooldownUseRow> {
  constructor(private t: Translate = noTranslation) {
    super();
  }

  buildHeader(): IExportColumn {
    return { text: "Uses", name: "uses", width: "90px", align: "right" };
  }

  buildCell(_: Holders, row: CooldownUseRow): IExportCell {
    const { used, possible } = row.use;
    return this.items(
      [
        {
          type: "common",
          text: this.t(marker("tableview.cooldown.uses"), { used, possible }),
          tone: used === 0 ? "muted" : undefined,
          tooltip: this.t(marker("tableview.cooldown.usesTip"), { used, possible }),
          refId: row.ability.id,
          ignoreShowText: true,
        },
      ],
      { noTag: true, disableUnique: true, align: "right" }
    );
  }
}

/** Each use placed so late that a later one no longer fits: a click selects the use. */
export class CooldownDriftColumn extends CooldownColumn implements IColumnTemplate<CooldownUseRow> {
  constructor(private t: Translate = noTranslation) {
    super();
  }

  buildHeader(): IExportColumn {
    return { text: "Drift", name: "drift", width: "220px" };
  }

  buildCell(data: Holders, row: CooldownUseRow): IExportCell {
    return this.items(
      row.use.drifted.map((d) => {
        const use = data.itemUsages.get(d.usageId);
        return {
          type: "common",
          text: this.t(marker("tableview.cooldown.drift"), { time: use ? planClock(use.presenter).offset(use.offset) : "", count: d.lost }),
          tone: "drift",
          refId: d.usageId,
          ignoreShowText: true,
        };
      }),
      { noTag: true, disableUnique: true, lines: true }
    );
  }
}
