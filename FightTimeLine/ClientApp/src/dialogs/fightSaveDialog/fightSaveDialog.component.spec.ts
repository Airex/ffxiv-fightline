import { HttpErrorResponse } from "@angular/common/http";
import { Injector, runInInjectionContext } from "@angular/core";
import { UntypedFormBuilder } from "@angular/forms";
import { NZ_MODAL_DATA, NzModalRef } from "ng-zorro-antd/modal";
import { Subject, throwError } from "rxjs";
import { IFight } from "../../core/Models";
import { FightSaveDialogComponent, IFightSaveDialogData, fightForSave } from "./fightSaveDialog.component";

describe("FightSaveDialogComponent", () => {
  let dialogRef: { close: jest.Mock; destroy: jest.Mock };
  let notification: { error: jest.Mock };
  let saved: IFight[];
  let answer: Subject<IFight>;
  let service: { saveFight: jest.Mock };
  let current: { resolve: (fight: IFight | null) => void };

  const fight = { id: "f1", name: "Plan", data: "{}" } as IFight;

  /** The fight is taken for saving when the test says so. */
  const open = () => {
    const data: IFightSaveDialogData = {
      fight,
      current: () => new Promise<IFight | null>((resolve) => (current = { resolve })),
    };
    const injector = Injector.create({ providers: [{ provide: NZ_MODAL_DATA, useValue: data }] });
    return runInInjectionContext(injector, () =>
      new FightSaveDialogComponent(
        new UntypedFormBuilder(),
        notification as any,
        dialogRef as unknown as NzModalRef,
        service as any,
        { instant: (key: string) => key } as any
      )
    );
  };

  const settle = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    dialogRef = { close: jest.fn(), destroy: jest.fn() };
    notification = { error: jest.fn() };
    saved = [];
    answer = new Subject<IFight>();
    service = {
      saveFight: jest.fn((it: IFight) => {
        saved.push(it);
        return answer;
      }),
    };
  });

  it("saves the fight as it is at the moment of saving", async () => {
    const dialog = open();

    dialog.onSaveClick();
    current.resolve({ ...fight, data: "now" });
    await settle();
    answer.next({ ...fight, id: "f1" });

    expect(saved).toEqual([{ ...fight, data: "now" }]);
    expect(dialogRef.close).toHaveBeenCalledWith({ ...fight, id: "f1" });
  });

  it("does not save while changes made on the page are not stored, and says so", async () => {
    const dialog = open();

    dialog.onSaveClick();
    current.resolve(null);
    await settle();

    expect(service.saveFight).not.toHaveBeenCalled();
    expect(notification.error).toHaveBeenCalledWith("dialog.fightSave.notStored");
    expect(dialogRef.close).not.toHaveBeenCalled();

    // it can be saved again a moment later
    dialog.onSaveClick();
    current.resolve(fight);
    await settle();

    expect(saved).toEqual([fight]);
  });

  it("does not save when it is cancelled while the fight is taken for saving", async () => {
    const dialog = open();

    dialog.onSaveClick();
    dialog.onNoClick();
    current.resolve(fight);
    await settle();

    expect(dialogRef.destroy).toHaveBeenCalled();
    expect(service.saveFight).not.toHaveBeenCalled();
  });

  it("does not save when it is closed otherwise while the fight is taken for saving", async () => {
    const dialog = open();

    dialog.onSaveClick();
    dialog.ngOnDestroy();
    current.resolve(fight);
    await settle();

    expect(service.saveFight).not.toHaveBeenCalled();
  });

  it("stops waiting for the save when it is closed", async () => {
    const dialog = open();

    dialog.onSaveClick();
    current.resolve(fight);
    await settle();
    expect(answer.observed).toBe(true);

    dialog.onNoClick();
    dialog.ngOnDestroy();

    expect(answer.observed).toBe(false);
    answer.next(fight);
    expect(dialogRef.close).not.toHaveBeenCalled();
  });

  it("says that a fight of another user can be saved as a new one", async () => {
    service.saveFight.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 403, statusText: "Forbidden" })));
    const dialog = open();

    dialog.onSaveClick();
    current.resolve(fight);
    await settle();

    expect(notification.error).toHaveBeenCalledWith("dialog.fightSave.notYours");
  });

  it("says what the server said when the save fails otherwise", async () => {
    service.saveFight.mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500, statusText: "Server Error" })));
    const dialog = open();

    dialog.onSaveClick();
    current.resolve(fight);
    await settle();

    expect(notification.error).toHaveBeenCalledWith("Server Error");
  });
});

describe("fightForSave", () => {
  it("takes the fight once what it waits for is done", async () => {
    const order: string[] = [];
    const take = fightForSave(
      () => {
        order.push("taken");
        return { id: "f1" } as IFight;
      },
      async () => {
        order.push("waited");
        return true;
      }
    );

    expect(await take()).toEqual({ id: "f1" });
    expect(order).toEqual(["waited", "taken"]);
  });

  it("does not take the fight when what it waits for did not happen in time", async () => {
    const dataFn = jest.fn(() => ({ id: "f1" }) as IFight);

    expect(await fightForSave(dataFn, async () => false)()).toBeNull();
    expect(dataFn).not.toHaveBeenCalled();
  });

  it("takes the fight at once when there is nothing to wait for", async () => {
    expect(await fightForSave(() => ({ id: "f1" }) as IFight)()).toEqual({ id: "f1" });
  });
});
