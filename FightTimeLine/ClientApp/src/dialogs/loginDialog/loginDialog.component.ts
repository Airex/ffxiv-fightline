import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, OnDestroy, OnInit, ViewChild,
} from "@angular/core";
import { UntypedFormBuilder, UntypedFormGroup, Validators } from "@angular/forms";
import { NzModalRef } from "ng-zorro-antd/modal";
import { TranslateService } from "@ngx-translate/core";
import { first } from 'rxjs/operators';
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { GoogleIdentityService, googleErrorKey } from "../../services/GoogleIdentityService";

/** How the login dialog closed, for what opens next. */
export type LoginDialogResult = {
  signup?: boolean;
  /** The Google account has no account here: the credential, to make one with a name. */
  googleCredential?: string;
};

@Component({
    selector: "loginDialog",
    templateUrl: "./loginDialog.component.html",
    styleUrls: ["./loginDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    standalone: false
})
export class LoginDialogComponent implements OnInit, AfterViewInit, OnDestroy {
  loginForm: UntypedFormGroup;
  loading = false;
  submitted = false;
  returnUrl: string;
  googleAvailable = false;

  @ViewChild("googleButton") googleButton: ElementRef<HTMLElement>;

  constructor(
    private formBuilder: UntypedFormBuilder,
    @Inject(authenticationServiceToken) private authenticationService: IAuthenticationService,
    private notification: ScreenNotificationsService,
    private google: GoogleIdentityService,
    private translate: TranslateService,
    public dialogRef: NzModalRef<LoginDialogComponent, LoginDialogResult>,
    // The modal container of ng-zorro 22 is OnPush: what changes after an answer arrives
    // is drawn only once this view is marked.
    private cdr: ChangeDetectorRef) {
  }

  get f() { return this.loginForm.controls; }

  ngOnInit(): void {
    this.loginForm = this.formBuilder.group({
      username: ['', Validators.required],
      password: ['', Validators.required]
    });

    // reset login status
    this.authenticationService.logout();
  }

  ngAfterViewInit(): void {
    this.google
      .renderButton(this.googleButton.nativeElement, this.onGoogleCredential, {
        text: "signin_with",
        dark: localStorage.getItem("theme") === "dark",
        language: this.translate.getCurrentLang(),
      })
      .then((shown) => {
        this.googleAvailable = shown;
        this.cdr.markForCheck();
      });
  }

  ngOnDestroy(): void {
    this.google.release(this.onGoogleCredential);
  }

  onLoginClick() {
    this.submitted = true;

    // stop here if form is invalid
    if (this.loginForm.invalid) {

      Object.keys(this.loginForm.controls).forEach(it => {
        this.loginForm.controls[it].markAsTouched({ onlySelf: true });
      });
      return;
    }

    this.loading = true;
    this.authenticationService.login(this.f.username.value, this.f.password.value)
      .pipe(first())
      .subscribe(
        data => {
          this.dialogRef.destroy(data);
        },
        error => {
          this.notification.error("Invalid username or password");
          this.loading = false;
          this.cdr.markForCheck();
        });
  }

  /** An arrow function: the same handler is given to Google and released. */
  readonly onGoogleCredential = (credential: string): void => {
    this.loading = true;
    this.cdr.markForCheck();
    this.authenticationService.loginWithGoogle(credential)
      .pipe(first())
      .subscribe({
        next: (outcome) => {
          this.dialogRef.destroy(outcome === "registrationRequired" ? { googleCredential: credential } : {});
        },
        error: (error) => {
          this.notification.error(this.translate.instant(googleErrorKey(error)));
          this.loading = false;
          this.cdr.markForCheck();
        }
      });
  };

  onSignUp() {
    this.dialogRef.destroy({ signup: true });
    return false;
  }

  onNoClick() {
    this.dialogRef.destroy();
  }
}
