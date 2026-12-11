import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, ViewChild } from "@angular/core";
import { FormsModule } from "@angular/forms";
import { Router } from "@angular/router";
import { TranslatePipe, TranslateService } from "@ngx-translate/core";
import { NzModalFooterDirective, NzModalRef } from "ng-zorro-antd/modal";
import { NzInputDirective } from "ng-zorro-antd/input";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzAlertComponent } from "ng-zorro-antd/alert";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { first } from "rxjs/operators";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { confirmsDeletion } from "./deleteAccount.model";

/**
 * Deletes the account signed in, its plans and its boss templates (GDPR right to erasure).
 * The user types its name again; the button stays off until it matches.
 */
@Component({
  selector: "deleteAccountDialog",
  templateUrl: "./deleteAccountDialog.component.html",
  styleUrls: ["./deleteAccountDialog.component.css"],
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [FormsModule, NzInputDirective, NzButtonComponent, NzAlertComponent, NzModalFooterDirective, NzWaveDirective, ɵNzTransitionPatchDirective, TranslatePipe]
})
export class DeleteAccountDialogComponent implements AfterViewInit {
  @ViewChild("nameInput") nameInput?: ElementRef<HTMLInputElement>;
  typed = "";
  deleting = false;
  failed = false;
  readonly username: string;

  constructor(
    @Inject(authenticationServiceToken) private authenticationService: IAuthenticationService,
    private notification: ScreenNotificationsService,
    private translate: TranslateService,
    private router: Router,
    public dialogRef: NzModalRef,
    // the modal container of ng-zorro 22 is OnPush: an answer that arrives later is drawn once marked
    private cdr: ChangeDetectorRef) {
    this.username = authenticationService.username;
  }

  ngAfterViewInit(): void {
    // the modal is opened without autofocus: the cursor goes to the name
    setTimeout(() => this.nameInput?.nativeElement.focus());
  }

  get confirmed(): boolean {
    return confirmsDeletion(this.typed, this.username);
  }

  onDelete(): void {
    if (!this.confirmed || this.deleting) {
      return;
    }
    this.deleting = true;
    this.failed = false;
    this.authenticationService.deleteAccount(this.username)
      .pipe(first())
      .subscribe({
        next: () => {
          this.notification.success(this.translate.instant("dialog.deleteAccount.deleted"));
          this.dialogRef.destroy(true);
          // the plan open may be one that is gone now
          this.router.navigateByUrl("/");
        },
        error: () => {
          this.deleting = false;
          this.failed = true;
          this.cdr.markForCheck();
        }
      });
  }

  onCancel(): void {
    this.dialogRef.destroy(false);
  }
}
