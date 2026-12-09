import { ChangeDetectorRef } from "@angular/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { BossSaveDialogData } from "./bossSave.model";
import { BossSaveDialogComponent } from "./bossSaveDialog.component";

describe("BossSaveDialogComponent", () => {
  let dialogRef: { close: jest.Mock; destroy: jest.Mock };
  let cdr: { markForCheck: jest.Mock };
  let save: jest.Mock<Promise<void>, [string]>;

  const open = (data: Partial<BossSaveDialogData> = {}) =>
    new BossSaveDialogComponent(dialogRef as unknown as NzModalRef, {
      boss: "Black Cat",
      name: "Black Cat",
      existing: [],
      contents: { attacks: 12, phases: 2, last: "08:30" },
      save,
      ...data,
    }, cdr as unknown as ChangeDetectorRef);

  /** Lets the promise of the save settle. */
  const settle = () => new Promise((r) => setTimeout(r));

  beforeEach(() => {
    dialogRef = { close: jest.fn(), destroy: jest.fn() };
    cdr = { markForCheck: jest.fn() };
    save = jest.fn((_name: string) => Promise.resolve());
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("saves under the name typed and closes with it", async () => {
    const dialog = open();
    dialog.name = "  Clean kill ";

    await dialog.save();

    expect(save).toHaveBeenCalledWith("Clean kill");
    expect(dialogRef.close).toHaveBeenCalledWith("Clean kill");
  });

  it("does not save without a name", async () => {
    const dialog = open();
    dialog.name = " ";

    await dialog.save();

    expect(save).not.toHaveBeenCalled();
    expect(dialog.submitted).toBe(true);
    expect(dialog.problem).toBe("required");
  });

  // the dialog used to close before the server answered: a failure lost the name
  it("stays open with the name after a failed save, and saves again", async () => {
    save.mockRejectedValueOnce(new Error("offline"));
    const dialog = open();
    dialog.name = "Clean kill";

    await dialog.save();

    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(dialog.failed).toBe(true);
    expect(dialog.saving).toBe(false);
    expect(dialog.name).toBe("Clean kill");
    // the modal container is OnPush: the dialog redraws itself
    expect(cdr.markForCheck).toHaveBeenCalled();

    await dialog.save();

    expect(save).toHaveBeenCalledTimes(2);
    expect(dialog.failed).toBe(false);
    expect(dialogRef.close).toHaveBeenCalledWith("Clean kill");
  });

  it("saves once while the server is busy, and cannot be cancelled then", async () => {
    let answer!: () => void;
    save.mockReturnValue(new Promise<void>((r) => (answer = r)));
    const dialog = open();

    const first = dialog.save();
    dialog.save();
    dialog.cancel();

    expect(dialog.saving).toBe(true);
    expect(save).toHaveBeenCalledTimes(1);
    expect(dialogRef.destroy).not.toHaveBeenCalled();

    answer();
    await first;
    expect(dialogRef.close).toHaveBeenCalledWith("Black Cat");
  });

  it("warns when the user has a template of that name", () => {
    const dialog = open({ existing: ["Clean kill"] });

    expect(dialog.duplicate).toBeNull();
    dialog.name = "clean kill";
    expect(dialog.duplicate).toBe("Clean kill");
  });

  it("saves on Enter", async () => {
    const dialog = open();
    const event = new KeyboardEvent("keydown", { key: "Enter", cancelable: true });

    dialog.onEnter(event);
    await settle();

    expect(event.defaultPrevented).toBe(true);
    expect(dialogRef.close).toHaveBeenCalledWith("Black Cat");
  });

  it("cancels without saving", () => {
    open().cancel();

    expect(save).not.toHaveBeenCalled();
    expect(dialogRef.destroy).toHaveBeenCalled();
  });
});
