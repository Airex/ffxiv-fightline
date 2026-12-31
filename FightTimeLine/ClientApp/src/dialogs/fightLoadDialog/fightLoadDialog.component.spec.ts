import { ChangeDetectorRef } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { Router } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { NZ_MODAL_DATA, NzModalRef } from "ng-zorro-antd/modal";
import { of, Subject } from "rxjs";
import { IFight } from "../../core/Models";
import { IFightService } from "../../services/fight/fight.service-interface";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { DialogService } from "../../services/DialogService";
import { fightServiceToken } from "../../services/fight/fight.service-provider";
import { LocalStorageService } from "../../services/LocalStorageService";
import { PLAN_TABLE_VIEWS, PlanNamesService } from "../../services/PlanNamesService";
import { ActivitySource, IRecentActivity, RecentActivityService } from "../../services/RecentActivitiesService";
import { FightLoadDialogData } from "./fightLoad.model";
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
  let authentication: { username: string; authenticated: boolean };
  let dialogs: { openLogin: jest.Mock };
  let recent: RecentActivityService;

  // the names are PlanNamesService's own to test: here a plan is called by its name
  const names = {
    title: (item: Partial<IRecentActivity>) => item.name,
    titledByParty: (item: Partial<IRecentActivity>) => item.name === "WAR",
    boss: (item: Partial<IRecentActivity>) => item.summary?.boss || "",
    avatarBoss: (item: Partial<IRecentActivity>) => item.boss || null,
    jobs: (item: Partial<IRecentActivity>) => (item.summary?.jobs || []).map((name) => ({ name, icon: "/" + name + ".png" })),
    moreJobs: () => 0,
    planLength: (item: Partial<IRecentActivity>) => (item.summary?.length ? "10:12" : ""),
    bossIcon: (id: number) => "/boss/" + id,
    monogram: (name: string) => name[0],
    ago: () => "some time ago",
  };

  const open = (data: FightLoadDialogData | null = null) => {
    const dialog = new FightLoadDialogComponent(
      dialogRef as unknown as NzModalRef,
      service as unknown as IFightService,
      router as unknown as Router,
      cdr as unknown as ChangeDetectorRef,
      authentication,
      dialogs as unknown as DialogService,
      recent,
      names as unknown as PlanNamesService,
      data);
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
    authentication = { username: "Bob", authenticated: true };
    dialogs = { openLogin: jest.fn() };
    localStorage.clear();
    recent = new RecentActivityService(new LocalStorageService());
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

  /** Three plans this browser opened, the last of them an FFLogs import. */
  const listOnDevice = () => {
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60000);
    recent.register({ id: "d1", name: "Ifrit", url: "/d1", source: ActivitySource.Timeline, timestamp: minutesAgo(3), summary: { boss: "Hell's Boss", jobs: ["WAR", "SGE"], attacks: 7, length: 612 } });
    recent.register({ id: "d2", name: "WAR", url: "/d2", source: ActivitySource.Timeline, timestamp: minutesAgo(2), summary: { jobs: ["WAR"], attacks: 1 } });
    recent.register({ id: "d3", name: "Sugar Riot", url: "/d3", source: ActivitySource.FFLogs, boss: 97, timestamp: minutesAgo(1) });
  };
  const listed = (dialog: FightLoadDialogComponent) => dialog.groups.flatMap((g) => g.items.map((i) => i.id));
  const enter = () => ({ preventDefault: jest.fn() }) as unknown as Event;

  describe("the tabs", () => {
    it("shows Saved to account first, unless the other one is asked for", () => {
      expect(open().tab).toBe("account");
      expect(open({ tab: "account" }).tab).toBe("account");
      expect(open({ tab: "device" }).tab).toBe("device");
    });

    it("lists the plans of this device without asking the server, which is asked once the account's tab shows", () => {
      listOnDevice();
      const dialog = open({ tab: "device" });
      expect(listed(dialog)).toEqual(["d3", "d2", "d1"]);
      expect(service.getFightsForUser).not.toHaveBeenCalled();

      dialog.selectTab("account");
      fights.next(plans);
      dialog.selectTab("device");
      dialog.selectTab("account");

      expect(service.getFightsForUser).toHaveBeenCalledTimes(1);
      expect(dialog.shown.length).toBe(2);
    });

    it("asks the server for nothing when signed out", () => {
      authentication.authenticated = false;
      const dialog = open();
      dialog.selectTab("device");
      dialog.selectTab("account");

      expect(service.getFightsForUser).not.toHaveBeenCalled();
    });

    it("keeps the search for the other tab, also for plans that arrive later", () => {
      listOnDevice();
      const dialog = open({ tab: "device" });
      dialog.query = "ifrit";
      dialog.filter();
      expect(listed(dialog)).toEqual(["d1"]);

      dialog.selectTab("account");
      fights.next(plans);

      expect(dialog.query).toBe("ifrit");
      expect(dialog.shown.map((p) => p.id)).toEqual(["a"]);
    });

    it("opens the first plan of the tab shown on Enter", () => {
      listOnDevice();
      const dialog = open({ tab: "account" });
      fights.next(plans);
      dialog.selectTab("device");

      dialog.openFirst(enter());

      expect(router.navigateByUrl.mock.calls).toEqual([["/d3"]]);
    });

    it("does nothing on Enter when no plan of this device matches, though one of the account would", () => {
      const dialog = open({ tab: "account" });
      fights.next(plans);
      dialog.selectTab("device");

      dialog.openFirst(enter());

      expect(dialogRef.destroy).not.toHaveBeenCalled();
    });
  });

  it("opens the login in its place when signed out", () => {
    authentication.authenticated = false;
    const dialog = open();
    dialogRef.destroy.mockImplementation(() => {
      expect(dialogs.openLogin).not.toHaveBeenCalled();
      closed.next();
    });

    dialog.signIn();

    expect(dialogRef.destroy).toHaveBeenCalledTimes(1);
    expect(dialogs.openLogin).toHaveBeenCalledTimes(1);
  });

  describe("a plan of this device", () => {
    let dialog: FightLoadDialogComponent;
    const item = (id: string) => dialog.groups.flatMap((g) => g.items).find((i) => i.id === id);

    beforeEach(() => {
      listOnDevice();
      dialog = open({ tab: "device" });
    });

    it("moves under Pinned when it is pinned and back when it is not, and stays so", () => {
      dialog.togglePin(item("d1"));
      expect(dialog.groups[0]).toMatchObject({ key: "pinned", items: [{ id: "d1" }] });
      expect(recent.load().activities.filter((a) => a.pinned).map((a) => a.id)).toEqual(["d1"]);

      dialog.togglePin(item("d1"));
      expect(dialog.groups.some((g) => g.key === "pinned")).toBe(false);
      expect(recent.load().activities.some((a) => a.pinned)).toBe(false);
    });

    it("goes off the list and out of the storage when it is removed, and nothing is deleted on the server", () => {
      dialog.forget(item("d2"));

      expect(listed(dialog)).toEqual(["d3", "d1"]);
      expect(dialog.deviceCount).toBe(2);
      expect(recent.load().activities.map((a) => a.id)).toEqual(["d1", "d3"]);
      expect(service.removeFights).not.toHaveBeenCalled();
    });

    it("opens as a table in a new tab", () => {
      const openWindow = jest.spyOn(window, "open").mockReturnValue(null);

      dialog.openTable(item("d1"), "cheatSheet");

      expect(openWindow).toHaveBeenCalledWith("/table/d1/cheatSheet", "_blank", "noopener");
    });

    it("opens here on a plain click, and is left to the browser on a Ctrl click", () => {
      const ctrl = click({ ctrlKey: true });
      dialog.openActivity(ctrl, item("d1"));
      expect(ctrl.preventDefault).not.toHaveBeenCalled();
      expect(dialogRef.destroy).not.toHaveBeenCalled();
      expect(router.navigateByUrl).not.toHaveBeenCalled();

      const plain = click();
      dialog.openActivity(plain, item("d1"));
      expect(plain.preventDefault).toHaveBeenCalled();
      expect(dialogRef.destroy).toHaveBeenCalled();
      expect(router.navigateByUrl).toHaveBeenCalledWith("/d1");
    });
  });

  describe("as it is drawn", () => {
    const draw = (data: FightLoadDialogData) => {
      TestBed.configureTestingModule({
        imports: [FightLoadDialogComponent],
        providers: [
          provideTranslateService(),
          provideNoopAnimations(),
          { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")) } },
          { provide: NZ_MODAL_DATA, useValue: data },
          { provide: NzModalRef, useValue: { ...dialogRef, updateConfig: jest.fn() } },
          { provide: fightServiceToken, useValue: service },
          // the items of a menu listen to the router
          { provide: Router, useValue: { ...router, events: new Subject() } },
          { provide: authenticationServiceToken, useValue: authentication },
          { provide: DialogService, useValue: dialogs },
          { provide: RecentActivityService, useValue: recent },
          { provide: PlanNamesService, useValue: names },
        ],
      });
      const fixture = TestBed.createComponent(FightLoadDialogComponent);
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;
      const press = (selector: string, at = 0) => {
        element.querySelectorAll<HTMLElement>(selector)[at].click();
        fixture.detectChanges();
      };
      /** Waits until an overlay asked for is there. */
      const settle = async () => {
        await new Promise((resolve) => setTimeout(resolve, 250));
        fixture.detectChanges();
      };
      return { element, press, settle };
    };
    const text = (element: Element, selector: string) => element.querySelector(selector)?.textContent.trim();

    it("counts the plans of the tab shown", () => {
      listOnDevice();
      const { element, press } = draw({ tab: "device" });
      expect(text(element, ".tab.active")).toBe("home.tabDevice");
      expect(text(element, ".hero-sub")).toBe("dialog.fightLoad.countDevice");

      press(".tab", 1);
      expect(text(element, ".hero-sub")).toBe("system.loading");
      fights.next(plans);
      press(".tab", 1);
      expect(text(element, ".tab.active")).toBe("home.tabAccount");
      expect(text(element, ".hero-sub")).toBe("dialog.fightLoad.count");
      expect(element.querySelectorAll(".plan-link").length).toBe(2);
    });

    it("draws a plan of this device as a link with what it holds, its party unless it is named after it", () => {
      listOnDevice();
      const { element } = draw({ tab: "device" });
      const [fflogs, byParty, plan] = Array.from(element.querySelectorAll(".activity"));

      expect(text(element, ".group-title")).toMatch(/^home\.group\./);
      expect(plan.querySelector("a").getAttribute("href")).toBe("/d1");
      expect(text(plan, ".name-text")).toBe("Ifrit");
      expect(text(plan, ".avatar-plan")).toBe("I");
      expect(text(plan, ".badge")).toBe("home.sourcePlan");
      expect(text(plan, ".meta-boss")).toBe("Hell's Boss");
      expect(text(plan, "time")).toBe("some time ago");
      expect(Array.from(plan.querySelectorAll(".job-icon")).map((i) => i.getAttribute("alt"))).toEqual(["WAR", "SGE"]);
      expect(text(plan, ".meta")).toMatch(/7\s*10:12$/);
      expect(byParty.querySelector(".meta-jobs")).toBeNull();
      expect(text(fflogs, ".badge")).toBe("home.sourceFFLogs");
      expect(fflogs.querySelector("img.avatar").getAttribute("src")).toBe("/boss/97");
    });

    it("pins with the button of the row", () => {
      listOnDevice();
      const { element, press } = draw({ tab: "device" });

      press(".activity:last-child .icon-btn[aria-pressed]");

      expect(text(element, ".group-title")).toBe("home.pinned");
      expect(text(element, ".group .name-text")).toBe("Ifrit");
      expect(element.querySelector(".icon-btn[aria-pressed]").getAttribute("aria-pressed")).toBe("true");
    });

    it("offers the tables of a plan in a menu, and opens the one chosen", async () => {
      const openWindow = jest.spyOn(window, "open").mockReturnValue(null);
      listOnDevice();
      const { element, press, settle } = draw({ tab: "device" });

      press(".activity:last-child .icon-btn");
      await settle();
      const items = document.querySelectorAll<HTMLElement>(".ant-dropdown-menu-item");
      expect(items.length).toBe(PLAN_TABLE_VIEWS.length);
      expect(element.querySelector(".activity:last-child").classList).toContain("force");
      items[2].click();

      expect(openWindow).toHaveBeenCalledWith("/table/d1/" + PLAN_TABLE_VIEWS[2].name, "_blank", "noopener");
    });

    it("asks before it takes a plan off the list", async () => {
      listOnDevice();
      const { element, press, settle } = draw({ tab: "device" });

      press(".activity:last-child .icon-btn:last-child");
      await settle();
      expect(element.querySelectorAll(".activity").length).toBe(3);
      document.querySelector<HTMLElement>(".ant-popover .ant-btn-primary").click();
      await settle();

      expect(element.querySelectorAll(".activity").length).toBe(2);
      expect(recent.load().activities.map((a) => a.id)).toEqual(["d2", "d3"]);
    });

    it("says so when this browser opened no plan", () => {
      const { element } = draw({ tab: "device" });

      expect(element.querySelector(".state").textContent).toContain("home.emptyTitle");
    });

    it("offers the sign-in instead of the account's plans when signed out", () => {
      authentication.authenticated = false;
      const { element, press } = draw({ tab: "account" });
      expect(element.querySelector(".state").textContent).toContain("home.signInTitle");
      expect(text(element, ".hero-sub")).toBe("");

      press(".sign-in");

      expect(dialogRef.destroy).toHaveBeenCalled();
      expect(dialogs.openLogin).toHaveBeenCalled();
    });
  });
});
