import { AfterViewInit, ChangeDetectionStrategy, Component, Inject } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { TranslatePipe } from "@ngx-translate/core";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzInputDirective } from "ng-zorro-antd/input";
import { NZ_MODAL_DATA, NzModalFooterDirective, NzModalRef } from "ng-zorro-antd/modal";
import { RepeatProblem, RepeatRule } from "../../core/AttackRepeat";
import {
  formProblem,
  MAX_ATTACKS,
  MAX_RUNS,
  previewOf,
  RepeatAttacksData,
  RepeatAttacksResult,
  RepeatForm,
  RepeatPreview,
  ruleOf,
  sinceOf,
  startForm,
  subjectOf,
} from "./repeatAttacks.model";

/**
 * Asks how the boss attacks picked are repeated later in the fight: several times, evenly
 * spaced, or once at a time. It says what that adds before it is done, and closes with the
 * rule: the plan adds the attacks.
 */
@Component({
  selector: "repeatAttacksDialog",
  templateUrl: "./repeatAttacksDialog.component.html",
  styleUrls: ["./repeatAttacksDialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule,
    NzButtonComponent,
    NzIconDirective,
    NzInputDirective,
    NzModalFooterDirective,
    NzWaveDirective,
    TranslatePipe,
    ɵNzTransitionPatchDirective,
  ],
})
export class RepeatAttacksDialogComponent implements AfterViewInit {
  readonly maxRuns = MAX_RUNS;
  readonly maxAttacks = MAX_ATTACKS;
  readonly subject = subjectOf(this.data.attacks);

  form: RepeatForm;
  /** The time between runs the dialog starts with was read from the plan. */
  fromPlan: boolean;
  /** Set by the first try to repeat, so a problem is shown only once there was one. */
  submitted = false;

  constructor(
    private dialogRef: NzModalRef<RepeatAttacksDialogComponent, RepeatAttacksResult>,
    @Inject(NZ_MODAL_DATA) public data: RepeatAttacksData
  ) {
    const start = startForm(data);
    this.form = start.form;
    this.fromPlan = start.fromPlan;
  }

  ngAfterViewInit(): void {
    this.focus("repeat-interval");
  }

  get problem(): RepeatProblem | null {
    return formProblem(this.form, this.data);
  }

  get sinceCheckpoint(): string | undefined {
    return sinceOf(this.form, this.data);
  }

  get preview(): RepeatPreview | null {
    return previewOf(this.form, this.data);
  }

  /** The suggestion is said only while the time between runs is still the one suggested. */
  onInterval(value: string): void {
    this.form.interval = value;
    this.fromPlan = false;
  }

  choose(kind: RepeatRule["kind"]): void {
    if (this.form.kind !== kind) {
      this.form.kind = kind;
      this.focus(kind === "at" ? "repeat-time" : "repeat-interval");
    }
  }

  repeat(): void {
    this.submitted = true;
    const rule = ruleOf(this.form);
    if (!rule || this.problem) {
      this.focus(this.form.kind === "at" ? "repeat-time" : "repeat-interval");
      return;
    }
    this.dialogRef.close(rule);
  }

  cancel(): void {
    this.dialogRef.destroy();
  }

  onEnter(event: Event): void {
    if ((event as KeyboardEvent).isComposing) {
      return;
    }
    event.preventDefault();
    this.repeat();
  }

  private focus(id: string): void {
    setTimeout(() => {
      const input = document.getElementById(id) as HTMLInputElement | null;
      input?.focus();
      input?.select();
    });
  }
}
