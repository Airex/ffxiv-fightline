import { IExportColumn, IExportCell, ITableOptions } from "../../ExportModels";
import { Holders } from "../../Holders";
import { BossAttackMap } from "../../Maps";
import {
  BaseColumnTemplate,
  IColumnTemplate,
  wholeSecond,
} from "../../TableModels";

export class BossTargetColumn
  extends BaseColumnTemplate
  implements IColumnTemplate<BossAttackMap>
{
  constructor() {
    super();
  }
  buildHeader(data: Holders): IExportColumn {
    return {
      name: "target",
      text: "Target",
      align: "center",
      width: "65px",
    };
  }
  buildCell(data: Holders, attack: BossAttackMap): IExportCell {
    const at = wholeSecond(attack.startAsNumber);
    return this.items(
      data.bossTargets
        .filter((bt) =>
          this.inRangeMs(at, wholeSecond(bt.start), wholeSecond(bt.end))
        )
        .map((bt) => data.jobs.get(bt.target))
        .filter((p) => !!p)
        .map((p) => ({
          type: "common",
          text: p.translated,
          icon: p.job.icon,
          refId: p.id,
          ignoreShowIcon: true,
        })),
      {
        align: "center",
        disableUnique: true,
      }
    );
  }

  getColumns(
    data: Holders,
    at: BossAttackMap,
    options?: ITableOptions
  ): IColumnTemplate<BossAttackMap>[] {
    return undefined;
  }
}
