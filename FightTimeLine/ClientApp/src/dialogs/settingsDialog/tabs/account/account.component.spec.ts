import { IAuthenticationService } from "../../../../services/authentication/authentication.service-interface";
import { DialogService } from "../../../../services/DialogService";
import { SettingsDialogAccountTabComponent } from "./account.component";

describe("SettingsDialogAccountTabComponent", () => {
  const open = (deleted: boolean | undefined) => {
    const dialogs = { openDeleteAccount: jest.fn(() => Promise.resolve(deleted)) };
    const tab = new SettingsDialogAccountTabComponent(
      { username: "Alice" } as IAuthenticationService,
      dialogs as unknown as DialogService);
    const emitted = jest.fn();
    tab.deleted.subscribe(emitted);
    return { tab, dialogs, emitted };
  };

  it("shows the account signed in", () => {
    expect(open(false).tab.username).toBe("Alice");
  });

  it("asks in the delete dialog, and tells the settings when the account is gone", async () => {
    const { tab, dialogs, emitted } = open(true);

    await tab.deleteAccount();

    expect(dialogs.openDeleteAccount).toHaveBeenCalledTimes(1);
    expect(emitted).toHaveBeenCalledTimes(1);
  });

  it("stays when the delete dialog is cancelled", async () => {
    const { tab, emitted } = open(false);

    await tab.deleteAccount();

    expect(emitted).not.toHaveBeenCalled();
  });
});
