import { ChangeDetectorRef, ElementRef } from "@angular/core";
import { UntypedFormBuilder } from "@angular/forms";
import { TranslateService } from "@ngx-translate/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { Subject } from "rxjs";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { GoogleIdentityService } from "../../services/GoogleIdentityService";
import { LoginDialogComponent } from "./loginDialog.component";

// The ng-zorro modal container is OnPush: without a mark a later answer is not drawn until a click.
describe("LoginDialogComponent", () => {
  let login: Subject<unknown>;
  let googleLogin: Subject<unknown>;
  let googleShown: { resolve: (shown: boolean) => void };
  let cdr: { markForCheck: jest.Mock };
  let dialogRef: { destroy: jest.Mock };
  let auth: { login: jest.Mock; loginWithGoogle: jest.Mock; logout: jest.Mock };

  const open = () => {
    const dialog = new LoginDialogComponent(
      new UntypedFormBuilder(),
      auth as unknown as IAuthenticationService,
      {
        renderButton: () => new Promise<boolean>((resolve) => (googleShown = { resolve })),
        release: jest.fn(),
      } as unknown as GoogleIdentityService,
      { instant: (key: string) => key, getCurrentLang: () => "en" } as unknown as TranslateService,
      dialogRef as unknown as NzModalRef,
      cdr as unknown as ChangeDetectorRef);
    dialog.googleButton = new ElementRef(document.createElement("div"));
    dialog.ngOnInit();
    dialog.ngAfterViewInit();
    return dialog;
  };

  const enter = () => ({ preventDefault: jest.fn(), isComposing: false }) as unknown as Event;

  beforeEach(() => {
    login = new Subject();
    googleLogin = new Subject();
    cdr = { markForCheck: jest.fn() };
    dialogRef = { destroy: jest.fn() };
    auth = { login: jest.fn(() => login), loginWithGoogle: jest.fn(() => googleLogin), logout: jest.fn() };
  });

  it("marks the view when Google says whether its button is shown", async () => {
    const dialog = open();

    googleShown.resolve(true);
    await Promise.resolve();

    expect(dialog.googleAvailable).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it("shows the errors of the fields only after a try", () => {
    const dialog = open();
    expect(dialog.invalid("username")).toBe(false);

    dialog.onLoginClick();

    expect(dialog.invalid("username")).toBe(true);
    expect(dialog.invalid("password")).toBe(true);
    expect(auth.login).not.toHaveBeenCalled();
  });

  it("signs in on Enter, once while the answer is on its way", () => {
    const dialog = open();
    dialog.loginForm.setValue({ username: "someone", password: "pw" });

    dialog.onEnter(enter());
    dialog.onEnter(enter());

    expect(auth.login).toHaveBeenCalledTimes(1);
    expect(auth.login).toHaveBeenCalledWith("someone", "pw");

    login.next(null);
    expect(dialogRef.destroy).toHaveBeenCalled();
  });

  it("says in the dialog that the name or password is wrong", () => {
    const dialog = open();
    dialog.loginForm.setValue({ username: "someone", password: "pw" });

    dialog.onLoginClick();
    login.error({ status: 401 });

    expect(dialog.loading).toBe(false);
    expect(dialog.failure).toBe("dialog.login.invalid");
    expect(dialogRef.destroy).not.toHaveBeenCalled();
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it("clears the failure on the next try", () => {
    const dialog = open();
    dialog.loginForm.setValue({ username: "someone", password: "pw" });
    dialog.onLoginClick();
    login.error({ status: 0 });
    expect(dialog.failure).toBe("dialog.login.failed");

    login = new Subject();
    dialog.onLoginClick();

    expect(dialog.failure).toBeNull();
  });

  it("marks the view when Google hands a credential and when it is refused", () => {
    const dialog = open();

    dialog.onGoogleCredential("token");
    expect(dialog.loading).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);

    googleLogin.error(new Error("refused"));
    expect(dialog.loading).toBe(false);
    expect(dialog.failure).toMatch(/^google\.error\./);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(2);
  });

  it("asks for a name when the Google account has no account here", () => {
    const dialog = open();

    dialog.onGoogleCredential("token");
    googleLogin.next("registrationRequired");

    expect(dialogRef.destroy).toHaveBeenCalledWith({ googleCredential: "token" });
  });

  it("shows and hides the password", () => {
    const dialog = open();

    dialog.togglePassword();
    expect(dialog.showPassword).toBe(true);
    dialog.togglePassword();
    expect(dialog.showPassword).toBe(false);
  });
});
