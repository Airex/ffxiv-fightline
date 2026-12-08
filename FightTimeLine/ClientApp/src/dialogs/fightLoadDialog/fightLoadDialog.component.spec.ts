import { ChangeDetectorRef } from "@angular/core";
import { Router } from "@angular/router";
import { NzModalRef } from "ng-zorro-antd/modal";
import { Subject } from "rxjs";
import { IFight } from "../../core/Models";
import { IFightService } from "../../services/fight/fight.service-interface";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { FightLoadDialogComponent } from "./fightLoadDialog.component";

// The ng-zorro modal container is OnPush: without a mark a later answer is not drawn until a click.
describe("FightLoadDialogComponent", () => {
  let fights: Subject<IFight[]>;
  let removed: Subject<void>;
  let cdr: { markForCheck: jest.Mock };
  let notification: { showUnableToLoadFights: jest.Mock; showUnableToRemoveFights: jest.Mock };

  const open = () => {
    const dialog = new FightLoadDialogComponent(
      { destroy: jest.fn() } as unknown as NzModalRef,
      { getFightsForUser: () => fights, removeFights: () => removed } as unknown as IFightService,
      {} as Router,
      notification as unknown as ScreenNotificationsService,
      cdr as unknown as ChangeDetectorRef);
    dialog.ngOnInit();
    return dialog;
  };

  beforeEach(() => {
    fights = new Subject();
    removed = new Subject();
    cdr = { markForCheck: jest.fn() };
    notification = { showUnableToLoadFights: jest.fn(), showUnableToRemoveFights: jest.fn() };
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it("marks the view when the plans arrive", () => {
    const dialog = open();
    expect(dialog.loading).toBe(true);
    expect(cdr.markForCheck).not.toHaveBeenCalled();

    fights.next([{ id: "a" } as IFight]);

    expect(dialog.loading).toBe(false);
    expect(dialog.container.fights.length).toBe(1);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it("marks the view when the plans cannot be loaded", () => {
    const dialog = open();

    fights.error(new Error("down"));

    expect(dialog.loading).toBe(false);
    expect(notification.showUnableToLoadFights).toHaveBeenCalled();
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it("marks the view when a plan is removed", () => {
    const dialog = open();
    fights.next([{ id: "a" } as IFight, { id: "b" } as IFight]);
    cdr.markForCheck.mockClear();

    dialog.remove({ id: "a" });
    removed.next();
    removed.complete();

    expect(dialog.container.fights.map(f => f.id)).toEqual(["b"]);
    expect(cdr.markForCheck).toHaveBeenCalled();
  });
});
