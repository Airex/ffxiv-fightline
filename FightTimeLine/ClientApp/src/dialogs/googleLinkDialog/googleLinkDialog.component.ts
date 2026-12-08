import { AfterViewInit, Component, ElementRef, Inject, OnDestroy, ViewChild, ChangeDetectionStrategy } from "@angular/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { TranslateService } from "@ngx-translate/core";
import { first } from "rxjs/operators";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { GoogleIdentityService, googleErrorKey } from "../../services/GoogleIdentityService";

/**
 * Links a Google account to the account signed in, so that it can sign in with Google too.
 * The password keeps working.
 */
@Component({
    selector: "googleLinkDialog",
    templateUrl: "./googleLinkDialog.component.html",
    styleUrls: ["./googleLinkDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class GoogleLinkDialogComponent implements AfterViewInit, OnDestroy {
  @ViewChild("googleButton") googleButton: ElementRef<HTMLElement>;
  loading = false;
  unavailable = false;

  constructor(
    @Inject(authenticationServiceToken) public authenticationService: IAuthenticationService,
    private google: GoogleIdentityService,
    private notification: ScreenNotificationsService,
    private translate: TranslateService,
    public dialogRef: NzModalRef) {
  }

  ngAfterViewInit(): void {
    this.google
      .renderButton(this.googleButton.nativeElement, this.onGoogleCredential, {
        text: "continue_with",
        dark: localStorage.getItem("theme") === "dark",
        language: this.translate.getCurrentLang(),
      })
      .then((shown) => this.unavailable = !shown);
  }

  ngOnDestroy(): void {
    this.google.release(this.onGoogleCredential);
  }

  readonly onGoogleCredential = (credential: string): void => {
    this.loading = true;
    this.authenticationService.linkGoogle(credential)
      .pipe(first())
      .subscribe({
        next: () => {
          this.notification.success(this.translate.instant("google.linked"));
          this.dialogRef.destroy(true);
        },
        error: (error) => {
          this.notification.error(this.translate.instant(googleErrorKey(error)));
          this.loading = false;
        }
      });
  };

  onCancel() {
    this.dialogRef.destroy();
  }
}
