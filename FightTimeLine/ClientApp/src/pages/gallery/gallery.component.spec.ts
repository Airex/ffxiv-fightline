import { Location, LocationStrategy } from "@angular/common";
import { MockLocationStrategy } from "@angular/common/testing";
import { Component, EventEmitter, Input } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { provideRouter } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { Observable, of, Subject, throwError } from "rxjs";
import { routes } from "../../app/app.routes";
import { ToolbarComponent } from "../../components/toolbar/toolbar.component";
import { GalleryPage, GalleryQuery, PublishedPlan } from "../../core/Gallery";
import { IJob, Role } from "../../core/Models";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { DialogService } from "../../services/DialogService";
import { fightServiceToken } from "../../services/fight/fight.service-provider";
import { gameServiceToken } from "../../services/game.service-provider";
import { LanguageService } from "../../services/LanguageService";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { GalleryComponent } from "./gallery.component";

@Component({ selector: "toolbar", template: "<ng-content></ng-content>" })
class ToolbarStubComponent {
  @Input() showHome = false;
  @Input() helpSection = "";
}

const job = (name: string, role: Role, slot = false): IJob => ({
  name, role, abilities: {}, icon: name + ".png", fullName: name + " full", ...(slot ? { slot: { jobs: ["WAR"] } } : {}),
});
const JOBS = [job("WAR", Role.Tank), job("AST", Role.Healer), job("NIN", Role.Melee)];
const SLOTS = [job("Tank", Role.Tank, true)];

const planOf = (id: string, change: Partial<PublishedPlan> = {}): PublishedPlan => ({
  id, title: "Plan " + id, description: null, owner: "Alice", reference: 101, fightName: "Vamp Fatale", jobs: ["WAR", "AST"], level: 100,
  attacks: 12, length: 754, likes: 3, liked: false, bookmarked: false, updatedSince: false, published: "2026-12-20T10:00:00Z",
  modified: "2026-12-24T10:00:00Z", mine: false, canRemove: false, removed: null, ...change,
});

describe("the page of published plans", () => {
  let auth: { authenticated: boolean; authenticatedChanged: EventEmitter<void> };
  let service: Record<string, jest.Mock>;
  let dialogs: { openLogin: jest.Mock; confirm: jest.Mock };
  let error: jest.Mock;
  let location: Location;
  let fixture: ComponentFixture<GalleryComponent>;
  let page: GalleryComponent;

  const answer = (items: PublishedPlan[], total = items.length, at = 0): Observable<GalleryPage> => of({ items, total, page: at, pageSize: 24 });
  /** What the server was asked for last. */
  const asked = (): [GalleryQuery, number] => service.getPublishedPlans.mock.calls.at(-1) as never;
  const element = () => fixture.nativeElement as HTMLElement;
  const settle = () => new Promise((resolve) => setTimeout(resolve));

  const open = (address = "/gallery") => {
    TestBed.configureTestingModule({
      imports: [GalleryComponent],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        provideNoopAnimations(),
        { provide: LocationStrategy, useClass: MockLocationStrategy },
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")) } },
        { provide: fightServiceToken, useValue: service },
        { provide: authenticationServiceToken, useValue: auth },
        { provide: gameServiceToken, useValue: {
          jobRegistry: { getJobs: () => JOBS, getSlots: () => SLOTS, getJob: (name: string) => [...JOBS, ...SLOTS].find((j) => j.name === name) },
        } },
        { provide: DialogService, useValue: dialogs },
        { provide: ScreenNotificationsService, useValue: { error } },
        LanguageService,
      ],
    });
    TestBed.overrideComponent(GalleryComponent, { remove: { imports: [ToolbarComponent] }, add: { imports: [ToolbarStubComponent] } });
    location = TestBed.inject(Location);
    const [path, query] = address.split("?");
    location.go(path, query);
    fixture = TestBed.createComponent(GalleryComponent);
    page = fixture.componentInstance;
    fixture.detectChanges();
    return element();
  };

  beforeEach(() => {
    localStorage.setItem("lang", "en");
    auth = { authenticated: true, authenticatedChanged: new EventEmitter<void>() };
    service = {
      getPublishedPlans: jest.fn(() => answer([planOf("a"), planOf("b", { mine: true })])),
      getPublishedFights: jest.fn(() => of([{ reference: 101, name: "Vamp Fatale", count: 2 }])),
      likePlan: jest.fn(() => of({ likes: 4, liked: true })),
      bookmarkPlan: jest.fn(() => of({ bookmarked: true })),
      unpublishPlan: jest.fn(() => of(undefined)),
    };
    dialogs = { openLogin: jest.fn(), confirm: jest.fn(() => Promise.resolve(true)) };
    error = jest.fn();
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    fixture?.destroy();
    jest.useRealTimers();
    jest.restoreAllMocks();
    localStorage.clear();
  });

  it("is a route of its own, before the one that takes any address for a plan", () => {
    const paths = routes.map((r) => r.path);
    expect(paths).toContain("gallery");
    expect(paths.indexOf("gallery")).toBeLessThan(paths.indexOf(":fightId"));
  });

  it("lists all plans, the most liked first, each a link to its copy", () => {
    const e = open();

    expect(asked()).toEqual([{ list: "all", fight: 0, with: [], without: [], q: "", sort: "top" }, 0]);
    const cards = [...e.querySelectorAll(".card")];
    expect(cards).toHaveLength(2);
    expect(cards[0].querySelector("a").getAttribute("href")).toBe("/a");
    expect(cards[0].textContent).toContain("Vamp Fatale");
    expect(cards[0].textContent).toContain("12:34");
    expect([...cards[0].querySelectorAll(".job-icon")].map((i) => i.getAttribute("alt"))).toEqual(["WAR full", "AST full"]);
    expect(cards[0].querySelector(".boss").getAttribute("src")).toContain("/101-icon.jpg");
  });

  it("leads to the published rotations", () => {
    expect(open().querySelector(".head .to-rotations").getAttribute("href")).toBe("/rotations");
  });

  it("leaves the place of a fight's picture empty when FFLogs has none", () => {
    const e = open();
    const picture = e.querySelector<HTMLImageElement>(".card .boss");

    picture.dispatchEvent(new Event("error"));

    expect(picture.style.visibility).toBe("hidden");
  });

  it("reads the filters from the address", () => {
    open("/gallery?list=bookmarked&fight=101&with=WAR,XYZ&without=AST&q=clean&sort=new");

    expect(asked()[0]).toEqual({ list: "bookmarked", fight: 101, with: ["WAR"], without: ["AST"], q: "clean", sort: "new" });
    expect(page.search).toBe("clean");
    expect(page.filterCount).toBe(4);
  });

  it("puts each filter in the address, and Back goes through them", () => {
    open();
    page.selectFight(101);
    page.cycleJob("WAR");
    page.selectSort("new");
    page.selectList("mine");
    expect(location.path()).toBe("/gallery?list=mine&fight=101&with=WAR&sort=new");
    expect(asked()[0]).toMatchObject({ list: "mine", fight: 101, with: ["WAR"], sort: "new" });

    (TestBed.inject(LocationStrategy) as MockLocationStrategy).simulatePopState("/gallery?fight=101&with=WAR");
    expect(asked()[0]).toMatchObject({ list: "all", fight: 101, with: ["WAR"], sort: "top" });
    expect(page.query).toEqual(asked()[0]);

    // Back out of the page is not for it to read
    const calls = service.getPublishedPlans.mock.calls.length;
    (TestBed.inject(LocationStrategy) as MockLocationStrategy).simulatePopState("/");
    expect(service.getPublishedPlans).toHaveBeenCalledTimes(calls);
  });

  it("asks nothing again for a filter that is set already", () => {
    open();
    const calls = service.getPublishedPlans.mock.calls.length;
    page.selectList("all");
    page.selectFight(null);
    expect(service.getPublishedPlans).toHaveBeenCalledTimes(calls);
  });

  it("takes a job in three steps, told by a mark and to screen readers", () => {
    const e = open();
    const chip = () => e.querySelector<HTMLButtonElement>('[data-job="WAR"]');
    const seen = () => [
      chip().className.includes("with ") || chip().classList.contains("with"),
      chip().classList.contains("without"),
      !!chip().querySelector(".chip-mark"),
      chip().getAttribute("aria-label"),
    ];
    expect(seen()).toEqual([false, false, false, "gallery.jobState.any"]);
    chip().click();
    fixture.detectChanges();
    expect(seen()).toEqual([true, false, true, "gallery.jobState.with"]);
    expect(asked()[0].with).toEqual(["WAR"]);
    chip().click();
    fixture.detectChanges();
    expect(seen()).toEqual([false, true, true, "gallery.jobState.without"]);
    expect(asked()[0]).toMatchObject({ with: [], without: ["WAR"] });
    chip().click();
    fixture.detectChanges();
    expect(seen()).toEqual([false, false, false, "gallery.jobState.any"]);
    // the role slots are offered with their role, before its jobs
    expect([...e.querySelectorAll(".role.tank .chip")].map((c) => c.getAttribute("data-job"))).toEqual(["Tank", "WAR"]);
  });

  it("asks for the search once the typing stops, without a step of its own for Back", () => {
    jest.useFakeTimers();
    open();
    const calls = service.getPublishedPlans.mock.calls.length;
    const go = jest.spyOn(location, "go");
    page.onSearch("cl");
    jest.advanceTimersByTime(200);
    page.onSearch("clean ");
    jest.advanceTimersByTime(399);
    expect(service.getPublishedPlans).toHaveBeenCalledTimes(calls);

    jest.advanceTimersByTime(1);
    expect(service.getPublishedPlans).toHaveBeenCalledTimes(calls + 1);
    expect(asked()[0].q).toBe("clean");
    expect(location.path()).toBe("/gallery?q=clean");
    expect(go).not.toHaveBeenCalled();
  });

  it("takes what is typed along with another filter", () => {
    jest.useFakeTimers();
    open();
    page.onSearch("clean");
    page.selectFight(101);
    expect(asked()[0]).toMatchObject({ q: "clean", fight: 101 });
    const calls = service.getPublishedPlans.mock.calls.length;
    jest.advanceTimersByTime(1000);
    expect(service.getPublishedPlans).toHaveBeenCalledTimes(calls);
  });

  it("keeps only the answer to the last question", () => {
    const slow = new Subject<GalleryPage>();
    open();
    service.getPublishedPlans.mockReturnValueOnce(slow);
    page.selectSort("new");
    page.selectSort("top");
    slow.next({ items: [planOf("late")], total: 1, page: 0, pageSize: 24 });
    expect(page.items.map((p) => p.id)).toEqual(["a", "b"]);
  });

  it("loads the next page under the first, a plan that moved down once", () => {
    service.getPublishedPlans.mockReturnValueOnce(answer([planOf("a"), planOf("b")], 3));
    const e = open();
    service.getPublishedPlans.mockReturnValueOnce(answer([planOf("b"), planOf("c")], 3, 1));
    e.querySelector<HTMLButtonElement>(".load-more").click();
    fixture.detectChanges();

    expect(asked()[1]).toBe(1);
    expect(page.items.map((p) => p.id)).toEqual(["a", "b", "c"]);
    expect(e.querySelector(".load-more")).toBeNull();
  });

  it("keeps the plans there are when the next page did not load, and asks again", () => {
    service.getPublishedPlans.mockReturnValueOnce(answer([planOf("a")], 2));
    open();
    service.getPublishedPlans.mockReturnValueOnce(throwError(() => new Error("offline")));
    page.loadMore();
    expect([page.items.length, page.moreFailed, page.state]).toEqual([1, true, "loaded"]);
    service.getPublishedPlans.mockReturnValueOnce(answer([planOf("c")], 2, 1));
    page.loadMore();
    expect([page.items.length, page.moreFailed]).toEqual([2, false]);
  });

  it("says what an empty list is, by the tab and the filters", () => {
    service.getPublishedPlans.mockReturnValue(answer([]));
    const e = open();
    const said = () => {
      fixture.detectChanges();
      return e.querySelector(".results .empty-text").textContent.trim();
    };
    expect(said()).toBe("gallery.empty.all");
    page.selectList("bookmarked");
    expect(said()).toBe("gallery.empty.bookmarked");
    page.selectList("mine");
    expect(said()).toBe("gallery.empty.mine");
    page.cycleJob("WAR");
    expect(said()).toBe("gallery.empty.filtered");
    page.clearFilters();
    expect(said()).toBe("gallery.empty.mine");
    expect(location.path()).toBe("/gallery?list=mine");
  });

  it("offers to try again when the list did not load", () => {
    service.getPublishedPlans.mockReturnValueOnce(throwError(() => new Error("offline")));
    const e = open();
    expect(page.state).toBe("failed");
    e.querySelector<HTMLButtonElement>(".retry").click();
    expect(page.state).toBe("loaded");
  });

  it("asks a visitor to sign in for Bookmarked and Mine, and lists them once signed in", () => {
    auth.authenticated = false;
    const e = open("/gallery?list=mine");
    expect(service.getPublishedPlans).not.toHaveBeenCalled();
    e.querySelector<HTMLButtonElement>(".sign-in").click();
    expect(dialogs.openLogin).toHaveBeenCalledTimes(1);

    auth.authenticated = true;
    auth.authenticatedChanged.emit();
    expect(asked()[0].list).toBe("mine");
    expect(page.state).toBe("loaded");
  });

  it("asks to sign in when the sign-in has ended on the server", () => {
    service.getPublishedPlans.mockReturnValueOnce(throwError(() => ({ status: 401 })));
    open("/gallery?list=bookmarked");
    expect(page.state).toBe("signIn");
  });

  it("likes and bookmarks on a card, not the user's own plan", async () => {
    const e = open();
    const [card, own] = [...e.querySelectorAll(".card")];
    card.querySelector<HTMLButtonElement>(".like").click();
    await settle();
    expect(service.likePlan).toHaveBeenCalledWith("a", true);
    expect(page.items[0]).toMatchObject({ likes: 4, liked: true });
    fixture.detectChanges();
    card.querySelector<HTMLButtonElement>(".bookmark").click();
    await settle();
    expect(service.bookmarkPlan).toHaveBeenCalledWith("a", true);
    expect(page.items[0].bookmarked).toBe(true);
    expect(own.querySelector(".like")).toBeNull();
    expect(own.querySelector(".likes").textContent).toContain("3");
  });

  it("asks a visitor to sign in for a like, and says when one did not work", async () => {
    auth.authenticated = false;
    open();
    await page.like(page.items[0]);
    expect(dialogs.openLogin).toHaveBeenCalled();
    expect(service.likePlan).not.toHaveBeenCalled();

    auth.authenticated = true;
    service.bookmarkPlan.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    await page.bookmark(page.items[0]);
    expect(error).toHaveBeenCalledWith("gallery.failed");
    expect([page.items[0].bookmarked, page.busyId]).toEqual([false, null]);
  });

  it("unpublishes the user's own plan after asking, and takes it off the list", async () => {
    open("/gallery?list=mine");
    dialogs.confirm.mockResolvedValueOnce(false);
    await page.unpublish(page.items[1]);
    expect(service.unpublishPlan).not.toHaveBeenCalled();

    await page.unpublish(page.items[1]);
    expect(service.unpublishPlan).toHaveBeenCalledWith("b");
    expect(page.items.map((p) => p.id)).toEqual(["a"]);
    expect(service.getPublishedFights).toHaveBeenCalledTimes(2);
  });

  it("tells a bookmarked plan updated since, and why a moderator removed one", () => {
    service.getPublishedPlans.mockReturnValue(answer([
      planOf("a", { bookmarked: true, updatedSince: true }),
      planOf("b", { mine: true, removed: { reason: "Names", date: "2026-12-24T10:00:00Z" } }),
    ]));
    const e = open("/gallery?list=bookmarked");
    expect(e.querySelectorAll(".updated")).toHaveLength(1);
    expect(e.querySelector(".removed").textContent).toContain("gallery.removed");
    page.selectList("all");
    fixture.detectChanges();
    expect(e.querySelectorAll(".updated")).toHaveLength(0);
  });
});
