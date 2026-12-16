import { ChangeDetectionStrategy, Component, Inject } from "@angular/core";
import { NZ_MODAL_DATA, NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { GearPickerComponent, hpLine, PickedGear } from "../../components/gearPicker/gearPicker.component";
import { cleanGear, editedGear, GearSource, planStatsOf } from "../../core/GearSet";
import { IJobStats } from "../../core/Models";
import {
  CharacterDialogData,
  CharacterDialogResult,
  differsFromDefault,
  MemberOption,
  memberKey,
  membersByParty,
  sameNumbers,
  sameStats,
  shownEstimate,
  StatGroup,
  StatKey,
  statGroups,
  StatValues,
  toStats,
  toValues,
} from "./character.model";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzSelectComponent, NzOptionGroupComponent, NzOptionComponent } from "ng-zorro-antd/select";
import { FormsModule } from "@angular/forms";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzCheckboxComponent } from "ng-zorro-antd/checkbox";
import { DecimalPipe } from "@angular/common";
import { AmountInputComponent } from "../../components/amountInput/amountInput.component";
import { TranslatePipe } from "@ngx-translate/core";

/**
 * Edits the stats of one job of the plan, and can take them from or save them to a member of a
 * saved party. Closes with nothing when there is nothing to save or the dialog was cancelled,
 * so an unchanged Save adds no undo step.
 */
@Component({
    selector: "app-character-dialog",
    templateUrl: "./character-dialog.component.html",
    styleUrls: ["./character-dialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [AmountInputComponent, GearPickerComponent, NzSpaceCompactItemDirective, NzSelectComponent, FormsModule, NzOptionGroupComponent, NzOptionComponent, NzButtonComponent, NzWaveDirective, ɵNzTransitionPatchDirective, NzIconDirective, NzCheckboxComponent, NzModalFooterDirective, DecimalPipe, TranslatePipe]
})
export class CharacterDialogComponent {
  readonly groups: StatGroup[];
  private readonly fields: StatGroup["fields"];
  values: StatValues;
  /** The gear set the stats came from, as it was picked or as the job has it. */
  private gear?: GearSource;
  /** The same, marked as changed: made once, as a new one on every check would draw the picker again. */
  private changedGear?: GearSource;
  /** The fields as the gear set gave them, or as the dialog opened: other values mark it as changed. */
  private given: StatValues;
  readonly gearLine = hpLine;
  readonly memberGroups: ReturnType<typeof membersByParty>;
  /** The member chosen, by memberKey. */
  member: string | null;
  /** Whether Save writes the stats to the member chosen too. */
  saveToMember: boolean;

  constructor(
    private dialogRef: NzModalRef<CharacterDialogComponent, CharacterDialogResult>,
    @Inject(NZ_MODAL_DATA) public data: CharacterDialogData
  ) {
    this.groups = statGroups(data.job.role);
    this.fields = this.groups.flatMap((g) => g.fields);
    this.fill(data.stats, data.stats.gear);
    this.memberGroups = membersByParty(data.party?.members || []);
    this.member = memberKey(data.party?.linked);
    // the job is this member: its stats go on being theirs
    this.saveToMember = !!this.member;
  }

  get selectedMember(): MemberOption | undefined {
    return this.data.party?.members.find((m) => memberKey(m.ref) === this.member);
  }

  selectMember(key: string | null): void {
    this.member = key;
    this.saveToMember = !!key;
  }

  /** Puts the member's stats for the job in the fields; a stat they have not set is the role's. */
  fillFromMember(): void {
    const stats = this.selectedMember?.stats;
    if (stats) {
      this.fill({ ...this.data.defaults, ...stats }, stats.gear);
    }
  }

  /** Puts a gear set's stats in the fields. Saving still decides. */
  fillFromGear({ set, source }: PickedGear): void {
    this.fill(planStatsOf(set, this.data.job.role, this.result), source);
  }

  private fill(stats: IJobStats, gear: GearSource | undefined): void {
    this.values = toValues(stats, this.fields.map((f) => f.key));
    this.given = { ...this.values };
    this.setGear(gear);
  }

  private setGear(gear: GearSource | undefined): void {
    this.gear = cleanGear(gear);
    this.changedGear = editedGear(this.gear);
  }

  trackMember(_: number, m: MemberOption): string {
    return memberKey(m.ref);
  }

  get result(): IJobStats {
    const { gear: _, ...stats } = toStats(this.values, this.fields, this.data.stats);
    const gear = this.source;
    return gear ? { ...stats, gear } : stats;
  }

  /** The gear set of the stats in the form: marked as changed once a field is not what it gave. */
  get source(): GearSource | undefined {
    const same = sameNumbers(toStats(this.values, this.fields, {}), toStats(this.given, this.fields, {}));
    return same ? this.gear : this.changedGear;
  }

  get changed(): boolean {
    return !sameStats(this.result, this.data.stats);
  }

  /** What 100 potency of healing or shield comes to with the stats of the form; null without one. */
  get estimate(): number | null {
    return shownEstimate(this.data.estimate(this.result));
  }

  get hpMissing(): boolean {
    return !this.values.hp;
  }

  get atDefaults(): boolean {
    return !this.gear && this.fields.every((f) => !this.differs(f.key));
  }

  differs(key: StatKey): boolean {
    return differsFromDefault(this.values, this.data.defaults, key);
  }

  /** Puts the role's typical stats in the fields it has a value for: no gear set's any more. Saving still decides. */
  resetToDefaults(): void {
    this.setGear(undefined);
    this.fields.forEach(({ key }) => {
      const value = this.data.defaults[key];
      if (value !== undefined && value !== null) {
        this.values[key] = value;
      }
    });
  }

  save(): void {
    const member = this.saveToMember ? this.selectedMember : undefined;
    const changed = this.changed;
    this.dialogRef.close(changed || member ? { stats: this.result, changed, saveTo: member?.ref } : undefined);
  }

  cancel(): void {
    this.dialogRef.destroy();
  }

  /** Enter in a field saves, as in a form. */
  onEnter(event: Event): void {
    // Enter in the member search picks a member
    if ((event as KeyboardEvent).isComposing || (event.target as HTMLElement)?.closest?.("nz-select")) {
      return;
    }
    event.preventDefault();
    // the field takes its typed value on blur: give it the value before reading the form
    (event.target as HTMLElement)?.blur?.();
    setTimeout(() => this.save());
  }

  trackKey(_: number, f: { key: string }): string {
    return f.key;
  }
}
