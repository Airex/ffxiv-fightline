import { ChangeDetectorRef } from "@angular/core";
import { Router } from "@angular/router";
import { NzModalRef } from "ng-zorro-antd/modal";
import { Subject } from "rxjs";
import { IFight } from "../../core/Models";
import { IFightService } from "../../services/fight/fight.service-interface";
import { FightLoadDialogComponent } from "./fightLoadDialog.component";

// The ng-zorro modal container is OnPush: without a mark a later answer is not drawn until a click.
describe("FightLoadDialogComponent", () => {
  let fights: Subject<IFight[]>;
  let removed: Subject<void>;
  let closed: Subject<void>;
  let dialogRef: { destroy: jest.Mock; afterClose: Subject<void> };
  let router: { navigateByUrl: jest.Mock };
  let cdr: { markForCheck: jest.Mock };
  let service: { getFightsForUser: jest.Mock; removeFights: jest.Mock; removeEditor: jest.Mock };

  const open = () => {
    const dialog = new FightLoadDialogComponent(
      dialogRef as unknown as NzModalRef,
      service as unknown as IFightService,
      router as unknown as Router,
      cdr as unknown as ChangeDetectorRef,
      { username: "Bob" });
    dialog.ngOnInit();
    return dialog;
  };

  const plans = [
    { id: "a", name: "Ifrit prog", dateCreated: "2026-01-01T00:00:00Z" },
    { id: "b", name: "Titan", dateCreated: "2026-02-01T00:00:00Z" },
  ] as unknown as IFight[];

  const click = (extra: Partial<MouseEvent> = {}) =>
    ({ button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, preventDefault: jest.fn(), ...extra }) as unknown as MouseEvent;

  beforeEach(() => {
    fights = new Subject();
    removed = new Subject();
    closed = new Subject();
    dialogRef = { destroy: jest.fn(() => closed.next()), afterClose: closed };
    router = { navigateByUrl: jest.fn() };
    cdr = { markForCheck: jest.fn() };
    service = { getFightsForUser: jest.fn(() => fights), removeFights: jest.fn(() => removed), removeEditor: jest.fn(() => removed) };
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it("lists the plans the last changed first, once they arrive", () => {
    const dialog = open();
    expect(dialog.loading).toBe(true);
    expect(cdr.markForCheck).not.toHaveBeenCalled();

    fights.next(plans);

    expect(dialog.loading).toBe(false);
    expect(dialog.shown.map((p) => p.id)).toEqual(["b", "a"]);
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
  });

  it("says when the plans cannot be loaded, and loads them again on request", () => {
    const dialog = open();

    fights.error(new Error("down"));

    expect(dialog.loading).toBe(false);
    expect(dialog.failure).toBe("load");
    expect(cdr.markForCheck).toHaveBeenCalledTimes(1);

    fights = new Subject();
    dialog.load();
    expect(dialog.failure).toBeNull();
    fights.next(plans);
    expect(dialog.plans.length).toBe(2);
  });

  it("filters the plans by name", () => {
    const dialog = open();
    fights.next(plans);

    dialog.query = "ifrit";
    dialog.filter();

    expect(dialog.shown.map((p) => p.id)).toEqual(["a"]);
  });

  it("opens the first plan listed on Enter in the search", () => {
    const dialog = open();
    fights.next(plans);
    dialog.query = "titan";
    dialog.filter();

    dialog.openFirst({ preventDefault: jest.fn() } as unknown as Event);

    expect(dialogRef.destroy).toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith("/b");
  });

  it("does nothing on Enter when no plan is listed", () => {
    const dialog = open();
    fights.next(plans);
    dialog.query = "nothing";
    dialog.filter();

    dialog.openFirst({ preventDefault: jest.fn() } as unknown as Event);

    expect(dialogRef.destroy).not.toHaveBeenCalled();
  });

  it("opens a plan here on a plain click", () => {
    const dialog = open();
    fights.next(plans);
    const event = click();

    dialog.open(event, dialog.shown[1]);

    expect(event.preventDefault).toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith("/a");
  });

  it("leaves a click for a new tab to the browser", () => {
    const dialog = open();
    fights.next(plans);
    const event = click({ ctrlKey: true });

    dialog.open(event, dialog.shown[0]);

    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(dialogRef.destroy).not.toHaveBeenCalled();
  });

  it("deletes one plan at a time and marks the view when it is gone", () => {
    const dialog = open();
    fights.next(plans);
    cdr.markForCheck.mockClear();

    dialog.remove(dialog.shown[0]);
    expect(dialog.removing).toBe("b");
    dialog.remove(dialog.shown[1]);
    expect(service.removeFights).toHaveBeenCalledTimes(1);

    removed.next();
    removed.complete();

    expect(dialog.plans.map((p) => p.id)).toEqual(["a"]);
    expect(dialog.removing).toBeNull();
    expect(cdr.markForCheck).toHaveBeenCalled();
  });

  it("keeps the plan and says so when it cannot be deleted", () => {
    const dialog = open();
    fights.next(plans);

    dialog.remove(dialog.shown[0]);
    removed.error(new Error("down"));

    expect(dialog.plans.length).toBe(2);
    expect(dialog.failure).toBe("remove");
    expect(dialog.removing).toBeNull();
  });

  it("leaves a plan of someone else instead of deleting it, and takes it off the list", () => {
    const dialog = open();
    fights.next([...plans, { id: "s", name: "Shiva", owner: "Alice" } as IFight]);
    const shared = dialog.plans.find((p) => p.owner);

    dialog.leave(shared);
    removed.next();
    removed.complete();

    expect(service.removeEditor).toHaveBeenCalledWith("s", "Bob");
    expect(service.removeFights).not.toHaveBeenCalled();
    expect(dialog.plans.map((p) => p.id).sort()).toEqual(["a", "b"]);
    expect(dialog.removing).toBeNull();
  });

  it("deletes a plan of the user's own as before", () => {
    const dialog = open();
    fights.next(plans);

    dialog.remove(dialog.shown[0]);

    expect(service.removeFights).toHaveBeenCalledWith(["b"]);
    expect(service.removeEditor).not.toHaveBeenCalled();
  });

  it("keeps the plan and says so when it could not be left", () => {
    const dialog = open();
    fights.next([{ id: "s", name: "Shiva", owner: "Alice" } as IFight]);

    dialog.leave(dialog.shown[0]);
    removed.error(new Error("down"));

    expect(dialog.plans.length).toBe(1);
    expect(dialog.failure).toBe("leave");
  });

  it("stops listening when it is closed", () => {
    const dialog = open();

    dialog.ngOnDestroy();

    expect(fights.observed).toBe(false);
  });
});
