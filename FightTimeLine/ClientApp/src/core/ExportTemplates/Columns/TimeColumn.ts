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

  buildHeader(data: Holders): IExportColumn {
    return {
      text: "Time",
      name: "time",
      width: this.plain ? "68px" : "50px",
      // plain, the title sits over the times, which its filter would push off the centre
      align: this.plain ? "left" : "center",
      sticky: this.plain || undefined,
      listOfFilter: data.bossDownTime.getAll()
        .sort((a, b) => this.offsetCompareFn(Utils.formatTime(a.start), Utils.formatTime(b.start)))
        .map(d => ({ text: d.comment, value: d, byDefault: true }))
        .concat({ text: "Other", value: { comment: "Other" } as any, byDefault: true }),
      filterFn: (d, row, col) => {
        // the filter values are downtimes, whose start and end are dates ("Other" has none)
        const at = Utils.getDateFromOffset(row.filterData.offset);
        const found = col?.listOfFilter?.find(item =>
          item.value?.start && item.value?.end && Utils.inRangeDates(item.value.start, item.value.end, at));

        if (found) {
          return d.some(item => item && item.comment === found.value.comment);
        }

        return d.some(item => item && item.comment === "Other");
      },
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
