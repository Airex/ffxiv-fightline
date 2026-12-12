import { ChangeDetectionStrategy, Component, EventEmitter, Input, OnDestroy, Output, ViewChild } from "@angular/core";
import { NgClass } from "@angular/common";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { Subscription } from "rxjs";
import { hitLabel, summaryOf } from "../../core/AttackLibrary";
import { KnownSequence, Stampable } from "../../core/AttackSequences";
import { AttackPaletteService } from "../../services/AttackPaletteService";
import { VisStorageService } from "../../services/VisStorageService";
import { AttackCopiesMenuComponent } from "./attackCopiesMenu.component";
import { emptyPalette, entryOf, Palette, PaletteEntry, paletteOf, sharedNames } from "./attackPalette.model";
import { SequenceMenuComponent } from "./sequenceMenu.component";

/**
 * The attack palette of a table: a strip of chips over it, one for each attack of the plan and
 * of the catalogs picked for its boss, then one for each sequence. A click on a chip asks the
 * table to add that attack or sequence; a table has no row of time to stamp on, so the table
 * decides where. Pointing at a chip marks the rows of its copies, and its menu changes them
 * all at once.
 */
@Component({
  selector: "attackStrip",
  templateUrl: "./attackStrip.component.html",
  styleUrls: ["./attackStrip.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [AttackCopiesMenuComponent, SequenceMenuComponent, NgClass, NzIconDirective, NzTooltipDirective, TranslatePipe, ɵNzTransitionPatchDirective],
})
export class AttackStripComponent implements OnDestroy {
  @ViewChild(AttackCopiesMenuComponent) private menu?: AttackCopiesMenuComponent;
  @ViewChild(SequenceMenuComponent) private sequenceMenu?: SequenceMenuComponent;

  /** Changes whenever the plan does: the chips are listed again. */
  @Input() set version(_: unknown) {
    this.refresh();
  }
  /**
   * Where the strip is. Over a table a click on a chip adds the attack; over the boss row of
   * the timeline it arms it for the Stamp tool, and the copies can be selected.
   */
  @Input() place: "table" | "timeline" = "table";
  /** The attack that is armed, on the timeline: its chip shows it. */
  @Input() armedKey: string | null = null;

  /** The chip that was clicked: the attack or the sequence to add, or to arm. */
  @Output() add = new EventEmitter<Stampable>();
  /** The copies to mark; none to unmark. */
  @Output() mark = new EventEmitter<string[]>();
  /** The copies to select, on the timeline. */
  @Output() selected = new EventEmitter<string[]>();
  @Output() editAll = new EventEmitter<string[]>();
  @Output() colorAll = new EventEmitter<{ ids: string[]; color: string }>();
  /** The plan's sequence to change, to delete, and the catalog's sequence to keep in the plan. */
  @Output() sequenceEdit = new EventEmitter<KnownSequence>();
  @Output() sequenceRemove = new EventEmitter<KnownSequence>();
  @Output() sequenceKeep = new EventEmitter<KnownSequence>();

  palette: Palette = emptyPalette();
  /** The attacks that share their name with another one: their chips say who they hit too. */
  private shared = new Set<string>();

  private sub: Subscription;
  private marked: string[] = [];
  /** The attack the pointer or the focus is on: its marks follow when it gets another copy. */
  private pointed: string | null = null;

  constructor(
    private visStorage: VisStorageService,
    private source: AttackPaletteService,
    private translate: TranslateService
  ) {
    this.sub = this.source.changed.subscribe(() => this.refresh());
    this.refresh();
    this.source.loadCatalogs();
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
    this.point(null);
  }

  get empty(): boolean {
    return !this.palette.plan.length && !this.palette.catalog.length && !this.palette.sequences.length;
  }

  refresh(): void {
    this.palette = paletteOf(
      this.visStorage.holders.bossAttacks.getAll().map((a) => ({ id: a.id, attack: a.attack })),
      this.source.catalogs,
      this.visStorage.holders.sequences
    );
    this.shared = sharedNames(this.palette);
    if (this.pointed) {
      this.point(entryOf(this.palette, this.pointed) || null);
    }
  }

  /** The keys of the texts, by where the strip is. */
  get hints(): { strip: string; chip: string } {
    return this.place === "timeline"
      ? { strip: "component.attackPalette.stripArmHint", chip: "component.attackPalette.chipArm" }
      : { strip: "component.attackPalette.stripHint", chip: "component.attackPalette.chipHint" };
  }

  /**
   * What a chip says after the name, for an attack that shares its name with another one: who
   * it hits, and its source when it has one. Nothing for a name that is one attack's alone.
   */
  detail(entry: PaletteEntry): string {
    if (!this.shared.has(entry.known.key)) {
      return "";
    }
    const players = this.visStorage.holders.jobs.getAll();
    const hit = hitLabel(
      entry.known.attack,
      (id) => { const job = players.find((j) => j.id === id); return job && (job.actorName || job.translated || job.job.name); },
      (key, params) => this.translate.instant(key, params) as string
    );
    const source = summaryOf(entry.known.attack).source;
    return source ? `${hit}, ${source}` : hit;
  }

  /** The class of the chip's dot: the damage type of the attack. */
  type(entry: PaletteEntry): string {
    return summaryOf(entry.known.attack).type;
  }

  point(entry: PaletteEntry | null): void {
    this.pointed = entry?.known.key || null;
    const ids = entry?.ids || [];
    if (ids.join() === this.marked.join()) {
      return;
    }
    this.marked = ids;
    this.mark.emit(ids);
  }

  openMenu(event: MouseEvent, entry: PaletteEntry): void {
    this.menu?.open(event, entry);
  }

  openSequenceMenu(event: MouseEvent, sequence: KnownSequence): void {
    this.sequenceMenu?.open(event, sequence);
  }

  /** What a sequence's chip says when it is pointed at: its attacks in their order. */
  namesOf(sequence: KnownSequence): string {
    return sequence.sequence.attacks.map((a) => a.attack.name).join(", ");
  }
}
