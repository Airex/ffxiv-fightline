import { ChangeDetectionStrategy, Component, HostListener, Inject, OnDestroy, ViewChild } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { TranslatePipe } from "@ngx-translate/core";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzInputDirective, NzInputPrefixDirective, NzInputWrapperComponent } from "ng-zorro-antd/input";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { Subscription } from "rxjs";
import { AttackPaletteService } from "../../services/AttackPaletteService";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { VisStorageService } from "../../services/VisStorageService";
import { AreaComponent } from "../area/area.component";
import { KnownAttackComponent, KnownAttackPlayer } from "../knownAttack/knownAttack.component";
import { ISidePanelComponent, SIDEPANEL_DATA, SidepanelParams } from "../sidepanel/ISidePanelComponent";
import { formatSeconds } from "../../core/AttackRepeat";
import { KnownSequence, sequenceLength } from "../../core/AttackSequences";
import { AttackCopiesMenuComponent } from "./attackCopiesMenu.component";
import { emptyPalette, entryOf, filterPalette, Palette, PaletteEntry, paletteOf, SEARCH_FROM } from "./attackPalette.model";
import { SequenceMenuComponent } from "./sequenceMenu.component";

/**
 * The attack palette, in the side panel while nothing is selected (Tools → Attack palette):
 * the plan's attacks, each once, those of the catalogs picked for its boss, and the sequences
 * of both. A click arms an attack or a sequence: the Stamp tool then adds it wherever the boss
 * row is double-clicked. Pointing at an attack marks its copies on the timeline, and its menu
 * changes them all at once. The page does all of it: the palette says what was asked through
 * the dispatcher.
 */
@Component({
  selector: "attackPalette",
  templateUrl: "./attackPalette.component.html",
  styleUrls: ["./attackPalette.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    AreaComponent,
    AttackCopiesMenuComponent,
    SequenceMenuComponent,
    FormsModule,
    KnownAttackComponent,
    NzIconDirective,
    NzInputDirective,
    NzInputPrefixDirective,
    NzInputWrapperComponent,
    NzTooltipDirective,
    TranslatePipe,
    ɵNzTransitionPatchDirective,
  ],
})
export class AttackPaletteComponent implements OnDestroy, ISidePanelComponent {
  @ViewChild(AttackCopiesMenuComponent) private menu?: AttackCopiesMenuComponent;
  @ViewChild(SequenceMenuComponent) private sequenceMenu?: SequenceMenuComponent;

  /** Every attack and sequence of the palette, and those the search leaves. */
  all: Palette = emptyPalette();
  shown: Palette = emptyPalette();
  query = "";
  players: KnownAttackPlayer[] = [];

  private subs: Subscription[] = [];
  /** The copies marked on the timeline now. */
  private marked: string[] = [];
  /** The attack the pointer or the focus is on: its marks follow when it gets another copy. */
  private pointed: string | null = null;

  constructor(
    @Inject("DispatcherPayloads") private dispatcher: DispatcherService<DispatcherPayloads>,
    @Inject(SIDEPANEL_DATA) public data: SidepanelParams,
    private visStorage: VisStorageService,
    private palette: AttackPaletteService
  ) {
    this.subs.push(this.data.refresh.subscribe(() => this.refresh()));
    this.subs.push(this.palette.changed.subscribe(() => this.refresh()));
    this.refresh();
    // the catalogs picked for the boss: read once, they come with `changed`
    this.palette.loadCatalogs();
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
    this.mark(null);
  }

  /** The attack that is armed, by what it is. */
  get armedKey(): string | null {
    return this.palette.armed?.key || null;
  }

  get armedName(): string {
    return this.palette.armed?.name || "";
  }

  get total(): number {
    return this.all.plan.length + this.all.catalog.length + this.all.sequences.length;
  }

  get searchable(): boolean {
    return this.total >= SEARCH_FROM;
  }

  refresh(): void {
    const holders = this.visStorage.holders;
    this.players = holders.jobs.getAll().map((j) => ({ id: j.id, name: j.actorName || j.translated || j.job.name }));
    this.all = paletteOf(
      holders.bossAttacks.getAll().map((a) => ({ id: a.id, attack: a.attack })),
      this.palette.catalogs,
      holders.sequences
    );
    this.applyQuery();
    if (this.pointed) {
      this.mark(entryOf(this.all, this.pointed) || null);
    }
  }

  onQuery(query: string): void {
    this.query = query;
    this.applyQuery();
  }

  /**
   * Escape in the palette lets go of the armed attack, as Done does. The panel is drawn in the
   * overlay of the page, where the Tools button does not take the key for the tool.
   */
  @HostListener("keydown.escape", ["$event"])
  onEscape(event: Event): void {
    if (!this.armedKey) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    this.dispatcher.dispatch("paletteArm", null);
  }

  /** Arms the attack for the Stamp tool; the armed one is let go. */
  toggle(entry: PaletteEntry): void {
    this.dispatcher.dispatch("paletteArm", entry.known.key === this.armedKey ? null : entry.known);
  }

  /** Marks the copies of the attack on the timeline while the pointer, or the focus, is on it. */
  mark(entry: PaletteEntry | null): void {
    this.pointed = entry?.known.key || null;
    const ids = entry?.ids || [];
    if (ids.join() === this.marked.join()) {
      return;
    }
    this.marked = ids;
    this.dispatcher.dispatch("paletteMark", ids);
  }

  openMenu(event: MouseEvent, entry: PaletteEntry): void {
    this.menu?.open(event, entry);
  }

  /** Arms the sequence for the Stamp tool; the armed one is let go. */
  toggleSequence(sequence: KnownSequence): void {
    this.dispatcher.dispatch("paletteArm", sequence.key === this.armedKey ? null : sequence);
  }

  /** How long the sequence takes, from its first attack to its last: "0:42". */
  lengthOf(sequence: KnownSequence): string {
    return formatSeconds(sequenceLength(sequence.sequence));
  }

  /** The names of the sequence's attacks in their order, each once: what tells sequences apart at a glance. */
  namesOf(sequence: KnownSequence): string {
    return [...new Set(sequence.sequence.attacks.map((a) => a.attack.name))].join(", ");
  }

  openSequenceMenu(event: MouseEvent, sequence: KnownSequence): void {
    this.sequenceMenu?.open(event, sequence);
  }

  editSequence(sequence: KnownSequence): void {
    this.dispatcher.dispatch("sequenceEdit", sequence.sequence.id);
  }

  removeSequence(sequence: KnownSequence): void {
    if (sequence.key === this.armedKey) {
      this.dispatcher.dispatch("paletteArm", null);
    }
    this.dispatcher.dispatch("sequenceRemove", sequence.sequence.id);
  }

  /** Keeps the catalog's sequence in the plan, where it can be changed. */
  keepSequence(sequence: KnownSequence): void {
    this.dispatcher.dispatch("sequenceKeep", sequence.sequence);
  }

  selectAll(ids: string[]): void {
    this.dispatcher.dispatch("similarAllClick", ids);
  }

  editAll(ids: string[]): void {
    this.dispatcher.dispatch("attacksEditAll", ids);
  }

  colorAll(change: { ids: string[]; color: string }): void {
    this.dispatcher.dispatch("attacksSetColor", { ids: change.ids, color: change.color || undefined });
  }

  openCatalogs(): void {
    this.dispatcher.dispatch("attackCatalogsOpen");
  }

  private applyQuery(): void {
    this.shown = filterPalette(this.all, this.query);
  }
}
