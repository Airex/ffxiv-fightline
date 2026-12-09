import { ChangeDetectorRef } from "@angular/core";
import { UntypedFormBuilder } from "@angular/forms";
import { TranslateService } from "@ngx-translate/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { Subject } from "rxjs";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { UserService } from "../../services/UserService";
import { RegisterDialogComponent } from "./registerDialog.component";

// The ng-zorro modal container is OnPush: without a mark a later answer is not drawn until a click.
describe("RegisterDialogComponent", () => {
  let registered: Subject<boolean>;
  let created: Subject<unknown>;
  let login: Subject<unknown>;
  let cdr: { markForCheck: jest.Mock };
  let dialogRef: { destroy: jest.Mock };
  let users: { isUserNameRegistered: jest.Mock; createUser: jest.Mock };
  let auth: { login: jest.Mock };

  const open = () => new RegisterDialogComponent(
    new UntypedFormBuilder(),
    dialogRef as unknown as NzModalRef,
    users as unknown as UserService,
    auth as unknown as IAuthenticationService,
    { getCurrentLang: () => "cn" } as unknown as TranslateService,
    cdr as unknown as ChangeDetectorRef);

  /** A form that passes, with a name that is free. */
  const filled = () => {
    const dialog = open();
    dialog.form.setValue({ username: " someone ", password: "pw", repeatPassword: "pw", recaptcha: "ok" });
    jest.advanceTimersByTime(300);
    registered.next(false);
    return dialog;
  };

  beforeEach(() => {
    jest.useFakeTimers();
    registered = new Subject();
    created = new Subject();
    login = new Subject();
    cdr = { markForCheck: jest.fn() };
    dialogRef = { destroy: jest.fn() };
    users = { isUserNameRegistered: jest.fn(() => registered), createUser: jest.fn(() => created) };
    auth = { login: jest.fn(() => login) };
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("asks the captcha in the language of the site", () => {
    expect(open().captchaLanguage).toBe("zh-CN");
  });

  it("checks the name once the typing stops, and refuses a taken one", () => {
    const dialog = open();
    dialog.f.username.setValue("someone");
    expect(dialog.f.username.pending).toBe(true);

    jest.advanceTimersByTime(300);
    registered.next(true);

    expect(users.isUserNameRegistered).toHaveBeenCalledWith("someone");
    expect(dialog.f.username.hasError("taken")).toBe(true);
  });

  it("refuses the name of fights saved without an account", () => {
    const dialog = open();
    dialog.f.username.setValue("Anonymous");

    expect(dialog.f.username.hasError("reserved")).toBe(true);
  });

  it("wants the repeat to be the password", () => {
    const dialog = open();
    dialog.form.patchValue({ password: "secret", repeatPassword: "other" });
    expect(dialog.mismatch).toBe(false);

    dialog.f.repeatPassword.markAsTouched();

    expect(dialog.mismatch).toBe(true);
  });

  it("does not send a form with errors, and shows them", () => {
    const dialog = open();

    dialog.onRegisterClick();

    expect(users.createUser).not.toHaveBeenCalled();
    expect(dialog.shows("username")).toBe(true);
    expect(dialog.shows("recaptcha")).toBe(true);
  });

  it("makes the account under the trimmed name and signs in with it", () => {
    const dialog = filled();

    dialog.onRegisterClick();
    expect(users.createUser).toHaveBeenCalledWith("someone", "pw", "ok");
    created.next({ created: true });

    expect(auth.login).toHaveBeenCalledWith("someone", "pw");
    login.next(null);
    expect(dialogRef.destroy).toHaveBeenCalledWith({ username: "someone", signedIn: true });
  });

  it("closes, not signed in, when the sign-in after making the account fails", () => {
    const dialog = filled();

    dialog.onRegisterClick();
    created.next({ created: true });
    login.error(new Error("down"));

    expect(dialogRef.destroy).toHaveBeenCalledWith({ username: "someone", signedIn: false });
  });

  it("goes on once the name is checked when it is sent during the check", () => {
    const dialog = open();
    dialog.form.setValue({ username: "someone", password: "pw", repeatPassword: "pw", recaptcha: "ok" });

    dialog.onRegisterClick();
    dialog.onRegisterClick();
    expect(users.createUser).not.toHaveBeenCalled();

    jest.advanceTimersByTime(300);
    registered.next(false);

    expect(users.createUser).toHaveBeenCalledTimes(1);
  });

  it("stays open and asks the captcha again when the account cannot be made", () => {
    const dialog = filled();
    const resetCaptcha = jest.fn();
    dialog.captcha = { resetCaptcha } as never;
    cdr.markForCheck.mockClear();

    dialog.onRegisterClick();
    expect(dialog.loading).toBe(true);
    created.error(new Error("down"));

    expect(dialog.loading).toBe(false);
    expect(dialog.failure).toBe("dialog.register.failed");
    expect(dialog.f.recaptcha.value).toBe("");
    expect(resetCaptcha).toHaveBeenCalled();
    expect(dialogRef.destroy).not.toHaveBeenCalled();
    expect(cdr.markForCheck).toHaveBeenCalled();
  });
});
