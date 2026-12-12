import { Injectable } from "@angular/core";
import { Subject } from "rxjs";
import { CatalogSource } from "../core/AttackCatalogs";
import { Stampable } from "../core/AttackSequences";
import { StampSource } from "../core/ToolsManager";
import { AttackCatalogService } from "./AttackCatalogService";

/**
 * What the attack palette and the page of the plan share: the attack that is armed for the
 * Stamp tool, and the attacks of the catalogs picked for the plan's boss. The page says which
 * boss the plan has; the palette (the side panel on the timeline, the strip on a table) shows
 * both and arms an attack.
 */
@Injectable({ providedIn: "root" })
export class AttackPaletteService implements StampSource {
  /** The attack, or the sequence, a double click on the boss row adds while the Stamp tool is on. */
  armed: Stampable | null = null;
  /** The catalogs picked for the plan's boss, with their attacks, as far as they are read. */
  catalogs: readonly CatalogSource[] = [];
  /** Tells that the armed attack or the catalogs changed. */
  readonly changed = new Subject<void>();
  /** The boss of the plan that is open, the id of its encounter; 0 for none. Set by its page. */
  boss: () => number = () => 0;

  private reading = 0;

  constructor(private picked: AttackCatalogService) {}

  arm(known: Stampable | null): void {
    if ((known?.key || null) === (this.armed?.key || null)) {
      return;
    }
    this.armed = known;
    this.changed.next();
  }

  disarm(): void {
    this.arm(null);
  }

  /**
   * Reads the catalogs picked for the plan's boss: when the palette is shown, and after the
   * picks or the boss changed. The answer to an older call is dropped.
   */
  async loadCatalogs(): Promise<void> {
    const call = ++this.reading;
    const boss = this.boss();
    const ready = boss ? this.picked.ready(boss) : [];
    this.take(ready);
    if (!boss) {
      return;
    }
    const sources = await this.picked.sources(boss);
    if (call === this.reading) {
      this.take(sources);
    }
  }

  private take(sources: readonly CatalogSource[]): void {
    const same = sources.length === this.catalogs.length && sources.every((s, i) => s === this.catalogs[i]);
    if (!same) {
      this.catalogs = sources;
      this.changed.next();
    }
  }
}
