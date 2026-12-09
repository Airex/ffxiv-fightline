import { ChangeDetectionStrategy, ChangeDetectorRef, Component, Inject, inject } from "@angular/core";
import { AbstractControl, AsyncValidatorFn, UntypedFormBuilder, UntypedFormGroup, ValidationErrors, ValidatorFn, Validators, FormsModule, ReactiveFormsModule } from "@angular/forms";
import { NZ_MODAL_DATA, NzModalRef, NzModalFooterDirective } from "ng-zorro-antd/modal";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import { Observable, of, timer } from "rxjs";
import { catchError, first, map, switchMap } from "rxjs/operators";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { UserService } from "../../services/UserService";
import { googleErrorCode, googleErrorKey } from "../../services/GoogleIdentityService";
import { NzFormDirective, NzFormItemComponent, NzFormControlComponent } from "ng-zorro-antd/form";
import { NzRowDirective, NzColDirective } from "ng-zorro-antd/grid";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzInputDirective } from "ng-zorro-antd/input";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";

export interface IGoogleRegisterDialogData {
  /** The ID token of the Google account to make an account for. */
  credential: string;
}

/** The longest name the server takes. */
export const MAX_USERNAME_LENGTH = 64;

/** "anonymous" is the name of fights saved without an account. */
export const reservedUsernameValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null =>
  typeof control.value === "string" && control.value.trim().toLowerCase() === "anonymous" ? { reserved: true } : null;

/** A name taken by another account; a name that cannot be checked is left to the server. */
export function usernameAvailableValidator(isTaken: (name: string) => Observable<unknown>): AsyncValidatorFn {
  return (control: AbstractControl): Observable<ValidationErrors | null> => {
    const name = typeof control.value === "string" ? control.value.trim() : "";
    if (!name) {
      return of(null);
    }
    // the check waits for the typing to stop: a new value cancels the one before
    return timer(300).pipe(
      switchMap(() => isTaken(name)),
      map((taken) => (taken ? { taken: true } : null)),
      catchError(() => of(null)),
      first());
  };
}

/**
 * The first sign-in with a Google account that has no account here: the user chooses the
 * name others see on their fights. Google's own name or email are not used for it.
 */
@Component({
    selector: "googleRegisterDialog",
    templateUrl: "./googleRegisterDialog.component.html",
    styleUrls: ["./googleRegisterDialog.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [FormsModule, NzFormDirective, ReactiveFormsModule, NzRowDirective, NzFormItemComponent, NzColDirective, NzFormControlComponent, NzSpaceCompactItemDirective, NzInputDirective, NzModalFooterDirective, NzButtonComponent, NzWaveDirective, ɵNzTransitionPatchDirective, TranslatePipe]
})
export class GoogleRegisterDialogComponent {
  readonly data: IGoogleRegisterDialogData = inject(NZ_MODAL_DATA);
  readonly maxLength = MAX_USERNAME_LENGTH;
  form: UntypedFormGroup;
  loading = false;

  constructor(
    fb: UntypedFormBuilder,
    userService: UserService,
    @Inject(authenticationServiceToken) private authenticationService: IAuthenticationService,
    private notification: ScreenNotificationsService,
    private translate: TranslateService,
    public dialogRef: NzModalRef,
    // The modal container of ng-zorro 22 is OnPush: what changes after an answer arrives
    // is drawn only once this view is marked.
    private cdr: ChangeDetectorRef) {
    this.form = fb.group({
      username: [
        "",
        [Validators.required, Validators.maxLength(MAX_USERNAME_LENGTH), reservedUsernameValidator],
        usernameAvailableValidator((name) => userService.isUserNameRegistered(name))
      ],
    });
  }

  get username() { return this.form.controls.username; }

  onCreate() {
    if (this.form.invalid || this.form.pending) {
      this.username.markAsDirty();
      this.username.updateValueAndValidity();
      return;
    }

    this.loading = true;
    this.authenticationService.registerWithGoogle(this.data.credential, this.username.value.trim())
      .pipe(first())
      .subscribe({
        next: () => this.dialogRef.destroy(true),
        error: (error) => {
          this.loading = false;
          this.cdr.markForCheck();
          const code = googleErrorCode(error);
          if (code === "usernameTaken") {
            this.username.setErrors({ taken: true });
          } else if (code === "invalidUsername") {
            this.username.setErrors({ reserved: true });
          } else {
            // the credential has expired, or the account was made meanwhile: sign in again
            this.notification.error(this.translate.instant(googleErrorKey(error)));
            this.dialogRef.destroy();
          }
        }
      });
  }

  onCancel() {
    this.dialogRef.destroy();
  }
}
