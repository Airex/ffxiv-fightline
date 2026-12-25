import { HttpErrorResponse } from "@angular/common/http";
import { ChangeDetectorRef } from "@angular/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { Subject, throwError } from "rxjs";
import { IFight } from "../../core/Models";
import { IFightService } from "../../services/fight/fight.service-interface";
import { FightSaveDialogComponent } from "./fightSaveDialog.component";
import { IFightSaveDialogData } from "./fightSave.model";

describe("FightSaveDialogComponent", () => {
  let dialogRef: { close: jest.Mock; destroy: jest.Mock };
  let cdr: { markForCheck: jest.Mock };
  let saved: IFight[];
  let answer: Subject<IFight>;
  let service: { saveFight: jest.Mock };
  let current: { resolve: (fight: IFight | null) => void };

  const data = JSON.stringify({ boss: { name: "Ifrit", data: JSON.stringify({ attacks: [{}, {}] }) }, jobs: [{}], abilities: [{}, {}, {}] });
  const fight = { id: "f1", name: "Plan", userName: "me", data } as IFight;

  /** The fight is taken for saving when the test says so. */
  const open = (opened: Partial<IFight> = {}, user = "me", published = false) => {
    const input: IFightSaveDialogData = {
      fight: { ...fight, ...opened },
      current: () => new Promise<IFight | null>((resolve) => (current = { resolve })),
      user,
      ...(published ? { published } : {}),
    };
    return new FightSaveDialogComponent(
      dialogRef as unknown as NzModalRef<FightSaveDialogComponent, IFight>,
      input,
      service as unknown as IFightService,
      cdr as unknown as ChangeDetectorRef
    );
  };

  const settle = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    dialogRef = { close: jest.fn(), destroy: jest.fn() };
    cdr = { markForCheck: jest.fn() };
    saved = [];
    answer = new Subject<IFight>();
    service = {
      saveFight: jest.fn((it: IFight) => {
        saved.push(it);
        return answer;
      }),
    };
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it("starts with the plan's name and tells what is in it", () => {
    const dialog = open();

    expect(dialog.mode).toBe("own");
    expect(dialog.name).toBe("Plan");
    expect(dialog.contents).toEqual({ boss: "Ifrit", jobs: 1, attacks: 2, abilities: 3 });
  });

  // a save over it would go to the server as a change of the copy
  it("saves a published copy only as a plan of its own, for its owner too", async () => {
    const dialog = open({}, "me", true);
    expect(dialog.mode).toBe("other");

    dialog.save();
    current.resolve(fight);
    await settle();

    expect(saved[0].id).toBe("");
    expect(open().mode).toBe("own");
  });

  it("names a plan never saved after its boss", () => {
    const dialog = open({ id: "", name: "" });

    expect(dialog.mode).toBe("new");
    expect(dialog.name).toBe("Ifrit");
  });

  it("saves the fight as it is at the moment of saving, under the name typed", async () => {
    const dialog = open();
    dialog.name = "  Prog  ";

    dialog.save();
    current.resolve({ ...fight, data: "now" });
    await settle();
    answer.next({ ...fight, id: "f1" });

    expect(saved).toEqual([{ ...fight, data: "now", name: "Prog" }]);
    expect(dialogRef.close).toHaveBeenCalledWith({ ...fight, id: "f1" });
  });

  it("saves a copy under a new id", async () => {
    const dialog = open();

    dialog.saveCopy();
    current.resolve(fight);
    await settle();

    expect(saved[0].id).toBe("");
    expect(dialog.saving).toBe("copy");
  });

  it("saves a plan of another user only as a copy", async () => {
    const dialog = open({ userName: "someone" });
    expect(dialog.mode).toBe("other");

    dialog.save();
    current.resolve(fight);
    await settle();

    expect(saved[0].id).toBe("");
  });

  it("does not save without a name, and says so only after a try", () => {
    const dialog = open();
    dialog.name = "   ";
    expect(dialog.submitted).toBe(false);

    dialog.save();

    expect(dialog.submitted).toBe(true);
    expect(dialog.problem).toBe("required");
    expect(dialog.saving).toBeNull();
  });

  it("saves only once while a save is on its way", async () => {
    const dialog = open();

    dialog.save();
    dialog.save();
    dialog.saveCopy();
    current.resolve(fight);
    await settle();

    expect(service.saveFight).toHaveBeenCalledTimes(1);
  });

  it("does not save while changes made on the page are not stored, and says so", async () => {
    const dialog = open();

    dialog.save();
    current.resolve(null);
    await settle();

    expect(service.saveFight).not.toHaveBeenCalled();
    expect(dialog.failure).toBe("notStored");
    expect(dialog.saving).toBeNull();
    expect(dialog.primaryLabel).toBe("dialog.fightSave.retry");
    expect(cdr.markForCheck).toHaveBeenCalled();
    expect(dialogRef.close).not.toHaveBeenCalled();

    // it can be saved again a moment later
    dialog.save();
    expect(dialog.failure).toBeNull();
    current.resolve(fight);
    await settle();

    expect(saved.length).toBe(1);
  });

  it("is not cancelled while the server saves", async () => {
    const dialog = open();

    dialog.save();
    dialog.cancel();

    expect(dialogRef.destroy).not.toHaveBeenCalled();
  });

  it("does not save when it is closed otherwise while the fight is taken for saving", async () => {
    const dialog = open();

    dialog.save();
    dialog.ngOnDestroy();
    current.resolve(fight);
    await settle();

    expect(service.saveFight).not.toHaveBeenCalled();
  });

  it("stops waiting for the save when it is closed", async () => {
    const dialog = open();

    dialog.save();
    current.resolve(fight);
    await settle();
    expect(answer.observed).toBe(true);

    dialog.ngOnDestroy();

    expect(answer.observed).toBe(false);
    answer.next(fight);
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it("offers only a copy once the server says the plan is another user's", async () => {
    service.saveFight.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403, statusText: "Forbidden" })));
    const dialog = open();

    dialog.save();
    current.resolve(fight);
    await settle();

    expect(dialog.failure).toBe("notYours");
    expect(dialog.mode).toBe("other");
    expect(dialog.primaryLabel).toBe("dialog.fightSave.saveCopy");
  });

  it("keeps the dialog and the name when the save fails otherwise", async () => {
    service.saveFight.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500, statusText: "Server Error" })));
    const dialog = open();
    dialog.name = "Typed";

    dialog.save();
    current.resolve(fight);
    await settle();

    expect(dialog.failure).toBe("failed");
    expect(dialog.name).toBe("Typed");
    expect(dialog.mode).toBe("own");
    expect(dialogRef.close).not.toHaveBeenCalled();
    expect(dialogRef.destroy).not.toHaveBeenCalled();
  });

  it("can be cancelled once nothing is on its way", () => {
    const dialog = open();

    dialog.cancel();

    expect(dialogRef.destroy).toHaveBeenCalled();
  });
});
