import { HttpErrorResponse } from "@angular/common/http";
import { Injector, runInInjectionContext } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { NZ_MODAL_DATA, NzModalRef } from "ng-zorro-antd/modal";
import { throwError } from "rxjs";
import { IFight } from "../../core/Models";
import { IFightService } from "../../services/fight/fight.service-interface";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { FightSaveDialogComponent, IFightSaveDialogData } from "./fightSaveDialog.component";

describe("FightSaveDialogComponent", () => {
  const fight = { id: "f1", name: "Plan", userName: "Alice" } as IFight;
  const flush = () => new Promise((resolve) => setTimeout(resolve));

  let notification: { error: jest.Mock };
  let fightService: { saveFight: jest.Mock };

  const open = () => {
    const data: IFightSaveDialogData = { fight, current: () => Promise.resolve({ ...fight }) };
    const injector = Injector.create({ providers: [{ provide: NZ_MODAL_DATA, useValue: data }] });
    return runInInjectionContext(injector, () => new FightSaveDialogComponent(
      null as any,
      notification as unknown as ScreenNotificationsService,
      { close: jest.fn(), destroy: jest.fn() } as unknown as NzModalRef,
      fightService as unknown as IFightService,
      { instant: (key: string) => key } as unknown as TranslateService));
  };

  beforeEach(() => {
    notification = { error: jest.fn() };
    fightService = { saveFight: jest.fn() };
  });

  it("says that a fight of another user can be saved as a new one", async () => {
    fightService.saveFight.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 403, statusText: "Forbidden" })));

    open().onSaveClick();
    await flush();

    expect(notification.error).toHaveBeenCalledWith("dialog.fightSave.notYours");
  });

  it("says what the server said when the save fails otherwise", async () => {
    fightService.saveFight.mockReturnValue(throwError(() => new HttpErrorResponse({ status: 500, statusText: "Server Error" })));

    open().onSaveClick();
    await flush();

    expect(notification.error).toHaveBeenCalledWith("Server Error");
  });
});
