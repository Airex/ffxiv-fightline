import {
  AvailabilityForAbilityResult,
  getAvailabilitiesForAbility,
  getTimeGoodAbilityToUse,
} from "./Defensives/functions";
import { calculateDuration } from "./Durations/functions";
import {
  IExportCell,
  IExportColumn,
  IExportItem,
  IExportItemCheckbox,
  ITableOptions,
} from "./ExportModels";
import { Holders } from "./Holders";
import { AbilityUsageMap, BossAttackMap } from "./Maps";
import { IAbility, IBossAbility, TimeOffset } from "./Models";
import { checkpointsOf, partStart, resetsOf } from "./Checkpoints";
import { Utils, startOffsetConst } from "./Utils";

/**
 * A time as the table compares times: cut to the whole second, towards the start of
 * the fight. It is what formatting a time as "mm:ss" and reading it back gives, done
 * without the text (fights are shorter than an hour, which "mm:ss" cannot show).
 */
export function wholeSecond(time: number | Date): number {
  const ms = time.valueOf() - startOffsetConst;
  return startOffsetConst + Math.trunc(ms / 1000) * 1000;
}

export interface IColumnTemplate<RowData> {
  buildHeader(data: Holders): IExportColumn;
  buildCell(data: Holders, at: RowData, options?: ITableOptions): IExportCell;
  getColumns(
    data: Holders,
    options?: ITableOptions
  ): IColumnTemplate<RowData>[];
}

export abstract class BaseColumnTemplate {
  protected offsetCompareFn(a: TimeOffset, b: TimeOffset): number {
    const d = new Date();
    return (
      Utils.getDateFromOffset(a).valueOf() -
      Utils.getDateFromOffset(b).valueOf()
    );
  }

  getColumns(
    data: Holders,
    at: BossAttackMap,
    options?: ITableOptions
  ): IColumnTemplate<BossAttackMap>[] {
    return undefined;
  }

  protected getColor(it: IBossAbility) {
    return it.type === 1 ? "red" : it.type === 2 ? "blue" : "";
  }

  protected offsetFromDuration(
    start: TimeOffset,
    duration: number
  ): TimeOffset {
    return Utils.formatTime(
      new Date(Utils.getDateFromOffset(start).valueOf() + duration * 1000)
    );
  }

  protected isOffsetInRange(
    offset: TimeOffset,
    start: TimeOffset,
    end: TimeOffset
  ) {
    const point = Utils.getDateFromOffset(offset);
    return (
      Utils.getDateFromOffset(start) <= point &&
      Utils.getDateFromOffset(end) >= point
    );
  }

  /** isOffsetInRange on times already cut to whole seconds (see wholeSecond). */
  protected inRangeMs(point: number, start: number, end: number): boolean {
    return start <= point && end >= point;
  }

  /** The end of an effect of `duration` seconds that starts at `start`, cut as isOffsetInRange cuts it. */
  protected endOfMs(start: number, duration: number): number {
    return wholeSecond(wholeSecond(start) + duration * 1000);
  }

  /** The last moment the effect of the usage is on, on whole seconds: before a checkpoint that ends it. */
  protected effectEndMs(usage: AbilityUsageMap): number {
    return Math.min(
      this.endOfMs(usage.startAsNumber, usage.calculatedDuration),
      (usage.resetAt ?? Infinity) - 1
    );
  }

  protected isOffsetNear(
    offset: TimeOffset,
    start: TimeOffset,
    distance: [number, number]
  ) {
    const [min, max] = distance;
    const point = Utils.getDateFromOffset(offset);
    const value = Utils.getDateFromOffset(start).valueOf() - point.valueOf();
    return value >= min * 1000 && value <= max * 1000;
  }

  /** Whether the effect of the usage is on at the attack. */
  protected covered(attack: BossAttackMap, usage: AbilityUsageMap) {
    return this.inRangeMs(
      wholeSecond(attack.startAsNumber),
      wholeSecond(usage.startAsNumber),
      this.effectEndMs(usage)
    );
  }

  /** Whether the ability of the usage is on recast at the attack. */
  protected onCooldown(attack: BossAttackMap, usage: AbilityUsageMap) {
    return this.inRangeMs(
      wholeSecond(attack.startAsNumber),
      wholeSecond(usage.startAsNumber),
      // at a checkpoint the recast is back
      Math.min(wholeSecond(usage.endAsNumber), (usage.resetAt ?? Infinity) - 1)
    );
  }

  protected safeToUse(
    data: Holders,
    avails: AvailabilityForAbilityResult,
    attack: BossAttackMap,
    ability: IAbility
  ) {
    if (!avails) {
      return true;
    }
    const duration = calculateDuration(ability);
    const point = wholeSecond(attack.startAsNumber);
    // a use from before the last checkpoint does nothing for the attack
    const part = partStart(resetsOf(checkpointsOf(data), ability), point);
    const reset = part === startOffsetConst ? -Infinity : part;
    return avails.some(
      (it) =>
        it.data.available &&
        it.data.end.valueOf() >= reset &&
        this.inRangeMs(
          point,
          wholeSecond(it.data.start),
          wholeSecond(it.data.end.valueOf() + duration * 1000)
        )
    );
  }

  protected text(input: Partial<IExportItem & IExportCell>): IExportCell {
    return {
      ...input,
      items: [{ ...input, type: "common", visible: true }],
    } as IExportCell;
  }

  protected checkbox(
    input: Partial<IExportItemCheckbox & IExportCell>
  ): IExportCell {
    return {
      ...input,
      items: [{ ...input, type: "checkbox", visible: true }],
    } as IExportCell;
  }

  protected items(
    items: Partial<IExportItem>[],
    cell: Partial<IExportCell>
  ): IExportCell {
    return {
      items: items.map((it) => ({ ...it, visible: true } as IExportItem)),
      ...cell,
    } as IExportCell;
  }
}
