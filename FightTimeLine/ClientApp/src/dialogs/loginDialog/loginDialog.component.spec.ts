import { ChangeDetectorRef, ElementRef } from "@angular/core";
import { UntypedFormBuilder } from "@angular/forms";
import { TranslateService } from "@ngx-translate/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { Subject } from "rxjs";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { GoogleIdentityService } from "../../services/GoogleIdentityService";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { LoginDialogComponent } from "./loginDialog.component";

// The ng-zorro modal container is OnPush: without a mark a later answer is not drawn until a click.
describe("LoginDialogComponent", () => {
  let login: Subject<unknown>;
  let googleLogin: Subject<unknown>;
  let googleShown: { resolve: (shown: boolean) => void };
  let cdr: { markForCheck: jest.Mock };

  const open = () => {
    const dialog = new LoginDialogComponent(
      new UntypedFormBuilder(),
      { login: () => login, loginWithGoogle: () => googleLogin, logout: jest.fn() } as unknown as IAuthenticationService,
      { error: jest.fn() } as unknown as ScreenNotificationsService,
      {
        renderButton: () => new Promise<boolean>((resolve) => (googleShown = { resolve })),
        release: jest.fn(),
      } as unknown as GoogleIdentityService,
      { instant: (key: string) => key, getCurrentLang: () => "en" } as unknown as TranslateService,
      { destroy: jest.fn() } as unknown as NzModalRef,
      cdr as unknown as ChangeDetectorRef);
    dialog.googleButton = new ElementRef(document.createElement("div"));
    dialog.ngOnInit();
    dialog.ngAfterViewInit();
    return dialog;
  };

  beforeEach(() => {
    login = new Subject();
    googleLogin = new Subject();
    cdr = { markForCheck: jest.fn() };
  });

  it("marks the view when Google says whether its button is shown", async () => {
    const dialog = open();

    googleShown.resolve(true);
    await Promise.resolve();

    expect(dialog.googleAvailable).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it("marks the view when the sign-in fails", () => {
    const dialog = open();
    dialog.loginForm.setValue({ username: "someone", password: "pw" });

    dialog.onLoginClick();
    login.error(new Error("401"));

    expect(dialog.loading).toBe(false);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it("marks the view when Google hands a credential and when it is refused", () => {
    const dialog = open();

    dialog.onGoogleCredential("token");
    expect(dialog.loading).toBe(true);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);

    googleLogin.error(new Error("refused"));
    expect(dialog.loading).toBe(false);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(2);
  });
});
