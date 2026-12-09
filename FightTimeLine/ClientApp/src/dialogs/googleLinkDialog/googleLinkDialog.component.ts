import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, OnDestroy, ViewChild } from "@angular/core";
import { NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import { first } from "rxjs/operators";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { GoogleIdentityService, googleErrorKey } from "../../services/GoogleIdentityService";
import { NzSpinComponent } from "ng-zorro-antd/spin";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";

/**
 * Links a Google account to the account signed in, so that it can sign in with Google too.
 * The password keeps working.
 */
@Component({
    selector: "googleLinkDialog",
    templateUrl: "./googleLinkDialog.component.html",
    styleUrls: ["./googleLinkDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [NzSpinComponent, NzModalFooterDirective, NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, ɵNzTransitionPatchDirective, TranslatePipe]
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
    public dialogRef: NzModalRef,
    // The modal container of ng-zorro 22 is OnPush: what changes after an answer arrives
    // is drawn only once this view is marked.
    private cdr: ChangeDetectorRef) {
  }

  ngAfterViewInit(): void {
    this.google
      .renderButton(this.googleButton.nativeElement, this.onGoogleCredential, {
        text: "continue_with",
        dark: localStorage.getItem("theme") === "dark",
        language: this.translate.getCurrentLang(),
      })
      .then((shown) => {
        this.unavailable = !shown;
        this.cdr.markForCheck();
      });
  }

  ngOnDestroy(): void {
    this.google.release(this.onGoogleCredential);
  }

  readonly onGoogleCredential = (credential: string): void => {
    this.loading = true;
    this.cdr.markForCheck();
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
          this.cdr.markForCheck();
        }
      });
  };

  onCancel() {
    this.dialogRef.destroy();
  }
}
