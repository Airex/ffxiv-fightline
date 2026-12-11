import { DataItem, DataSetDataGroup, DataSetDataItem } from "vis-timeline";
import { CURVE_GROUP, CURVE_ITEM } from "../Survival/MitigationCurve";

/**
 * The party mitigation curve: a row of the boss timeline under the attacks, with one item.
 * Drawn from the plan, never edited, and gone with its row when View → Mitigation Curve is off.
 */
export class MitigationCurveHolder {
  constructor(private visItems: DataSetDataItem, private visGroups: DataSetDataGroup) {}

  /** Draws the row with this label and item in place of what was drawn; no item takes the row away. */
  set(item: DataItem | undefined, label: string): void {
    if (!item) {
      this.clear();
      return;
    }
    this.visGroups.update({ id: CURVE_GROUP, content: label, className: CURVE_GROUP });
    this.visItems.update(item);
  }

  clear(): void {
    if (this.visItems.get(CURVE_ITEM)) {
      this.visItems.remove(CURVE_ITEM);
    }
    if (this.visGroups.get(CURVE_GROUP)) {
      this.visGroups.remove(CURVE_GROUP);
    }
  }

  get drawn(): boolean {
    return !!this.visGroups.get(CURVE_GROUP);
  }
}
