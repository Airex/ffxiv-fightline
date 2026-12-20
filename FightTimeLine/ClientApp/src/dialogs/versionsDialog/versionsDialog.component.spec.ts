import { ChangeDetectorRef } from "@angular/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { IPlanVersion } from "../../core/PlanVersions";
import { VersionsApi, VersionsDialogData } from "./versions.model";
import { VersionsDialogComponent } from "./versionsDialog.component";

const v = (id: string, createDate: string, name = id): IPlanVersion => ({ id, name, automatic: false, createDate, userName: "Alice" });

describe("VersionsDialogComponent", () => {
  let dialogRef: { close: jest.Mock; destroy: jest.Mock };
  let cdr: { markForCheck: jest.Mock };
  let api: { [K in keyof VersionsApi]: jest.Mock };
  let confirmRemove: jest.Mock;
  const week1 = v("v1", "2026-12-01T10:00:00Z", "Week 1");
  const week2 = v("v2", "2026-12-08T10:00:00Z", "Week 2");

  const open = async (data: Partial<VersionsDialogData> = {}) => {
    const dialog = new VersionsDialogComponent(
      dialogRef as unknown as NzModalRef,
      { planName: "My plan", owner: "owner", api: api as unknown as VersionsApi, confirmRemove, ...data },
      cdr as unknown as ChangeDetectorRef
    );
    await settle();
    return dialog;
  };
  /** Lets the promises of the server settle. */
  const settle = () => new Promise((r) => setTimeout(r));

  beforeEach(() => {
    dialogRef = { close: jest.fn(), destroy: jest.fn() };
    cdr = { markForCheck: jest.fn() };
    api = {
      list: jest.fn(() => Promise.resolve([week1, week2])),
      create: jest.fn((name: string) => Promise.resolve(v("v3", "2026-12-15T10:00:00Z", name))),
      rename: jest.fn((id: string, name: string) => Promise.resolve({ ...week1, name })),
      remove: jest.fn(() => Promise.resolve()),
    };
    confirmRemove = jest.fn(() => Promise.resolve(true));
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  it("lists the versions newest first", async () => {
    const dialog = await open();
    expect(dialog.versions.map((x) => x.id)).toEqual(["v2", "v1"]);
    expect(dialog.loading).toBe(false);
  });

  it("keeps the plan under the name typed, and lists it first", async () => {
    const dialog = await open();
    dialog.name = "  Week 3 ";

    await dialog.save();

    expect(api.create).toHaveBeenCalledWith("Week 3");
    expect(dialog.versions[0].name).toBe("Week 3");
    expect(dialog.name).toBe("");
  });

  it("does not save without a name, nor for someone who is not the owner", async () => {
    const dialog = await open();
    dialog.name = " ";
    await dialog.save();
    expect(dialog.problem).toBe("nameRequired");

    const other = await open({ owner: "notOwner" });
    other.name = "Mine";
    await other.save();
    expect(api.create).not.toHaveBeenCalled();
    expect(other.ownerHint).toBe("versions.dialog.notOwner");
  });

  it("says the server's reason and stays open when a version is refused", async () => {
    api.create.mockRejectedValueOnce({ status: 409, error: { problem: "tooManyVersions" } });
    const dialog = await open();
    dialog.name = "One more";

    await dialog.save();

    expect(dialog.errorKey).toBe("versions.dialog.error.tooManyVersions");
    expect(dialog.name).toBe("One more");
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it("renames a version", async () => {
    const dialog = await open();
    dialog.startRename(week1);
    dialog.newName = "First week";

    await dialog.rename(week1);

    expect(api.rename).toHaveBeenCalledWith("v1", "First week");
    expect(dialog.versions.find((x) => x.id === "v1").name).toBe("First week");
    expect(dialog.renaming).toBeNull();
  });

  it("deletes a version only once the user said so", async () => {
    const dialog = await open();
    confirmRemove.mockResolvedValueOnce(false);
    await dialog.remove(week1);
    expect(api.remove).not.toHaveBeenCalled();

    await dialog.remove(week1);
    expect(confirmRemove).toHaveBeenCalledWith("Week 1");
    expect(api.remove).toHaveBeenCalledWith("v1");
    expect(dialog.versions.map((x) => x.id)).toEqual(["v2"]);
  });

  it("closes with what to do: compare with the plan, compare two, or restore", async () => {
    const dialog = await open();
    dialog.compare(week1);
    expect(dialogRef.close).toHaveBeenLastCalledWith({ action: "compare", version: week1 });

    dialog.togglePick(week2, true);
    expect(dialog.canCompareTwo).toBe(false);
    dialog.togglePick(week1, true);
    dialog.compareTwo();
    expect(dialogRef.close).toHaveBeenLastCalledWith({ action: "compareTwo", a: week1, b: week2 });

    dialog.restore(week2);
    expect(dialogRef.close).toHaveBeenLastCalledWith({ action: "restore", version: week2 });
  });

  it("says when the versions cannot be read, and reads them again", async () => {
    api.list.mockRejectedValueOnce(new Error("offline"));
    const dialog = await open();
    expect(dialog.loadFailed).toBe(true);

    await dialog.load();
    expect(dialog.loadFailed).toBe(false);
    expect(dialog.versions).toHaveLength(2);
  });
});
