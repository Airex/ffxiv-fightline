import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, ViewChild, DOCUMENT } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { NzModalFooterDirective, NzModalRef } from "ng-zorro-antd/modal";
import { NzInputDirective } from "ng-zorro-antd/input";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzAlertComponent } from "ng-zorro-antd/alert";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { FEEDBACK_LIMITS, FeedbackError, FeedbackFailure, FeedbackService } from "../../services/FeedbackService";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";

/**
 * Send feedback: a message to the site's Discord channel, with the address of the page it is sent
 * from, shown so the user sees all that goes. Closes with true once sent.
 */
@Component({
  selector: "feedbackDialog",
  templateUrl: "./feedbackDialog.component.html",
  styleUrls: ["./feedbackDialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, NzInputDirective, NzButtonComponent, NzAlertComponent, NzModalFooterDirective, NzWaveDirective, ɵNzTransitionPatchDirective, TranslatePipe]
})
export class FeedbackDialogComponent implements AfterViewInit {
  @ViewChild("textInput") textInput?: ElementRef<HTMLTextAreaElement>;
  readonly limits = FEEDBACK_LIMITS;
  /** The page the dialog was opened on: sent with the message. */
  readonly page: string;
  text = "";
  contact = "";
  sending = false;
  /** Why the last try was not sent; null before one, or when it was. */
  failure: FeedbackFailure | null = null;

  constructor(
    private feedback: FeedbackService,
    private notification: ScreenNotificationsService,
    private translate: TranslateService,
    public dialogRef: NzModalRef,
    // the modal container of ng-zorro 22 is OnPush: an answer that arrives later is drawn once marked
    private cdr: ChangeDetectorRef,
    @Inject(DOCUMENT) document: Document) {
    this.page = document.location?.href ?? "";
  }

  ngAfterViewInit(): void {
    // the modal is opened without autofocus: the cursor goes to the message
    setTimeout(() => this.textInput?.nativeElement.focus());
  }

  get canSend(): boolean {
    const text = this.text.trim();
    return !this.sending && text.length > 0 && text.length <= this.limits.text && this.contact.trim().length <= this.limits.contact;
  }

  onSend(): void {
    if (!this.canSend) {
      return;
    }
    this.sending = true;
    this.failure = null;
    this.feedback.send({
      text: this.text.trim(),
      contact: this.contact.trim() || undefined,
      page: this.page || undefined,
      language: this.translate.getCurrentLang() || undefined,
    }).then(
      () => {
        this.notification.success(this.translate.instant("dialog.feedback.sent"));
        this.dialogRef.destroy(true);
      },
      (error: unknown) => {
        // the text stays, to send again
        this.sending = false;
        this.failure = error instanceof FeedbackError ? error.reason : "failed";
        this.cdr.markForCheck();
      });
  }

  onCancel(): void {
    this.dialogRef.destroy(false);
  }
}
