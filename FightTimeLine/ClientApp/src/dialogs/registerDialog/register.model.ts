import { AbstractControl, ValidationErrors, ValidatorFn } from "@angular/forms";

/** The form has a password and its repeat that differ: set on the form, shown at the repeat. */
export const passwordsMatchValidator: ValidatorFn = (group: AbstractControl): ValidationErrors | null => {
  const password = group.get("password")?.value || "";
  const repeat = group.get("repeatPassword")?.value || "";
  return repeat && password !== repeat ? { mismatch: true } : null;
};

/** What the register dialog closes with: whether the new account is signed in. */
export interface RegisterDialogResult {
  username: string;
  signedIn: boolean;
}
