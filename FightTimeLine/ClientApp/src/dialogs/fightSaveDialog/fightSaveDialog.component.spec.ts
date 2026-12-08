import { Injector, runInInjectionContext } from "@angular/core";
import { UntypedFormBuilder } from "@angular/forms";
import { NZ_MODAL_DATA, NzModalRef } from "ng-zorro-antd/modal";
import { Subject } from "rxjs";
import { IFight } from "../../core/Models";
import { FightSaveDialogComponent, IFightSaveDialogData } from "./fightSaveDialog.component";

describe("FightSaveDialogComponent", () => {
  let dialogRef: { close: jest.Mock; destroy: jest.Mock };
  let notification: { error: jest.Mock };
  let saved: IFight[];
  let answer: Subject<IFight>;
  let service: { saveFight: jest.Mock };
  let current: { resolve: (fight: IFight) => void };

  const fight = { id: "f1", name: "Plan", data: "{}" } as IFight;

  /** The fight is taken for saving when the test says so. */
  const open = () => {
    const data: IFightSaveDialogData = {
      fight,
      current: () => new Promise<IFight>((resolve) => (current = { resolve })),
    };
    const injector = Injector.create({ providers: [{ provide: NZ_MODAL_DATA, useValue: data }] });
    return runInInjectionContext(injector, () =>
      new FightSaveDialogComponent(
        new UntypedFormBuilder(),
        notification as any,
        dialogRef as unknown as NzModalRef,
        service as any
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
});
