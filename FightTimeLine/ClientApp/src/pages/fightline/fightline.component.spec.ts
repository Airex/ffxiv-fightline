// the test helpers first, as the other specs: loading the commands first meets UndoRedo half loaded
import { createController } from "../../tests/testFunctions";
import { Subject } from "rxjs";
import { IFight } from "../../core/Models";
import { LocalStorageService } from "../../services/LocalStorageService";
import { VisStorageService } from "../../services/VisStorageService";
import { FightLineComponent } from "./fightline.component";

// the page is not made here: it needs the timeline and every service, and this is one method of it
describe("a change of the filter on the timeline page", () => {
  const change = (source?: string) => {
    const page = {
      fightId: "f",
      visStorage: { holders: { level: 100 } },
      presenterManager: { fightLevel: 70, save: jest.fn() },
      fightLineController: { view: { applyFilter: jest.fn() } },
      sidepanel: { refresh: jest.fn() },
      scheduleWarnings: jest.fn(),
    };
    FightLineComponent.prototype.updateFilter.call(page, source);
    return page;
  };

  // the default stats and the formulas are the level's: the deaths of the level before stayed
  it("works the warnings out again when the fight level changed", () => {
    const page = change("level");

    expect(page.visStorage.holders.level).toBe(70);
    expect(page.scheduleWarnings).toHaveBeenCalledTimes(1);
  });

  it("does not for what only shows and hides rows", () => {
    for (const source of [undefined, "ability", "boss"]) {
      expect(change(source).scheduleWarnings).not.toHaveBeenCalled();
    }
  });
});

describe("the timeline page on a view-only plan", () => {
  /** The page's own getters and methods over what they read. */
  const page = (options: { viewOnly?: boolean; compact?: boolean } = {}) =>
    Object.assign(Object.create(FightLineComponent.prototype), {
      planAccess: { viewOnly: !!options.viewOnly },
      planArea: { compact: !!options.compact },
      presenterManager: { view: { attackChips: true } },
      paletteOpen: true,
      toolsManager: { handleAction: jest.fn(() => true) },
      areaActions: { handle: jest.fn() },
    });

  it("offers nothing that changes the plan, as on a phone, and gives it back after", () => {
    const offered = (p: any) => [p.canChange, p.paletteHome, p.chipsShown];
    expect(offered(page())).toEqual([true, "palette", true]);
    expect(offered(page({ viewOnly: true }))).toEqual([false, null, false]);
    expect(offered(page({ compact: true }))).toEqual([false, null, false]);

    const p = page({ viewOnly: true });
    p.planAccess.viewOnly = false;
    expect(offered(p)).toEqual([true, "palette", true]);
  });

  it("gives what would change the plan to no tool and does not do it, and does the rest", () => {
    const p = page({ viewOnly: true });
    p.onAction({ name: "doubleClickEmpty", source: "boss", payload: {} });
    expect(p.areaActions.handle).not.toHaveBeenCalled();

    const select = { name: "selected", source: "boss", payload: {} };
    p.onAction(select);
    expect(p.areaActions.handle).toHaveBeenCalledWith(select);
    expect(p.toolsManager.handleAction).not.toHaveBeenCalled();
  });
});

describe("Ctrl+Z and Ctrl+Y on the timeline page", () => {
  /** The page as Angular makes it, without its view: the timeline and the side panel stand in for it. */
  const setUp = () => {
    const visStorage = new VisStorageService(new LocalStorageService());
    const notification = { info: jest.fn() };
    const page = new FightLineComponent(
      {} as any, // recent
      {} as any, // fightService
      { jobRegistry: { getJobs: () => [] } } as any,
      { authenticated: false, authenticatedChanged: new Subject<void>() } as any,
      {} as any, // dispatcher
      notification as any,
      visStorage,
      {} as any, // route
      {} as any, // location
      {} as any, // router
      {} as any, // dialogService
      {} as any, // settingsService
      {} as any, // storage
      {} as any, // fightHubService
      {} as any, // sync
      { instant: (key: string) => key } as any,
      {} as any // palette
    );
    const refresh = { planArea: jest.fn(), sidepanel: jest.fn() };
    page.planArea = { refresh: refresh.planArea } as any;
    page.sidepanel = { refresh: refresh.sidepanel } as any;
    page.fightLineController = createController(visStorage.holders, { presenter: visStorage.presenter });
    page.planAccess.start();
    page.fightLineController.party.addJob("pld", "PLD");
    page.fightLineController.party.addJob("war", "WAR");
    const jobs = () => visStorage.holders.jobs.getAll().map((job) => job.id).sort();
    return { page, notification, refresh, jobs };
  };

  beforeEach(() => localStorage.setItem("lang", "en"));
  afterEach(() => localStorage.clear());

  it("take back the last change and make it again, and draw the plan, as the buttons do", () => {
    const { page, refresh, jobs } = setUp();
    expect(jobs()).toEqual(["pld", "war"]);

    page.onAction({ name: "undo", source: "user" });
    expect(jobs()).toEqual(["pld"]);
    expect([refresh.planArea.mock.calls.length, refresh.sidepanel.mock.calls.length]).toEqual([1, 1]);

    page.onAction({ name: "redo", source: "user" });
    expect(jobs()).toEqual(["pld", "war"]);
    expect([refresh.planArea.mock.calls.length, refresh.sidepanel.mock.calls.length]).toEqual([2, 2]);
  });

  it("do nothing on a view-only plan, and no notice is shown for them", () => {
    const { page, notification, refresh, jobs } = setUp();
    // one step to undo and one to redo, so that either key would change something
    page.onUndo();
    refresh.planArea.mockClear();
    page.planAccess.fromFight({ id: "f1", name: "Plan", userName: "Alice", isDraft: false, editorsOnly: true, canEdit: false, role: "none" } as IFight);
    expect(page.planAccess.viewOnly).toBe(true);

    page.onAction({ name: "undo", source: "user" });
    page.onAction({ name: "redo", source: "user" });

    expect(jobs()).toEqual(["pld"]);
    expect(refresh.planArea).not.toHaveBeenCalled();
    expect(notification.info).not.toHaveBeenCalled();
  });
});
