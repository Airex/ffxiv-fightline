import {
  AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, ElementRef, Inject, OnDestroy, OnInit, ViewChild,
} from "@angular/core";
import { UntypedFormBuilder, UntypedFormGroup, Validators, FormsModule, ReactiveFormsModule } from "@angular/forms";
import { NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import { first } from "rxjs/operators";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { GoogleIdentityService, googleErrorKey } from "../../services/GoogleIdentityService";
import { loginFailureKey } from "./login.model";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzInputDirective, NzInputWrapperComponent, NzInputSuffixDirective } from "ng-zorro-antd/input";
import { NzAlertComponent } from "ng-zorro-antd/alert";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";

/** How the login dialog closed, for what opens next. */
export type LoginDialogResult = {
  signup?: boolean;
  /** The Google account has no account here: the credential, to make one with a name. */
  googleCredential?: string;
};

/**
 * Signs in with a name and password, or with Google. A failed sign-in keeps the dialog open
 * and says why in it.
 */
@Component({
    selector: "loginDialog",
    templateUrl: "./loginDialog.component.html",
    styleUrls: ["./loginDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, FormsModule, ReactiveFormsModule, NzSpaceCompactItemDirective, NzInputDirective, NzInputWrapperComponent, NzInputSuffixDirective, NzAlertComponent, NzButtonComponent, NzModalFooterDirective, NzWaveDirective, TranslatePipe]
})
export class LoginDialogComponent implements OnInit, AfterViewInit, OnDestroy {
  loginForm: UntypedFormGroup;
  loading = false;
  submitted = false;
  googleAvailable = false;
  showPassword = false;
  /** The key of the text that says why the last sign-in failed. */
  failure: string | null = null;

  @ViewChild("googleButton") googleButton: ElementRef<HTMLElement>;

  constructor(
    private formBuilder: UntypedFormBuilder,
    @Inject(authenticationServiceToken) private authenticationService: IAuthenticationService,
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
      username: ["", Validators.required],
      password: ["", Validators.required]
    });

    // reset login status
    this.authenticationService.logout();
  }

  ngAfterViewInit(): void {
    this.focus("login-username");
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

  /** Whether a field shows its error: once it was left, or after a try to sign in. */
  invalid(name: "username" | "password"): boolean {
    const control = this.f[name];
    return control.invalid && (control.touched || this.submitted);
  }

  onLoginClick(): void {
    if (this.loading) {
      return;
    }
    this.submitted = true;

    if (this.loginForm.invalid) {
      this.focus(this.f.username.invalid ? "login-username" : "login-password");
      return;
    }

    this.loading = true;
    this.failure = null;
    this.authenticationService.login(this.f.username.value, this.f.password.value)
      .pipe(first())
      .subscribe({
        next: (data) => this.dialogRef.destroy(data),
        error: (error) => {
          this.failure = loginFailureKey(error);
          this.loading = false;
          this.cdr.markForCheck();
          this.focus("login-password");
        }
      });
  }

  /** Enter in either field signs in. */
  onEnter(event: Event): void {
    if ((event as KeyboardEvent).isComposing) {
      return;
    }
    event.preventDefault();
    this.onLoginClick();
  }

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }

  /** An arrow function: the same handler is given to Google and released. */
  readonly onGoogleCredential = (credential: string): void => {
    this.loading = true;
    this.failure = null;
    this.cdr.markForCheck();
    this.authenticationService.loginWithGoogle(credential)
      .pipe(first())
      .subscribe({
        next: (outcome) => {
          this.dialogRef.destroy(outcome === "registrationRequired" ? { googleCredential: credential } : {});
        },
        error: (error) => {
          this.failure = googleErrorKey(error);
          this.loading = false;
          this.cdr.markForCheck();
        }
      });
  };

  onSignUp(): void {
    this.dialogRef.destroy({ signup: true });
  }

  onNoClick(): void {
    this.dialogRef.destroy();
  }

  private focus(id: string): void {
    setTimeout(() => {
      const input = document.getElementById(id) as HTMLInputElement | null;
      input?.focus();
      input?.select();
    });
  }
}
