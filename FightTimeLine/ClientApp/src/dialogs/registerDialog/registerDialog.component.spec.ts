import { ChangeDetectorRef } from "@angular/core";
import { UntypedFormBuilder, UntypedFormControl } from "@angular/forms";
import { NzModalRef } from "ng-zorro-antd/modal";
import { Subject } from "rxjs";
import { UserService } from "../../services/UserService";
import { RegisterDialogComponent } from "./registerDialog.component";

// The ng-zorro modal container is OnPush: without a mark a later answer is not drawn until a click.
describe("RegisterDialogComponent", () => {
  let registered: Subject<boolean>;
  let created: Subject<unknown>;
  let cdr: { markForCheck: jest.Mock };

  const open = () => new RegisterDialogComponent(
    new UntypedFormBuilder(),
    { destroy: jest.fn() } as unknown as NzModalRef,
    { isUserNameRegistered: () => registered, createUser: () => created } as unknown as UserService,
    cdr as unknown as ChangeDetectorRef);

  beforeEach(() => {
    jest.useFakeTimers();
    registered = new Subject();
    created = new Subject();
    cdr = { markForCheck: jest.fn() };
  });

  afterEach(() => jest.useRealTimers());

  it("marks the view when the name check is answered", () => {
    const dialog = open();
    cdr.markForCheck.mockClear();

    dialog.isUserNameUnique(new UntypedFormControl("someone"));
    jest.runAllTimers();
    expect(dialog.checkingUser).toBe(true);

    registered.next(false);

    expect(dialog.checkingUser).toBe(false);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it("marks the view when the account cannot be made", () => {
    const dialog = open();
    dialog.form.setValue({ username: "someone", password: "pw", repeatPassword: "pw", recaptcha: "ok" });
    dialog.form.controls.username.setErrors(null);
    cdr.markForCheck.mockClear();

    dialog.onRegisterClick();
    expect(dialog.loading).toBe(true);
    created.error(new Error("down"));

    expect(dialog.loading).toBe(false);
    expect(cdr.markForCheck).toHaveBeenCalled();
  });
});
