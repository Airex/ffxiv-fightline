import { DataItem, DataSetDataItem } from "vis-timeline";

/** The HP bars on the players' rows: drawn from the results of the plan, never edited. */
export class HpBarsHolder {
  private ids = new Set<string>();

  constructor(private visItems: DataSetDataItem) {}

  /** Draws these bars in place of those drawn before: the same bar is updated, not drawn again. */
  set(items: DataItem[]): void {
    const next = new Set(items.map((it) => String(it.id)));
    const gone = Array.from(this.ids).filter((id) => !next.has(id));
    if (gone.length) {
      this.visItems.remove(gone);
    }
    if (items.length) {
      this.visItems.update(items);
    }
    this.ids = next;
  }

  clear(): void {
    this.set([]);
  }

  get count(): number {
    return this.ids.size;
  }
}
