// the test helpers first, as the other specs: loading the commands first meets UndoRedo half loaded
import { createController } from "../../tests/testFunctions";
import { Subject } from "rxjs";
import { IFight } from "../../core/Models";
import { LocalStorageService } from "../../services/LocalStorageService";
import { PlanNotesService } from "../../services/PlanNotesService";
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

/** The page as Angular makes it, without its view: the timeline and the side panel stand in for it. */
const setUp = () => {
  const visStorage = new VisStorageService(new LocalStorageService());
  const notification = { info: jest.fn() };
  const notices = { warning: jest.fn(() => ({ messageId: "n1" })), remove: jest.fn() };
  const notes = new PlanNotesService(new LocalStorageService(), {} as any);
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
    {} as any, // palette
    notices as any,
    notes
  );
  const refresh = { planArea: jest.fn(), sidepanel: jest.fn() };
  page.planArea = { refresh: refresh.planArea } as any;
  page.sidepanel = { refresh: refresh.sidepanel } as any;
  page.fightLineController = createController(visStorage.holders, { presenter: visStorage.presenter });
  page.planAccess.start();
  page.fightLineController.party.addJob("pld", "PLD");
  page.fightLineController.party.addJob("war", "WAR");
  const jobs = () => visStorage.holders.jobs.getAll().map((job) => job.id).sort();
  return { page, notes, notification, notices, refresh, jobs };
};

describe("Ctrl+Z and Ctrl+Y on the timeline page", () => {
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

  // what is done on a page without a plan is kept nowhere
  it("do nothing on a link without a plan, which says so until the notice is closed or the page is saved as a plan", () => {
    const { page, notices, jobs } = setUp();
    page["showNotFound"]();

    expect(notices.warning.mock.calls).toEqual([["fightline.notFound", "", { nzDuration: 0 }]]);
    expect([page.planAccess.viewOnly, page.canChange]).toEqual([true, false]);
    page.onAction({ name: "undo", source: "user" });
    page.addJob("WHM");
    expect(jobs()).toEqual(["pld", "war"]);
    expect(notices.remove).not.toHaveBeenCalled();

    jest.spyOn(page.planAccess, "read").mockResolvedValue(undefined);
    page.planAccess.saved({ id: "f1", name: "Plan", userName: "Alice", isDraft: false } as IFight);
    expect(notices.remove).toHaveBeenCalledWith("n1");
    expect(page.canChange).toBe(true);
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

describe("the timeline page on a published copy", () => {
  /** The page's own getters and methods over what they read. */
  const page = (published: boolean) => {
    const confirm = jest.fn(() => Promise.resolve(true));
    return Object.assign(Object.create(FightLineComponent.prototype), {
      fightId: "p1",
      fightLineController: {
        data: { fight: { id: "p1", userName: "Alice", ...(published ? { published: { id: "p1" } } : {}) } },
        fromPrivateReport: true,
      },
      planAccess: { published, editorsOnly: true, viewOnly: published },
      authenticationService: { authenticated: true, username: "Alice" },
      sync: { session: null },
      dialogService: { openSaveFight: jest.fn(() => new Promise(() => undefined)), openPublish: jest.fn(), confirm },
      notification: { info: jest.fn(), warn: jest.fn() },
      translate: { instant: (key: string) => key },
      fightService: {},
    });
  };

  afterEach(() => localStorage.clear());

  it("has the copy for the bar, which a plan has not", () => {
    expect(page(true).published).toEqual({ id: "p1" });
    expect(page(false).published).toBeUndefined();
  });

  // a save over it would go to the server as a change of the copy
  it("saves it only as a copy, for its owner too", () => {
    for (const published of [true, false]) {
      const p = page(published);
      p.onMenu({ id: "save" });
      expect(p.dialogService.openSaveFight).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), "Alice", published);
    }
  });

  it("copies its link without asking: everyone can open it already", () => {
    const copy = page(true);
    copy.onMenu({ id: "copyLink" });
    expect(copy.dialogService.confirm).not.toHaveBeenCalled();

    const plan = page(false);
    plan.onMenu({ id: "copyLink" });
    expect(plan.dialogService.confirm).toHaveBeenCalled();
  });

  it("opens Published plans in a tab of its own", () => {
    const open = jest.spyOn(window, "open").mockReturnValue(null);
    page(false).onMenu({ id: "gallery" });
    expect(open).toHaveBeenCalledWith("/gallery", "_blank");
    open.mockRestore();
  });
});

describe("a switched View option on the timeline page", () => {
  const change = (phases: object[]) => {
    const page = {
      fightId: "f",
      visStorage: { holders: { bossDownTime: { getAll: () => phases } } },
      presenterManager: { save: jest.fn() },
      fightLineController: { view: { applyView: jest.fn() } },
      sidepanel: { refresh: jest.fn() },
      planArea: { refresh: jest.fn() },
      disarmWithoutPalette: jest.fn(),
      scheduleWarnings: jest.fn(),
    };
    FightLineComponent.prototype.updateView.call(page);
    return page;
  };

  // the messages of the warnings tell times, by the clock that may have been switched
  it("works the warnings out again only in a plan with a checkpoint", () => {
    const phase = { start: new Date(2000, 1, 1, 0, 5), end: new Date(2000, 1, 1, 0, 6), checkpoint: true };
    expect(change([phase]).scheduleWarnings).toHaveBeenCalledTimes(1);
    expect(change([{ ...phase, checkpoint: false }]).scheduleWarnings).not.toHaveBeenCalled();
  });
});

describe("the plan's notes on the timeline page", () => {
  /** How the server sends a plan the user cannot change. */
  const viewed: Partial<IFight> = { editorsOnly: true, canEdit: false, role: "none" };
  const open = (options: { note?: string; compact?: boolean; fight?: Partial<IFight> } = {}) => {
    const made = setUp();
    const { page } = made;
    const setSidePanel = jest.fn();
    page.sidepanel = { ...page.sidepanel, setSidePanel } as any;
    page.planArea = { ...page.planArea, compact: !!options.compact } as any;
    page.fightId = "f1";
    page.fightLineController.setPlanNote(options.note ?? "# Strategy");
    // what loading a plan ends with
    const load = () =>
      page["loading"]["host"].loaded({ id: "f1", name: "Plan", userName: "Alice", isDraft: false, ...options.fight } as IFight);
    return { ...made, setSidePanel, load };
  };

  beforeEach(() => localStorage.setItem("lang", "en"));
  afterEach(() => localStorage.clear());

  it("open by themselves the first time the plan is opened on this device, and not again", () => {
    const first = open();
    first.load();
    expect(first.setSidePanel.mock.calls).toEqual([["notes"]]);
    // the panel showed them
    first.notes.markRead("# Strategy");

    const second = open();
    second.load();
    expect(second.setSidePanel).not.toHaveBeenCalled();
    expect(second.notes.isRead("# Strategy")).toBe(true);
  });

  it("do not open again when they changed: the button marks them", () => {
    open().notes.markRead("# Strategy");
    const { load, notes, setSidePanel } = open({ note: "# Another" });
    load();
    expect(setSidePanel).not.toHaveBeenCalled();
    expect(notes.isRead("# Another")).toBe(false);
  });

  it("do not open for a plan without any, on a phone, or while their author writes them", () => {
    for (const options of [{ note: "" }, { compact: true }]) {
      const { load, setSidePanel } = open(options);
      load();
      expect(setSidePanel).not.toHaveBeenCalled();
    }
    // a new plan is not loaded
    const fresh = open();
    fresh.page.fightLineController.setPlanNote("More");
    expect(fresh.setSidePanel).not.toHaveBeenCalled();
  });

  it("open for a published copy, by the id of the copy", () => {
    const { load, page, setSidePanel } = open({ fight: { ...viewed, published: { id: "f1" } as never } });
    load();
    expect(page.planAccess.viewOnly).toBe(true);
    expect(setSidePanel).toHaveBeenCalledWith("notes");
  });

  it("open with the button", () => {
    const { page, setSidePanel } = open();
    page.showNotes();
    expect(setSidePanel).toHaveBeenCalledWith("notes");
  });

  it("can be changed where the plan can: not for a viewer, in a published copy, at a link without a plan, nor on a phone", () => {
    const plan = open();
    expect(plan.notes.canChange()).toBe(true);
    plan.page.planAccess.fromFight({ id: "f1", userName: "Alice", isDraft: false, ...viewed } as IFight);
    expect(plan.notes.canChange()).toBe(false);

    const copy = open({ fight: { ...viewed, published: { id: "f1" } as never } });
    copy.load();
    expect(copy.notes.canChange()).toBe(false);

    const missing = open();
    missing.page["showNotFound"]();
    expect(missing.notes.canChange()).toBe(false);

    expect(open({ compact: true }).notes.canChange()).toBe(false);
  });

  it("are read at once when somebody else changes them while they are shown", () => {
    const { page, refresh } = open();
    const changed = page["planSync"]["host"].changed;
    changed();
    expect(refresh.sidepanel).not.toHaveBeenCalled();
    (page.sidepanel as any).content = "notes";
    changed();
    expect(refresh.sidepanel).toHaveBeenCalledTimes(1);
  });

  it("count as read under the id the plan is saved as, when they were read", async () => {
    const { page, notes } = open();
    notes.markRead("# Strategy");
    Object.assign(page as any, {
      authenticationService: { authenticated: true, username: "Alice" },
      dialogService: { openSaveFight: () => Promise.resolve({ id: "F2", name: "Plan" }) },
      sync: { session: null },
      recent: { register: jest.fn() },
      recentAfterChange: { cancel: jest.fn() },
      location: { replaceState: jest.fn() },
      loading: { switchToFight: (id: string) => (page.fightId = id) },
      planAccess: { saved: jest.fn() },
      planSync: { describe: jest.fn() },
      notification: { showFightSaved: jest.fn(), showFightNotSaved: jest.fn() },
    });
    page.saveFight();
    await new Promise((resolve) => setTimeout(resolve));
    expect(page.fightId).toBe("F2");
    expect(notes.isRead("# Strategy")).toBe(true);
  });

  it("make the browser ask before the page goes while they are not saved", () => {
    const { page, notes } = open();
    const leave = () => {
      const event = { preventDefault: jest.fn() };
      page.beforeUnloadHandler(event);
      return event.preventDefault.mock.calls.length;
    };
    expect(leave()).toBe(0);
    notes.draft = { text: "Typed", base: "" };
    expect(leave()).toBe(1);
  });
});
