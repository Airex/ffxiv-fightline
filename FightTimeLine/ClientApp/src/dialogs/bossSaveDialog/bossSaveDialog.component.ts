import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject } from "@angular/core";
import { NZ_MODAL_DATA, NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { BossSaveDialogData, MAX_NAME_LENGTH, nameProblem, sameNameAs } from "./bossSave.model";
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
 * Names a new boss template and saves it. It stays open while the server saves, and after a
 * failure, so the name is not lost; it closes with the name once the template is saved.
 */
@Component({
    selector: "bossSaveDialog",
    templateUrl: "./bossSaveDialog.component.html",
    styleUrls: ["./bossSaveDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, NzSpaceCompactItemDirective, NzInputDirective, FormsModule, NzAlertComponent, NzModalFooterDirective, NzButtonComponent, NzWaveDirective, TranslatePipe]
})
export class BossSaveDialogComponent implements AfterViewInit {
  readonly maxLength = MAX_NAME_LENGTH;
  name: string;
  /** Set by the first Save, so a missing name is shown only once there was a try. */
  submitted = false;
  saving = false;
  failed = false;

  constructor(
    private dialogRef: NzModalRef<BossSaveDialogComponent, string>,
    @Inject(NZ_MODAL_DATA) public data: BossSaveDialogData,
    // the modal container is OnPush: the answer of the server does not redraw the dialog by itself
    private cdr: ChangeDetectorRef
  ) {
    this.name = data.name;
  }

  /** The suggested name is selected, so typing replaces it. */
  ngAfterViewInit(): void {
    this.focusName();
  }

  get problem() {
    return nameProblem(this.name);
  }

  /** The user's template that already has the name: saving makes another one. */
  get duplicate(): string | null {
    return sameNameAs(this.name, this.data.existing);
  }

  async save(): Promise<void> {
    if (this.saving) {
      return;
    }
    this.submitted = true;
    if (this.problem) {
      this.focusName();
      return;
    }
    const name = this.name.trim();
    this.saving = true;
    this.failed = false;
    try {
      await this.data.save(name);
      this.dialogRef.close(name);
    } catch (e) {
      console.error(e);
      this.failed = true;
      this.focusName();
    } finally {
      this.saving = false;
      this.cdr.markForCheck();
    }
  }

  /** Cancel goes back to the templates; not while the server saves, which could still succeed. */
  cancel(): void {
    if (!this.saving) {
      this.dialogRef.destroy();
    }
  }

  onEnter(event: Event): void {
    if ((event as KeyboardEvent).isComposing) {
      return;
    }
    event.preventDefault();
    this.save();
  }

  hideImage(event: Event): void {
    (event.target as HTMLElement).style.visibility = "hidden";
  }

  private focusName(): void {
    setTimeout(() => {
      const input = document.getElementById("boss-save-name") as HTMLInputElement | null;
      input?.focus();
      input?.select();
    });
  }
}
