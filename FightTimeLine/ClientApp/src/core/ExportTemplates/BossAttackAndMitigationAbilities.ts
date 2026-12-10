import {
  AttackRowExportTemplate,
  ExportTemplateContext,
} from "../BaseExportTemplate";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import {
  BooleanOptionsSetting,
  ITableLegendEntry,
  ITableOptions,
  ITableOptionSettings,
  TableOptionSettingType,
  TagsOptionsSetting,
} from "../ExportModels";
import { Holders } from "../Holders";
import { BossAttackMap } from "../Maps";
import { AbilityType } from "../Models";
import { IColumnTemplate } from "../TableModels";
import {
  AttackDamageColumn,
  AttackNameColumn,
  AttackTagsColumn,
} from "./Columns/AttackNameColumn";
import { BossTargetColumn } from "./Columns/BossTargetColumn";
import { JobWithActionsColumn } from "./Columns/JobWithActionsColumn";
import { MitigationCache } from "./Columns/MitigationsCombinedColumn";
import { MitigationSummaryColumn } from "./Columns/MitigationSummaryColumn";
import { TimeColumn } from "./Columns/TimeColumn";

type OptionsType = [string[], string[], boolean, boolean, number | undefined];

const OptionNames = {
  ColumnsFilter: "cf",
  JobsFilter: "jf",
  AttackColor: "atc",
  SoloMitigations: "asm",
  Level: "l",
};


export class BossAttackAndMitigationAbilities extends AttackRowExportTemplate {
  public override loadOptions(data: Holders): ITableOptionSettings {
    const addSoloMitigations: BooleanOptionsSetting = {
      name: OptionNames.SoloMitigations,
      defaultValue: false,
      displayName: "Add Solo Mitigations",
      visible: true,
      kind: TableOptionSettingType.Boolean,
    };

    const attackColor: BooleanOptionsSetting = {
      name: OptionNames.AttackColor,
      defaultValue: true,
      displayName: "Use Attack Color",
      visible: true,
      kind: TableOptionSettingType.Boolean,
    };

    const columnsFilter: TagsOptionsSetting = {
      name: OptionNames.ColumnsFilter,
      defaultValue: ["time", "attack", "damage", "mitigations"],
      displayName: "Columns Filter",
      visible: true,
      kind: TableOptionSettingType.Tags,
      options: {
        items: [
          { id: "time", checked: true, text: "Time" },
          { id: "attack", checked: true, text: "Attack" },
          { id: "damage", checked: true, text: "Damage" },
          { id: "target", checked: false, text: "Target" },
          { id: "mitigations", checked: true, text: "Mitigations" },
          { id: "tags", checked: false, text: "Tags" },
        ],
      },
    };

    const jobsFilter: TagsOptionsSetting = {
      name: OptionNames.JobsFilter,
      defaultValue: data.jobs.getAll().map((j) => j.order.toString()),
      displayName: "Jobs Filter",
      kind: TableOptionSettingType.Tags,
      visible: true,
      options: {
        items: data.jobs.getAll().map((j) => ({
          checked: true,
          icon: j.job.icon,
          id: j.order.toString(),
        })),
      },
    };

    return [
      ...super.loadOptions(data),
      columnsFilter,
      jobsFilter,
      attackColor,
      addSoloMitigations,
    ];
  }

  get name(): string {
    return "Defensive abilities";
  }

  /** What the cells of the abilities mean. */
  public override getLegend(): ITableLegendEntry[] {
    return [
      { state: "covered", labelKey: marker("tableview.legend.covered") },
      { state: "continued", labelKey: marker("tableview.legend.continued") },
      { state: "available", labelKey: marker("tableview.legend.available") },
      { state: "cooldown", labelKey: marker("tableview.legend.cooldown") },
      { state: "death", labelKey: marker("tableview.legend.death") },
    ];
  }

  getOptions(options: ITableOptions, names: string[]): OptionsType {
    const result = options && names.map((s) => options[s]);
    return result as OptionsType;
  }

  public override getColumns(
    context: ExportTemplateContext
  ): IColumnTemplate<BossAttackMap>[] {
    const options = this.getOptions(context.options, [
      OptionNames.ColumnsFilter,
      OptionNames.JobsFilter,
      OptionNames.AttackColor,
      OptionNames.SoloMitigations,
      OptionNames.Level,
    ]);
    const [columnsFilter, jobsFilter, attackColor, addSoloMitigations, level] =
      options ||
      (this.loadOptions(context.holders).map(
        (o) => o.defaultValue
      ) as OptionsType);

    const jobs = context.holders.jobs
      .getAll()
      .sort((a, b) => a.job.role - b.job.role);

    const soloMitigationsFilter = addSoloMitigations
      ? (ab: { abilityType: AbilityType }) =>
          (ab.abilityType & AbilityType.SelfDefense) === AbilityType.SelfDefense
      : () => false;

    const columnPresent = createColumnPresentFunction(columnsFilter);
    const t = context.translate;
    // the attacks the table has rows for, as buildTable picks them
    const ffSource = context.options?.["fflogs"] ? "cast" : "damage";
    const isRow = (attack: BossAttackMap) => attack.isForFfLogs(ffSource);

    // the results of the plan, worked out once for the columns that show them
    const cache = new MitigationCache();
    const colTemplates: IColumnTemplate<BossAttackMap>[] = [
      columnPresent("time", () => new TimeColumn(true)),
      columnPresent(
        "attack",
        () => new AttackNameColumn(context.presenter, attackColor, true, cache)
      ),
      columnPresent("damage", () => new AttackDamageColumn(true)),
      columnPresent(
        "mitigations",
        () => new MitigationSummaryColumn(cache, t)
      ),
      columnPresent("target", () => new BossTargetColumn()),
      columnPresent("tags", () => new AttackTagsColumn()),
      ...jobs
        .filter(
          (j) => !jobsFilter || jobsFilter.indexOf(j.order.toString()) >= 0
        )
        .map(
          (j) =>
            new JobWithActionsColumn(
              this.onExecuted,
              context.presenter,
              j.id,
              level,
              (ab) =>
                (ab.abilityType & AbilityType.PartyDefense) ===
                  AbilityType.PartyDefense ||
                (ab.abilityType & AbilityType.PartyShield) ===
                  AbilityType.PartyShield ||
                soloMitigationsFilter(ab),
              isRow,
              t
            )
        ),
    ].filter(Boolean);

    return colTemplates;
  }
}

function createColumnPresentFunction(columnsFilter: string[]) {
  return (
    columName: string,
    columnFunc: () => IColumnTemplate<BossAttackMap>
  ) =>
    !columnsFilter || columnsFilter.indexOf(columName) >= 0
      ? columnFunc()
      : null;
}
