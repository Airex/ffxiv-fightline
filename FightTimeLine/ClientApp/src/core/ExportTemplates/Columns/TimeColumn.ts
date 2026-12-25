import { IExportColumn, IExportCell, ITableOptions } from "../../ExportModels";
import { Holders } from "../../Holders";
import { BossAttackMap } from "../../Maps";
import { BaseColumnTemplate, IColumnTemplate } from "../../TableModels";
import { Utils } from "../../Utils";
import { planClock } from "../../Checkpoints";

export class TimeColumn extends BaseColumnTemplate implements IColumnTemplate<BossAttackMap> {
  /** @param plain the time as text, in a column that stays at the left; else as a tag */
  constructor(private plain = false) {
    super();
  }

  buildHeader(): IExportColumn {
    return {
      text: "Time",
      name: "time",
      width: this.plain ? "68px" : "50px",
      // plain, the title sits over the times, which start at the left
      align: this.plain ? "left" : "center",
      sticky: this.plain || undefined,
    };
  }

  buildCell(data: Holders, attack: BossAttackMap): IExportCell {
    // the downtime the attack is in, looked up once: the page asks for its colour on every redraw
    const downtime = data.bossDownTime.first((d) =>
      Utils.inRange(Utils.formatTime(d.start), Utils.formatTime(d.end), attack.offset)
    );
    const color = (downtime && downtime.color) || "";
    const downtimeId = downtime && downtime.id;

    return this.text({
      text: planClock(attack.presenter).offset(attack.offset),
      align: this.plain ? "left" : "center",
      ignoreShowText: true,
      refId: (downtime || { id: null }).id,
      disableUnique: true,
      colorFn: () => color,
      bgRefIdFn: () => downtimeId,
      noTag: this.plain || undefined,
    });
  }

  getColumns(
    data: Holders,
    at: BossAttackMap,
    options?: ITableOptions
  ): IColumnTemplate<BossAttackMap>[] {
    return undefined;
  }
}
