import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, ViewChild } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { TranslatePipe } from "@ngx-translate/core";
import { NZ_MODAL_DATA, NzModalFooterDirective, NzModalRef } from "ng-zorro-antd/modal";
import { NzAlertComponent } from "ng-zorro-antd/alert";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzInputDirective } from "ng-zorro-antd/input";

/** What the user is asked a reason for: the keys of the texts, and what is done with the reason. */
export interface ReasonDialogData {
  titleKey: string;
  /** What the title is about, such as the plan: shown under it as it is. */
  subject: string;
  labelKey: string;
  /** Who reads the reason. */
  noteKey: string;
  okKey: string;
  /** What the button does cannot be taken back. */
  danger?: boolean;
  maxLength: number;
  /** Sends the reason; the dialog stays open, with the reason, when it fails. */
  send(reason: string): Promise<void>;
  /** The key of the text that says why it failed. */
  failureKey(error: unknown): string;
}

/**
 * Asks for a reason in a few words: why a published plan is reported, or why a moderator removes
 * it. Closes with the reason once it was sent.
 */
@Component({
  selector: "reasonDialog",
  templateUrl: "./reasonDialog.component.html",
  styleUrls: ["./reasonDialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    FormsModule, TranslatePipe, NzModalFooterDirective, NzAlertComponent, NzButtonComponent, ɵNzTransitionPatchDirective, NzWaveDirective,
    NzInputDirective,
  ],
})
export class ReasonDialogComponent implements AfterViewInit {
  @ViewChild("reasonInput") reasonInput?: ElementRef<HTMLTextAreaElement>;
  reason = "";
  sending = false;
  /** Why the last try failed, as a text key. */
  failure: string | null = null;

  constructor(
    private dialogRef: NzModalRef<ReasonDialogComponent, string>,
    @Inject(NZ_MODAL_DATA) public data: ReasonDialogData,
    // the modal container is OnPush: the answer of the server does not redraw the dialog by itself
    private cdr: ChangeDetectorRef
  ) {}

  ngAfterViewInit(): void {
    // the modal is opened without autofocus: the cursor goes to the reason
    setTimeout(() => this.reasonInput?.nativeElement.focus());
  }

  get canSend(): boolean {
    const length = this.reason.trim().length;
    return !this.sending && length > 0 && length <= this.data.maxLength;
  }

  async send(): Promise<void> {
    if (!this.canSend) {
      return;
    }
    this.sending = true;
    this.failure = null;
    const reason = this.reason.trim();
    try {
      await this.data.send(reason);
      this.dialogRef.close(reason);
    } catch (error) {
      console.error(error);
      // the reason stays, to send again
      this.sending = false;
      this.failure = this.data.failureKey(error);
      this.cdr.markForCheck();
    }
  }

  cancel(): void {
    if (!this.sending) {
      this.dialogRef.destroy();
    }
  }
}
