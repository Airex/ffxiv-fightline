import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, OnDestroy } from "@angular/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { NZ_MODAL_DATA, NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { Subscription } from "rxjs";
import { IFight } from "../../core/Models";
import { IFightService } from "../../services/fight/fight.service-interface";
import { fightServiceToken } from "../../services/fight/fight.service-provider";
import {
  IFightSaveDialogData, MAX_NAME_LENGTH, PlanContents, SaveFailure, SaveMode,
  contentsOfPlan, failureOf, nameProblem, saveMode, suggestPlanName,
} from "./fightSave.model";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzInputDirective } from "ng-zorro-antd/input";
import { FormsModule } from "@angular/forms";
import { NzAlertComponent } from "ng-zorro-antd/alert";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { TranslatePipe } from "@ngx-translate/core";

/**
 * Names the plan and saves it: over the stored one, or as a copy. It stays open while the
 * server saves, and after a failure, so the name is not lost; it closes with the saved fight.
 */
@Component({
    selector: "fightSaveDialog",
    templateUrl: "./fightSaveDialog.component.html",
    styleUrls: ["./fightSaveDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, NzSpaceCompactItemDirective, NzInputDirective, FormsModule, NzAlertComponent, NzModalFooterDirective, NzButtonComponent, NzWaveDirective, TranslatePipe]
})
export class FightSaveDialogComponent implements AfterViewInit, OnDestroy {
  readonly maxLength = MAX_NAME_LENGTH;
  readonly contents: PlanContents;
  mode: SaveMode;
  name: string;
  /** Set by the first Save, so a missing name is shown only once there was a try. */
  submitted = false;
  /** Which save is on its way: the stored plan, or a copy. */
  saving: "update" | "copy" | null = null;
  failure: SaveFailure | null = null;
  // cancelled or closed: a save that is still taking the fight is not sent
  private closed = false;
  private request: Subscription = null;

  constructor(
    public dialogRef: NzModalRef<FightSaveDialogComponent, IFight>,
    @Inject(NZ_MODAL_DATA) public data: IFightSaveDialogData,
    @Inject(fightServiceToken) private service: IFightService,
    // the modal container is OnPush: the answer of the server does not redraw the dialog by itself
    private cdr: ChangeDetectorRef
  ) {
    this.mode = data.published ? "other" : saveMode(data.fight, data.user);
    this.contents = contentsOfPlan(data.fight.data);
    this.name = suggestPlanName(data.fight, this.contents);
  }

  ngAfterViewInit(): void {
    this.focusName();
  }

  get problem() {
    return nameProblem(this.name);
  }

  /** After a failure the same save is tried again; a refused one turned the dialog to copies. */
  get primaryLabel(): string {
    if (this.failure && this.failure !== "notYours") {
      return marker("dialog.fightSave.retry");
    }
    return this.mode === "other" ? marker("dialog.fightSave.saveCopy") : marker("dialog.save");
  }

  /** Save updates the user's stored plan; a plan never saved or of another user becomes a new one. */
  save(): void {
    this.run(this.mode === "own" ? "update" : "copy");
  }

  saveCopy(): void {
    this.run("copy");
  }

  onEnter(event: Event): void {
    if ((event as KeyboardEvent).isComposing) {
      return;
    }
    event.preventDefault();
    this.save();
  }

  /** Not while the server saves: the save could still succeed. */
  cancel(): void {
    if (this.saving) {
      return;
    }
    this.closed = true;
    this.dialogRef.destroy();
  }

  ngOnDestroy(): void {
    this.closed = true;
    this.request?.unsubscribe();
    this.request = null;
  }

  private async run(kind: "update" | "copy"): Promise<void> {
    // a second click while the first save is on its way would save twice
    if (this.saving) {
      return;
    }
    this.submitted = true;
    if (this.problem) {
      this.focusName();
      return;
    }
    this.saving = kind;
    this.failure = null;

    try {
      const current = await this.data.current();
      if (this.closed) {
        return;
      }
      if (!current) {
        // the server does not have every change made here yet: a save would not tell
        // which commands it has in it, and loading it would execute some of them again
        this.fail("notStored");
        return;
      }
      const fight: IFight = {
        ...current,
        id: kind === "copy" ? "" : this.data.fight.id,
        name: this.name.trim(),
      };
      this.request = this.service.saveFight(fight).subscribe({
        next: (saved) => this.dialogRef.close(saved),
        error: (error) => this.fail(failureOf(error), error),
      });
    } catch (error) {
      this.fail(failureOf(error), error);
    }
  }

  private fail(failure: SaveFailure, error?: unknown): void {
    if (error) {
      console.error(error);
    }
    this.saving = null;
    this.failure = failure;
    // the server refused it as the plan of another user: from now on only a copy is offered
    if (failure === "notYours") {
      this.mode = "other";
    }
    this.cdr.markForCheck();
  }

  private focusName(): void {
    setTimeout(() => {
      const input = document.getElementById("fight-save-name") as HTMLInputElement | null;
      input?.focus();
      input?.select();
    });
  }
}
