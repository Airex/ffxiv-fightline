import { HttpErrorResponse } from "@angular/common/http";
import { ChangeDetectorRef, Injector, runInInjectionContext } from "@angular/core";
import { UntypedFormBuilder } from "@angular/forms";
import { TranslateService } from "@ngx-translate/core";
import { NZ_MODAL_DATA, NzModalRef } from "ng-zorro-antd/modal";
import { of, Subject } from "rxjs";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { UserService } from "../../services/UserService";
import { GoogleRegisterDialogComponent } from "./googleRegisterDialog.component";

// The ng-zorro modal container is OnPush: without a mark a later answer is not drawn until a click.
describe("GoogleRegisterDialogComponent", () => {
  let register: Subject<unknown>;
  let cdr: { markForCheck: jest.Mock };

  const open = () => {
    const injector = Injector.create({ providers: [{ provide: NZ_MODAL_DATA, useValue: { credential: "token" } }] });
    return runInInjectionContext(injector, () => new GoogleRegisterDialogComponent(
      new UntypedFormBuilder(),
      { isUserNameRegistered: () => of(false) } as unknown as UserService,
      { registerWithGoogle: () => register } as unknown as IAuthenticationService,
      { error: jest.fn() } as unknown as ScreenNotificationsService,
      { instant: (key: string) => key } as unknown as TranslateService,
      { destroy: jest.fn() } as unknown as NzModalRef,
      cdr as unknown as ChangeDetectorRef));
  };

  beforeEach(() => {
    jest.useFakeTimers();
    register = new Subject();
    cdr = { markForCheck: jest.fn() };
  });

  afterEach(() => jest.useRealTimers());

  it("marks the view when the name is refused", () => {
    const dialog = open();
    dialog.username.setValue("someone");
    jest.advanceTimersByTime(300);
    expect(dialog.form.valid).toBe(true);

    dialog.onCreate();
    expect(dialog.loading).toBe(true);
    register.error(new HttpErrorResponse({ status: 409, error: { error: "usernameTaken" } }));

    expect(dialog.loading).toBe(false);
    expect(dialog.username.errors).toEqual({ taken: true });
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });
});
