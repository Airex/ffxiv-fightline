// the test helpers first, as the other specs: loading the services first meets some of them half loaded
import "../../tests/testFunctions";
import { DatePipe, NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, inject, NO_ERRORS_SCHEMA } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { FormsModule } from "@angular/forms";
import { provideRouter, RouterLink } from "@angular/router";
import { provideTranslateService, TranslatePipe, TranslateService } from "@ngx-translate/core";
import { NzDropdownDirective, NzDropdownMenuComponent } from "ng-zorro-antd/dropdown";
import { NzIconService } from "ng-zorro-antd/icon";
import { NzMenuDirective, NzMenuItemComponent } from "ng-zorro-antd/menu";
import { NzPopconfirmDirective } from "ng-zorro-antd/popconfirm";
import { of, Subject, throwError } from "rxjs";
import { GALLERY_PATH } from "../../core/Gallery";
import { IFight } from "../../core/Models";
import { PlanNamesService } from "../../services/PlanNamesService";
import { ActivitySource, IRecentActivity } from "../../services/RecentActivitiesService";
import { HomeComponent } from "./home.component";

const router = { navigateByUrl: jest.fn() };
const dialogs = { isAnyDialogOpened: false, openLoad: jest.fn(), openLogin: jest.fn() };
const authentication = { authenticated: false, authenticatedChanged: new Subject<void>() };
/** What this browser and the account hold: a test sets them before the page opens. */
const recent = {
  activities: [] as Partial<IRecentActivity>[],
  load: () => ({ activities: recent.activities.map(a => ({ ...a })) }),
  save: (storage: { activities: Partial<IRecentActivity>[] }) => { recent.activities = storage.activities; },
};
const fights = { getFightsForUser: jest.fn() };
const game = { showImport: true, jobRegistry: { getJob: (name: string) => ({ icon: `/${name}.png`, fullName: name }) } };

/** The page over the few things it reads as it opens, without its parts, which need services of their own. */
@Component({
  selector: "home-under-test",
  templateUrl: "./home.component.html",
  // as the page itself
  changeDetection: ChangeDetectionStrategy.Eager,
  imports: [
    NgTemplateOutlet, FormsModule, DatePipe, TranslatePipe, RouterLink, NzDropdownDirective, NzDropdownMenuComponent, NzMenuDirective,
    NzMenuItemComponent, NzPopconfirmDirective,
  ],
  schemas: [NO_ERRORS_SCHEMA],
})
class HomeUnderTestComponent extends HomeComponent {
  constructor() {
    super(
      authentication as never,
      { on: () => new Subject() } as never,
      game as never,
      fights as never,
      dialogs as never,
      router as never,
      recent as never,
      { load: () => ({}) } as never,
      inject(TranslateService),
      new PlanNamesService(game as never, inject(TranslateService))
    );
  }
}

beforeEach(() => {
  recent.activities = [];
  authentication.authenticated = false;
  authentication.authenticatedChanged = new Subject<void>();
  dialogs.isAnyDialogOpened = false;
  dialogs.openLoad.mockReset().mockResolvedValue(undefined);
  dialogs.openLogin.mockReset();
  fights.getFightsForUser.mockReset().mockReturnValue(of([]));
  router.navigateByUrl.mockClear();
  TestBed.configureTestingModule({
    imports: [HomeUnderTestComponent],
    providers: [
      provideRouter([]), provideTranslateService(),
      { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")) } },
    ],
  });
});

describe("Published plans on the home page", () => {
  let fixture: ComponentFixture<HomeUnderTestComponent>;

  const press = (key: string, target: EventTarget = document.body, init: KeyboardEventInit = {}) =>
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true, ...init }));

  beforeEach(() => {
    fixture = TestBed.createComponent(HomeUnderTestComponent);
    fixture.detectChanges();
  });

  it("is the last action of the Start column, and opens the page", () => {
    const actions = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(".start .actions .action")];
    const last = actions.at(-1);

    expect(last.querySelector(".action-name").textContent).toBe("home.publishedPlans");
    expect(last.querySelector("kbd").textContent).toBe("P");
    last.click();
    expect(router.navigateByUrl.mock.calls).toEqual([[GALLERY_PATH]]);
  });

  it("has the key P, which types in a field and does nothing under a dialog", () => {
    press("p");
    expect(router.navigateByUrl.mock.calls).toEqual([[GALLERY_PATH]]);

    press("p", (fixture.nativeElement as HTMLElement).querySelector("input"));
    press("p", document.body, { ctrlKey: true });
    dialogs.isAnyDialogOpened = true;
    press("p");
    expect(router.navigateByUrl).toHaveBeenCalledTimes(1);
  });
});

describe("Your plans on the home page", () => {
  let fixture: ComponentFixture<HomeUnderTestComponent>;
  let page: HTMLElement;

  const HOUR = 3600 * 1000;
  /** A plan of this browser's list, used so many hours ago. */
  const plan = (id: string, name: string, hours: number, more: Partial<IRecentActivity> = {}): Partial<IRecentActivity> =>
    ({ id, name, url: "/" + id, source: ActivitySource.Timeline, pinned: false, timestamp: new Date(Date.now() - hours * HOUR), ...more });
  const PLANS = () => [
    plan("a", "Alpha", 1), plan("b", "Beta", 9, { pinned: true }), plan("c", "Gamma", 3), plan("d", "Delta", 2, { summary: { boss: "Lindwurm" } }),
    plan("e", "Epsilon", 30, { pinned: true }), plan("f", "Zeta", 50), plan("g", "Eta", 40),
  ];
  const saved = (id: string, name: string, hours: number, more: Partial<IFight> = {}): IFight =>
    ({ id, name, userName: "", data: "", game: "ffxiv", dateModified: new Date(Date.now() - hours * HOUR), ...more });

  const text = (selector: string) => page.querySelector(selector)?.textContent.trim();
  const lead = () => text(".lead .lead-name");
  const rows = () => [...page.querySelectorAll(".plan-row .row-name")].map(name => name.textContent);
  const press = (key: string) => document.body.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  const tab = (n: number) => {
    page.querySelectorAll<HTMLButtonElement>(".tab")[n].click();
    fixture.detectChanges();
  };
  const search = (query: string) => {
    fixture.componentInstance.onQueryChange(query);
    fixture.detectChanges();
  };
  const settle = async () => {
    await new Promise(resolve => setTimeout(resolve));
    fixture.detectChanges();
  };

  function open(activities = PLANS()): void {
    recent.activities = activities;
    fixture = TestBed.createComponent(HomeUnderTestComponent);
    page = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
  }

  afterEach(() => {
    fixture?.destroy();
    jest.restoreAllMocks();
  });

  it("shows five: the pinned ones first, then the newest, the first on the large card", () => {
    open();
    expect(lead()).toBe("Beta");
    expect(rows()).toEqual(["Epsilon", "Alpha", "Delta", "Gamma"]);
    expect(text(".all-plans b")).toBe("7");
    expect(page.querySelector(".lead-link").getAttribute("href")).toBe("/b");
    expect(page.querySelector(".plan-row .row-link").getAttribute("href")).toBe("/e");
  });

  it("offers no list and no All plans when this browser has no plan", () => {
    open([]);
    expect(page.querySelector(".lead, .plan-row, .all-plans")).toBeNull();
    expect(text(".empty-title")).toBe("home.emptyTitle");
  });

  it("puts what a search finds first on the large card, where Enter opens it", () => {
    open();
    search("lindwurm");
    expect([lead(), ...rows()]).toEqual(["Delta"]);
    expect(text(".all-plans b")).toBe("1");
    expect(fixture.componentInstance.firstMatch).toEqual({ name: "Delta", url: "/d" });
    fixture.componentInstance.submit();
    expect(router.navigateByUrl.mock.calls).toEqual([["/d"]]);

    search("eta");
    expect([lead(), ...rows()]).toEqual(["Beta", "Eta", "Zeta"]);

    search("nothing");
    expect(page.querySelector(".lead, .plan-row")).toBeNull();
    expect(text(".no-match")).toBe("home.noMatches");
    expect(text(".all-plans b")).toBe("0");
  });

  it("lists the plans of the account the same way, newest first", () => {
    authentication.authenticated = true;
    fights.getFightsForUser.mockReturnValue(of([
      saved("A1", "Old", 90), saved("A2", "Newest", 1), saved("A3", "Theirs", 2, { owner: "Someone" }), saved("A4", "Third", 3), saved("A5", "Fourth", 4),
      saved("A6", "Fifth", 5),
    ]));
    open();
    tab(1);
    expect(lead()).toBe("Newest");
    expect(rows()).toEqual(["Theirs", "Third", "Fourth", "Fifth"]);
    expect(text(".all-plans b")).toBe("6");
    expect(page.querySelector(".lead-link").getAttribute("href")).toBe("/a2");
    expect(page.querySelector(".plan-row .meta-boss").getAttribute("title")).toBe("Someone");
    // what is done with a plan of the browser's list is not offered for them
    expect(page.querySelector(".row-actions")).toBeNull();

    tab(0);
    expect(lead()).toBe("Beta");
    expect(fights.getFightsForUser).toHaveBeenCalledTimes(1);
  });

  it("asks to sign in for the account's plans, and offers to try again when they do not load", () => {
    open();
    tab(1);
    expect(text(".empty-title")).toBe("home.signInTitle");
    expect(page.querySelector(".all-plans")).toBeNull();

    authentication.authenticated = true;
    fights.getFightsForUser.mockReturnValue(throwError(() => new Error("offline")));
    authentication.authenticatedChanged.next();
    fixture.detectChanges();
    expect(text(".empty-text")).toBe("home.savedError");

    fights.getFightsForUser.mockReturnValue(of([saved("A1", "Mine", 1)]));
    page.querySelector<HTMLButtonElement>(".empty button").click();
    fixture.detectChanges();
    expect(lead()).toBe("Mine");
  });

  it("opens the dialog on the tab shown from All plans, and reads both lists again when it closes", async () => {
    authentication.authenticated = true;
    fights.getFightsForUser.mockReturnValue(of([saved("A1", "Mine", 1)]));
    open();
    let close: () => void;
    dialogs.openLoad.mockImplementation(() => new Promise<void>(resolve => (close = resolve)));

    page.querySelector<HTMLButtonElement>(".all-plans").click();
    expect(dialogs.openLoad.mock.calls).toEqual([["device"]]);
    recent.activities = [plan("z", "Omega", 1)];
    await settle();
    expect(lead()).toBe("Beta");
    close();
    await settle();
    expect(lead()).toBe("Omega");
    // the account's list was not loaded yet: nothing to load again
    expect(fights.getFightsForUser).not.toHaveBeenCalled();

    tab(1);
    page.querySelector<HTMLButtonElement>(".all-plans").click();
    expect(dialogs.openLoad).toHaveBeenLastCalledWith("account");
    fights.getFightsForUser.mockReturnValue(of([saved("A2", "Renamed", 1)]));
    close();
    await settle();
    expect(lead()).toBe("Renamed");
  });

  it("reads nothing again when a plan was opened from the dialog and the page is gone", async () => {
    open();
    const load = jest.spyOn(recent, "load");
    fixture.componentInstance.allPlans();
    fixture.destroy();
    await new Promise(resolve => setTimeout(resolve));
    expect(load).not.toHaveBeenCalled();
  });

  it("asks to sign in with O, and opens the account's plans once signed in", () => {
    open();
    press("o");
    expect(dialogs.openLogin).toHaveBeenCalledTimes(1);
    expect(dialogs.openLoad).not.toHaveBeenCalled();

    authentication.authenticated = true;
    press("o");
    expect(dialogs.openLogin).toHaveBeenCalledTimes(1);
    expect(dialogs.openLoad.mock.calls).toEqual([["account"]]);
  });

  it("pins and unpins a plan, on the card and in a row", () => {
    open();
    const pin = (where: string) => {
      page.querySelector<HTMLButtonElement>(where + " [aria-pressed]").click();
      fixture.detectChanges();
    };
    expect(page.querySelector(".lead .pin-mark")).not.toBeNull();
    pin(".lead");
    expect(lead()).toBe("Epsilon");
    expect(recent.activities.filter(a => a.pinned).map(a => a.id)).toEqual(["e"]);
    pin(".plan-row");
    expect(recent.activities.filter(a => a.pinned).map(a => a.id)).toEqual(["a", "e"]);
    expect(lead()).toBe("Alpha");
  });

  it("removes a plan from the list once that is confirmed", async () => {
    open();
    [...page.querySelectorAll<HTMLButtonElement>(".lead .icon-btn")].at(-1).click();
    await new Promise(resolve => setTimeout(resolve, 200));
    fixture.detectChanges();
    expect(lead()).toBe("Beta");
    document.querySelector<HTMLButtonElement>(".ant-popover-buttons .ant-btn-primary").click();
    fixture.detectChanges();
    expect(recent.activities.map(a => a.id)).not.toContain("b");
    expect(lead()).toBe("Epsilon");
    expect(text(".all-plans b")).toBe("6");
  });

  it("opens a plan as a table from the menu of its row", async () => {
    open();
    const opened = jest.spyOn(window, "open").mockReturnValue(null);
    page.querySelector<HTMLButtonElement>(".plan-row .icon-btn").click();
    await new Promise(resolve => setTimeout(resolve, 300));
    fixture.detectChanges();
    // the actions stay in sight while the menu is open
    expect(page.querySelector(".plan-row").classList.contains("force")).toBe(true);
    document.querySelector<HTMLElement>(".cdk-overlay-container [nz-menu-item]").click();
    expect(opened.mock.calls).toEqual([["/table/e/defence", "_blank", "noopener"]]);
  });

  it("comes in once: the class of the entrance goes after a second and a half", () => {
    jest.useFakeTimers();
    try {
      open();
      expect(page.classList.contains("entering")).toBe(true);
      jest.advanceTimersByTime(1499);
      fixture.detectChanges();
      expect(page.classList.contains("entering")).toBe(true);
      jest.advanceTimersByTime(1);
      fixture.detectChanges();
      expect(page.classList.contains("entering")).toBe(false);
      tab(1);
      search("alpha");
      expect(page.classList.contains("entering")).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  describe("for the season and the motion the visitor wants", () => {
    const global = globalThis as { matchMedia?: unknown };
    const original = global.matchMedia;
    afterEach(() => {
      global.matchMedia = original;
      jest.useRealTimers();
    });

    const openOn = (date: Date, reduced: boolean) => {
      jest.useFakeTimers({ now: date });
      global.matchMedia = (query: string) => ({ matches: reduced && query.includes("reduced-motion") });
      open();
      return { snow: !!page.querySelector("home-snow"), entering: page.classList.contains("entering") };
    };

    it("snows in winter", () => {
      expect(openOn(new Date(2026, 11, 26), false)).toEqual({ snow: true, entering: true });
    });

    it("does not snow in summer", () => {
      expect(openOn(new Date(2026, 6, 1), false)).toEqual({ snow: false, entering: true });
    });

    it("neither snows nor moves in for who asked for less motion", () => {
      expect(openOn(new Date(2026, 11, 26), true)).toEqual({ snow: false, entering: false });
    });
  });

  it("draws no timeline", () => {
    open();
    expect(page.querySelector("demo-fight, .ruler")).toBeNull();
  });
});
