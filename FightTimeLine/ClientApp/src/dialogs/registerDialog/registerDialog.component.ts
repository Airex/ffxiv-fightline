import { AfterViewInit, ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, ViewChild } from "@angular/core";
import { UntypedFormBuilder, UntypedFormGroup, Validators, FormsModule, ReactiveFormsModule } from "@angular/forms";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import { NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { ReCaptcha2Component, NgxCaptchaModule } from "ngx-captcha";
import { filter, first } from "rxjs/operators";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { googleLocale } from "../../services/GoogleIdentityService";
import { UserService } from "../../services/UserService";
import {
  MAX_USERNAME_LENGTH, reservedUsernameValidator, usernameAvailableValidator,
} from "../googleRegisterDialog/googleRegisterDialog.component";
import { RegisterDialogResult, passwordsMatchValidator } from "./register.model";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzInputWrapperComponent, NzInputDirective, NzInputSuffixDirective } from "ng-zorro-antd/input";
import { NzAlertComponent } from "ng-zorro-antd/alert";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";

/**
 * Makes an account with a name and a password, and signs in with it. A failure keeps the
 * dialog open; the captcha, which can be used once, is asked again then.
 */
@Component({
    selector: "registerDialog",
    templateUrl: "./registerDialog.component.html",
    styleUrls: ["./registerDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ɵNzTransitionPatchDirective, NzIconDirective, FormsModule, ReactiveFormsModule, NzSpaceCompactItemDirective, NzInputWrapperComponent, NzInputDirective, NzInputSuffixDirective, NgxCaptchaModule, NzAlertComponent, NzModalFooterDirective, NzButtonComponent, NzWaveDirective, TranslatePipe]
})
export class RegisterDialogComponent implements AfterViewInit {
  readonly maxLength = MAX_USERNAME_LENGTH;
  readonly siteKey = "6LfToGAUAAAAAKcp3joBgzcqJ3sK_s_WCltAL7Tn";
  readonly captchaLanguage: string | undefined;
  readonly captchaTheme: "dark" | "light";
  form: UntypedFormGroup;
  submitted = false;
  loading = false;
  showPassword = false;
  /** The key of the text that says why the last try failed. */
  failure: string | null = null;
  private waiting = false;

  @ViewChild(ReCaptcha2Component) captcha: ReCaptcha2Component;

  constructor(
    fb: UntypedFormBuilder,
    public dialogRef: NzModalRef<RegisterDialogComponent, RegisterDialogResult>,
    private userService: UserService,
    @Inject(authenticationServiceToken) private authenticationService: IAuthenticationService,
    translate: TranslateService,
    // The modal container of ng-zorro 22 is OnPush: what changes after an answer arrives
    // is drawn only once this view is marked.
    private cdr: ChangeDetectorRef) {
    this.captchaLanguage = googleLocale(translate.getCurrentLang());
    this.captchaTheme = localStorage.getItem("theme") === "dark" ? "dark" : "light";
    this.form = fb.group({
      username: [
        "",
        [Validators.required, Validators.maxLength(MAX_USERNAME_LENGTH), reservedUsernameValidator],
        usernameAvailableValidator((name) => userService.isUserNameRegistered(name))
      ],
      password: ["", Validators.required],
      repeatPassword: ["", Validators.required],
      recaptcha: ["", Validators.required],
    }, { validators: passwordsMatchValidator });
  }

  get f() { return this.form.controls; }

  ngAfterViewInit(): void {
    setTimeout(() => document.getElementById("register-username")?.focus());
  }

  /** Whether a field shows its error: once it was left, or after a try. */
  shows(name: string): boolean {
    const control = this.f[name];
    return control.invalid && (control.touched || this.submitted);
  }

  get mismatch(): boolean {
    return this.form.hasError("mismatch") && (this.f.repeatPassword.touched || this.submitted);
  }

  togglePassword(): void {
    this.showPassword = !this.showPassword;
  }

  onEnter(event: Event): void {
    if ((event as KeyboardEvent).isComposing) {
      return;
    }
    event.preventDefault();
    this.onRegisterClick();
  }

  onRegisterClick(): void {
    if (this.loading) {
      return;
    }
    this.submitted = true;
    if (this.form.pending) {
      // the name is being checked: go on once it is
      if (!this.waiting) {
        this.waiting = true;
        this.form.statusChanges.pipe(filter((status) => status !== "PENDING"), first()).subscribe(() => {
          this.waiting = false;
          this.onRegisterClick();
          this.cdr.markForCheck();
        });
      }
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.loading = true;
    this.failure = null;
    const username = (this.f.username.value as string).trim();
    const password = this.f.password.value as string;
    this.userService.createUser(username, password, this.f.recaptcha.value)
      .pipe(first())
      .subscribe({
        next: () => this.signIn(username, password),
        error: (error) => {
          console.error(error);
          this.loading = false;
          // a captcha answer is good for one try
          this.f.recaptcha.reset("");
          this.captcha?.resetCaptcha();
          this.failure = marker("dialog.register.failed");
          this.cdr.markForCheck();
        }
      });
  }

  /** The account is made: a failed sign-in closes too, and the login dialog is opened after. */
  private signIn(username: string, password: string): void {
    this.authenticationService.login(username, password)
      .pipe(first())
      .subscribe({
        next: () => this.dialogRef.destroy({ username, signedIn: true }),
        error: (error) => {
          console.error(error);
          this.dialogRef.destroy({ username, signedIn: false });
        }
      });
  }

  onNoClick(): void {
    this.dialogRef.destroy();
  }
}
