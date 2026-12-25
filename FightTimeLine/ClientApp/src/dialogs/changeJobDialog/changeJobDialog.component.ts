import { ChangeDetectionStrategy, Component, Inject } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { TranslatePipe } from "@ngx-translate/core";
import { NZ_MODAL_DATA, NzModalFooterDirective, NzModalRef } from "ng-zorro-antd/modal";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzOptionComponent, NzSelectComponent } from "ng-zorro-antd/select";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { CounterpartChoices } from "../../core/JobChange";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { AbilityOption, ChangeJobDialogData, ChangeJobResult, ChangePreview, previewOf } from "./changeJob.model";

/** The value of "None" in a list of counterparts: the select takes null for nothing chosen. */
export const NO_COUNTERPART = "";

/**
 * Changes a player's job: the new job, then what each used ability becomes, with how many uses fit.
 * It closes with what was chosen; the page makes the change.
 */
@Component({
  selector: "changeJobDialog",
  templateUrl: "./changeJobDialog.component.html",
  styleUrls: ["./changeJobDialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule, TranslatePipe, NzModalFooterDirective, NzButtonComponent, ɵNzTransitionPatchDirective, NzWaveDirective,
    NzIconDirective, NzOptionComponent, NzSelectComponent, NzTooltipDirective, CustomScrollDirective,
  ],
})
export class ChangeJobDialogComponent {
  readonly none = NO_COUNTERPART;
  /** The job picked, by name; null until one is. */
  job: string | null = null;
  /** What the counterparts can be chosen from. */
  abilities: AbilityOption[] = [];
  preview: ChangePreview | null = null;
  /** The saved party the stats come from; undefined for the defaults. */
  party: string | undefined;
  private choices: CounterpartChoices = {};

  constructor(
    private dialogRef: NzModalRef<ChangeJobDialogComponent, ChangeJobResult>,
    @Inject(NZ_MODAL_DATA) public data: ChangeJobDialogData
  ) {}

  /** Picks the new job, with the counterparts the rules give. */
  pick(job: string): void {
    if (job === this.job) {
      return;
    }
    this.job = job;
    this.abilities = this.data.abilities(job);
    this.party = this.data.party(job);
    this.choices = this.data.counterparts(job);
    this.preview = previewOf(this.data, job, this.choices);
  }

  /** Another counterpart for an ability of the old job, or none. */
  choose(ability: string, counterpart: string): void {
    this.choices = { ...this.choices, [ability]: counterpart === NO_COUNTERPART ? null : counterpart };
    this.preview = previewOf(this.data, this.job, this.choices);
  }

  get sameNames(): string {
    return (this.preview?.same || []).map((a) => a.label).join(", ");
  }

  change(): void {
    if (this.job) {
      this.dialogRef.close({ job: this.job, counterparts: this.choices });
    }
  }

  cancel(): void {
    this.dialogRef.destroy();
  }
}
