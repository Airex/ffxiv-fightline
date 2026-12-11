import { ChangeDetectorRef } from "@angular/core";
import { Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { Subject } from "rxjs";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { confirmsDeletion } from "./deleteAccount.model";
import { DeleteAccountDialogComponent } from "./deleteAccountDialog.component";

describe("confirmsDeletion", () => {
  it("needs the name exactly, spaces around it forgiven", () => {
    expect(confirmsDeletion("Alice", "Alice")).toBe(true);
    expect(confirmsDeletion("  Alice ", "Alice")).toBe(true);
    expect(confirmsDeletion("alice", "Alice")).toBe(false);
    expect(confirmsDeletion("Alic", "Alice")).toBe(false);
    expect(confirmsDeletion("", "Alice")).toBe(false);
    expect(confirmsDeletion(null, "Alice")).toBe(false);
  });

  it("never confirms without an account", () => {
    expect(confirmsDeletion("", "")).toBe(false);
    expect(confirmsDeletion(undefined, undefined)).toBe(false);
  });
});

// The ng-zorro modal container is OnPush: without a mark a later answer is not drawn until a click.
describe("DeleteAccountDialogComponent", () => {
  let answer: Subject<void>;
  let deleteAccount: jest.Mock;
  let ref: { destroy: jest.Mock };
  let router: { navigateByUrl: jest.Mock };
  let notification: { success: jest.Mock };
  let cdr: { markForCheck: jest.Mock };

  const open = () => new DeleteAccountDialogComponent(
    { username: "Alice", deleteAccount } as unknown as IAuthenticationService,
    notification as unknown as ScreenNotificationsService,
    { instant: (key: string) => key } as unknown as TranslateService,
    router as unknown as Router,
    ref as unknown as NzModalRef,
    cdr as unknown as ChangeDetectorRef);

  beforeEach(() => {
    answer = new Subject<void>();
    deleteAccount = jest.fn(() => answer);
    ref = { destroy: jest.fn() };
    router = { navigateByUrl: jest.fn() };
    notification = { success: jest.fn() };
    cdr = { markForCheck: jest.fn() };
  });

  it("deletes nothing until the name is typed", () => {
    const dialog = open();

    dialog.typed = "alice";
    dialog.onDelete();

    expect(dialog.confirmed).toBe(false);
    expect(deleteAccount).not.toHaveBeenCalled();
  });

  it("sends the account's own name, then closes and goes home", () => {
    const dialog = open();
    dialog.typed = " Alice ";

    dialog.onDelete();
    expect(deleteAccount).toHaveBeenCalledWith("Alice");
    expect(dialog.deleting).toBe(true);
    dialog.onDelete();
    expect(deleteAccount).toHaveBeenCalledTimes(1);

    answer.next();
    expect(notification.success).toHaveBeenCalledWith("dialog.deleteAccount.deleted");
    expect(ref.destroy).toHaveBeenCalledWith(true);
    expect(router.navigateByUrl).toHaveBeenCalledWith("/");
  });

  it("stays open and says so when the server refuses, and marks the view", () => {
    const dialog = open();
    dialog.typed = "Alice";

    dialog.onDelete();
    answer.error(new Error("401"));

    expect(dialog.failed).toBe(true);
    expect(dialog.deleting).toBe(false);
    expect(ref.destroy).not.toHaveBeenCalled();
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it("closes without deleting on Cancel", () => {
    open().onCancel();

    expect(ref.destroy).toHaveBeenCalledWith(false);
    expect(deleteAccount).not.toHaveBeenCalled();
  });
});
