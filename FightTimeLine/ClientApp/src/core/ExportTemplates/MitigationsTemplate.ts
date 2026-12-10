import {
  AttackRowExportTemplate,
  ExportTemplateContext,
} from "../BaseExportTemplate";
import {
  IExportCell,
  IExportColumn,
  ITableOptionSettings,
} from "../ExportModels";
import { Holders } from "../Holders";
import { BossAttackMap } from "../Maps";
import { BaseColumnTemplate, IColumnTemplate } from "../TableModels";
import { AttackNameColumn } from "./Columns/AttackNameColumn";
import { BossTargetColumn } from "./Columns/BossTargetColumn";
import { TimeColumn } from "./Columns/TimeColumn";
import { MitigationCache } from "./Columns/MitigationsCombinedColumn";

export class MitigationsTemplate extends AttackRowExportTemplate {
  public loadOptions(): ITableOptionSettings {
    return [...super.loadOptions()];
  }
  public get name(): string {
    return "Mitigations";
  }

  constructor() {
    super();
  }

  getColumns(context: ExportTemplateContext): IColumnTemplate<BossAttackMap>[] {
    const jobs = context.holders.jobs
      .getAll()
      .sort((a, b) => a.job.role - b.job.role);

    const partyJob = {
      translated: "Party",
      id: "party",
      order: -1,
    };

    // one for the table: every job column shows a part of the same result
    const cache = new MitigationCache();

    return [
      new TimeColumn(),
      new AttackNameColumn(context.presenter, undefined, false, cache),
      new BossTargetColumn(),
      ...[partyJob, ...jobs].map((j) => new MitigationColumn(j, cache)),
    ];
  }


}

class MitigationColumn
  extends BaseColumnTemplate
  implements IColumnTemplate<BossAttackMap>
{
  constructor(
    private it: { id: string; translated: string; job?: { icon?: string } },
    private cache: MitigationCache
  ) {
    super();
  }
  buildHeader(data: Holders): IExportColumn {
    return {
      text: this.it.translated,
      name: this.it.id,
      icon: this.it.job?.icon,
      refId: this.it.id,
      width: "auto",
    } as IExportColumn;
  }

  buildCell(data: Holders, attack: BossAttackMap): IExportCell {
    const mts = this.cache.get(data, attack.id);
    return this.createJobCell(mts.mitigations, this.it.id);
  }

  private createJobCell(
    mts: {
      name: string;
      id: string;
      mitigation: number;
      shield: number;
      icon: string;
    }[],
    v: string
  ) {
    const mt = mts.find((m) => m.id === v);
    let cell;
    if (mt) {
      cell = this.items(
        [
          {
            text: (mt.mitigation * 100).toFixed() + "%",
            color: "blue",
            tooltip: "Mitigation",
            ignoreShowText: true,
          },
          {
            text: (mt.shield * 100).toFixed() + "%",
            color: "red",
            tooltip: "Shield",
            ignoreShowText: true,
          },
        ],
        {}
      );
    } else {
      cell = this.items([], {});
    }
    return cell;
  }
}
