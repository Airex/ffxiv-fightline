import { UntypedFormControl, UntypedFormGroup } from "@angular/forms";
import { passwordsMatchValidator } from "./register.model";

describe("passwordsMatchValidator", () => {
  const form = (password: string, repeatPassword: string) =>
    new UntypedFormGroup({
      password: new UntypedFormControl(password),
      repeatPassword: new UntypedFormControl(repeatPassword),
    });

  it("passes when the repeat is the password", () => {
    expect(passwordsMatchValidator(form("secret", "secret"))).toBeNull();
  });

  it("fails when the repeat differs", () => {
    expect(passwordsMatchValidator(form("secret", "secrte"))).toEqual({ mismatch: true });
  });

  it("waits for the repeat before it compares", () => {
    expect(passwordsMatchValidator(form("secret", ""))).toBeNull();
  });
});
