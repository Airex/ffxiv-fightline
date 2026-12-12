import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { TranslatePipe } from "@ngx-translate/core";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzInputDirective } from "ng-zorro-antd/input";
import { NZ_MODAL_DATA, NzModalFooterDirective, NzModalRef } from "ng-zorro-antd/modal";
import { KnownAttackComponent, KnownAttackPlayer } from "../../components/knownAttack/knownAttack.component";
import { KnownAttack } from "../../core/AttackLibrary";
import { formatSeconds } from "../../core/AttackRepeat";
import { sequenceLength } from "../../core/AttackSequences";
import { IBossAbility } from "../../core/Models";
import {
  AttackSequenceData,
  AttackSequenceResult,
  formProblem,
  MAX_ATTACKS,
  MAX_NAME_LENGTH,
  MAX_SEQUENCES,
  nextTime,
  readRows,
  replacedBy,
  rowsOf,
  SequenceFormProblem,
  sequenceFrom,
  SequenceRow,
  sortRows,
  timeOf,
} from "./attackSequence.model";

/**
 * A sequence of boss attacks: its name, and its attacks with the time of each after the first.
 * A new one is named here; a kept one is changed: an attack's time, what an attack is, which
 * attacks it has. It closes with the sequence: whoever opened it keeps it.
 */
@Component({
  selector: "attackSequenceDialog",
  templateUrl: "./attackSequenceDialog.component.html",
  styleUrls: ["./attackSequenceDialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule,
    KnownAttackComponent,
    NzButtonComponent,
    NzIconDirective,
    NzInputDirective,
    NzModalFooterDirective,
    NzWaveDirective,
    TranslatePipe,
    ɵNzTransitionPatchDirective,
  ],
})
export class AttackSequenceDialogComponent implements AfterViewInit {
  readonly maxName = MAX_NAME_LENGTH;
  readonly maxAttacks = MAX_ATTACKS;
  readonly maxSequences = MAX_SEQUENCES;

  name: string;
  rows: SequenceRow[];
  /** Set by the first Save, so a problem is shown only once there was a try. */
  submitted = false;

  private nextId: number;

  constructor(
    private dialogRef: NzModalRef<AttackSequenceDialogComponent, AttackSequenceResult>,
    @Inject(NZ_MODAL_DATA) public data: AttackSequenceData,
    // the modal container is OnPush: an attack changed in its own dialog does not redraw this one by itself
    private cdr: ChangeDetectorRef
  ) {
    this.name = data.sequence.name;
    this.rows = rowsOf(data.sequence);
    this.nextId = this.rows.length;
  }

  ngAfterViewInit(): void {
    this.focusName();
  }

  get players(): KnownAttackPlayer[] {
    return this.data.players as KnownAttackPlayer[];
  }

  get problem(): SequenceFormProblem | null {
    return formProblem(this.data, this.name, this.rows);
  }

  /** The other sequence that has the name: keeping this one replaces it. */
  get replaces(): string | null {
    return replacedBy(this.data, this.name);
  }

  /** How long the sequence is as it is typed: "0:42". */
  get length(): string {
    return formatSeconds(sequenceLength({ attacks: readRows(this.rows).attacks }));
  }

  get canAdd(): boolean {
    return this.rows.length < this.maxAttacks;
  }

  /** The attack of the row as the shared row of an attack shows it. */
  known(row: SequenceRow): KnownAttack {
    return { key: String(row.id), name: row.attack.name, count: 0, attack: { ...row.attack, offset: "00:00" } as IBossAbility };
  }

  badTime(row: SequenceRow): boolean {
    return timeOf(row) === null;
  }

  /** The rows follow their times once a time is typed, not while it is. */
  sort(): void {
    this.rows = sortRows(this.rows);
  }

  async edit(row: SequenceRow): Promise<void> {
    const changed = await this.data.editAttack(row.attack);
    if (changed) {
      this.rows = this.rows.map((r) => (r.id === row.id ? { ...r, attack: changed } : r));
      this.cdr.markForCheck();
    }
  }

  async add(): Promise<void> {
    if (!this.canAdd) {
      return;
    }
    const attack = await this.data.editAttack(null);
    if (attack) {
      this.rows = [...this.rows, { id: this.nextId++, time: nextTime(this.rows), attack }];
      this.cdr.markForCheck();
    }
  }

  remove(row: SequenceRow): void {
    this.rows = this.rows.filter((r) => r.id !== row.id);
  }

  save(): void {
    this.submitted = true;
    const problem = this.problem;
    if (problem) {
      if (problem === "nameRequired" || problem === "nameTooLong" || problem === "full") {
        this.focusName();
      }
      return;
    }
    this.dialogRef.close(sequenceFrom(this.data, this.name, this.rows));
  }

  cancel(): void {
    this.dialogRef.destroy();
  }

  onEnter(event: Event): void {
    if ((event as KeyboardEvent).isComposing) {
      return;
    }
    event.preventDefault();
    this.sort();
    this.save();
  }

  private focusName(): void {
    setTimeout(() => {
      const input = document.getElementById("sequence-name") as HTMLInputElement | null;
      input?.focus();
      input?.select();
    });
  }
}
