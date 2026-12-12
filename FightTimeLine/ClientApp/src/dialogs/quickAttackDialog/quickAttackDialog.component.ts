import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject } from "@angular/core";
import { NgClass } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { TranslatePipe } from "@ngx-translate/core";
import { NZ_MODAL_DATA, NzModalRef } from "ng-zorro-antd/modal";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzInputDirective } from "ng-zorro-antd/input";
import { NzRadioComponent, NzRadioGroupComponent } from "ng-zorro-antd/radio";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { AmountInputComponent } from "../../components/amountInput/amountInput.component";
import { HitPickerComponent } from "../../components/hitPicker/hitPicker.component";
import { KnownAttackComponent } from "../../components/knownAttack/knownAttack.component";
import { CatalogSource } from "../../core/AttackCatalogs";
import { KnownAttack } from "../../core/AttackLibrary";
import { AttackHit } from "../../core/HitPattern";
import { IBossAbility } from "../../core/Models";
import { OffsetWheelDirective } from "../../helpers/OffsetWheelDirective";
import { DAMAGE_TYPES, parseTime } from "../bossAttackDialog/bossAttack.model";
import {
  attackOf,
  emptyNewAttack,
  knownAt,
  NewAttackForm,
  QuickAttackData,
  QuickAttackResult,
  QuickRow,
  quickRows,
} from "./quickAttack.model";

/**
 * The quick way to add a boss attack, opened where the plan was clicked: a name, the plan's
 * attacks that fit it, and Enter. An attack the plan has is added again as it is; a new one
 * asks for its damage type, who it hits and its raw damage. "More" opens the attack dialog
 * for the rest. Closes with the attack, or with nothing when it was dismissed.
 */
@Component({
  selector: "quickAttackDialog",
  templateUrl: "./quickAttackDialog.component.html",
  styleUrls: ["./quickAttackDialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    AmountInputComponent,
    FormsModule,
    HitPickerComponent,
    KnownAttackComponent,
    NgClass,
    NzButtonComponent,
    NzIconDirective,
    NzInputDirective,
    NzRadioComponent,
    NzRadioGroupComponent,
    NzSpaceCompactItemDirective,
    NzTooltipDirective,
    NzWaveDirective,
    OffsetWheelDirective,
    TranslatePipe,
    ɵNzTransitionPatchDirective,
  ],
})
export class QuickAttackDialogComponent implements AfterViewInit {
  readonly damageTypes = DAMAGE_TYPES;

  time: string;
  name = "";
  /** What a new attack is, beside its name. Kept while the name is typed on. */
  form: NewAttackForm = emptyNewAttack();
  rows: QuickRow[] = [];
  /** The row Enter adds. */
  active = 0;
  /** Set by the first try to add, so problems are shown only once there was one. */
  submitted = false;

  private known: KnownAttack[] = [];
  /** The time the known attacks were listed for: they are listed again when it changes. */
  private knownTime: string | null | undefined;
  /** The catalogs picked for the boss, once they are read. */
  private catalogs: readonly CatalogSource[] = [];

  constructor(
    private dialogRef: NzModalRef<QuickAttackDialogComponent, QuickAttackResult>,
    @Inject(NZ_MODAL_DATA) public data: QuickAttackData,
    // the modal container is OnPush: catalogs that arrive later are drawn once this view is marked
    private cdr: ChangeDetectorRef
  ) {
    this.time = data.time;
    this.refresh();
    data.catalogs?.then((catalogs) => {
      if (catalogs.length) {
        this.catalogs = catalogs;
        this.knownTime = undefined;
        this.refresh();
        this.cdr.markForCheck();
      }
    });
  }

  /** Whether an attack is offered from a catalog: the box then says where to manage them. */
  get hasCatalogs(): boolean {
    return this.catalogs.length > 0;
  }

  /** Typing starts in the name: the time is the place clicked. */
  ngAfterViewInit(): void {
    this.focus("quick-attack-name");
  }

  get activeRow(): QuickRow | undefined {
    return this.rows[this.active];
  }

  get isNew(): boolean {
    return this.activeRow?.kind === "new";
  }

  get timeValid(): boolean {
    return !!parseTime(this.time);
  }

  /** What stops Add, once it was tried. */
  get problem(): "nameRequired" | "timeRequired" | "timeFormat" | null {
    if (!this.time.trim()) {
      return "timeRequired";
    }
    if (!this.timeValid) {
      return "timeFormat";
    }
    return this.activeRow ? null : "nameRequired";
  }

  /** The label of Add: it names the attack of the plan that Enter adds. */
  get addName(): string | null {
    const row = this.activeRow;
    return row?.kind === "known" ? row.known.name : null;
  }

  nameChanged(): void {
    this.active = 0;
    this.refresh();
  }

  /** Another time can have other values for an attack, and another attack before it. */
  timeChanged(): void {
    this.refresh();
  }

  tidyTime(): void {
    this.time = parseTime(this.time) || this.time;
  }

  setHit(hit: AttackHit): void {
    this.form.hit = hit;
  }

  /** A click adds an attack of the plan at once; the new attack is chosen first, for its fields. */
  pick(index: number): void {
    this.active = index;
    if (this.activeRow?.kind === "known") {
      this.add();
    } else {
      this.focus("quick-attack-name");
    }
  }

  add(): void {
    this.submitted = true;
    const problem = this.problem;
    if (problem) {
      this.focus(problem === "nameRequired" ? "quick-attack-name" : "quick-attack-time");
      return;
    }
    this.dialogRef.close({ attack: attackOf(this.activeRow, this.time, this.form), more: false });
  }

  /** The attack dialog, on what the box has so far: nothing is added until it is saved there. */
  more(): void {
    const row = this.activeRow;
    const offset = (parseTime(this.time) || this.time) as IBossAbility["offset"];
    this.dialogRef.close({ attack: row ? attackOf(row, this.time, this.form) : { offset }, more: true });
  }

  cancel(): void {
    this.dialogRef.destroy();
  }

  /** The arrows choose a row from the name, Enter adds it, Ctrl+Enter opens the attack dialog. */
  onKey(event: KeyboardEvent): void {
    if (event.isComposing) {
      return;
    }
    const target = event.target as HTMLElement;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      // in the name only: elsewhere the arrows belong to the field (the hit picker, a number)
      if (target?.id !== "quick-attack-name" || !this.rows.length) {
        return;
      }
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      this.active = (this.active + step + this.rows.length) % this.rows.length;
      return;
    }
    if (event.key !== "Enter") {
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      this.more();
      return;
    }
    // a button does its own thing on Enter
    if (target?.closest?.("button")) {
      return;
    }
    event.preventDefault();
    // a number field takes its typed value on blur: give it the value before reading the form
    target?.blur?.();
    setTimeout(() => this.add());
  }

  trackRow(row: QuickRow): string {
    return row.kind === "known" ? row.known.key : "new";
  }

  private refresh(): void {
    const time = parseTime(this.time);
    if (time !== this.knownTime) {
      this.knownTime = time;
      this.known = knownAt(this.data.attacks, this.time, this.catalogs);
    }
    this.rows = quickRows(this.known, this.name);
    this.active = Math.min(this.active, Math.max(0, this.rows.length - 1));
  }

  private focus(id: string): void {
    setTimeout(() => (document.getElementById(id) as HTMLInputElement | null)?.focus?.());
  }
}
