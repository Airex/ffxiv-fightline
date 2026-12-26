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
import { IJob, Role } from "../../core/Models";
import { formatPreview, PublishedRotation, RotationGalleryPage, RotationGalleryQuery } from "../../core/RotationGallery";
import { phoneWindow } from "../../helpers/phone.testing";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { DialogService } from "../../services/DialogService";
import { gameServiceToken } from "../../services/game.service-provider";
import { LanguageService } from "../../services/LanguageService";
import { rotationGalleryServiceToken } from "../../services/rotationGallery/rotationGallery.service-provider";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { RotationGalleryComponent, VIEW_KEY } from "./rotationGallery.component";

// the project has no @types/node: what the specs use of Node
declare const __dirname: string;
declare function require(id: string): any;

@Component({ selector: "toolbar", template: "<ng-content></ng-content><ng-content select='[right]'></ng-content>" })
class ToolbarStubComponent {
  @Input() showHome = false;
  @Input() helpSection = "";
}

const job = (name: string, role: Role): IJob => ({ name, role, abilities: {}, icon: name + ".png", fullName: name + " full" });
// WAR after DRK and a job the planner does not know: the picker has the planner's jobs in its order
const JOBS = [job("DRK", Role.Tank), job("WAR", Role.Tank), job("AST", Role.Healer), job("NIN", Role.Melee), job("BLU", Role.Caster)];
const PREVIEW = formatPreview({ before: [{ icon: "tbn.png", at: -3, gcd: false }], steps: [{ icon: "slash.png", gcd: true }] });

const rotationOf = (id: string, change: Partial<PublishedRotation> = {}): PublishedRotation => ({
  id, title: "Rotation " + id, description: null, owner: "Alice", job: "DRK", level: 100, preview: PREVIEW, pps: 812.4, gcd: 250, opener: 31,
  loop: 120, buffs: false, likes: 3, liked: false, bookmarked: false, updatedSince: false, published: "2026-12-20T10:00:00Z",
  modified: "2026-12-24T10:00:00Z", mine: false, canRemove: false, removed: null, ...change,
});

const ALL: RotationGalleryQuery = { list: "all", job: "", q: "", sort: "top" };

describe("the page of published rotations", () => {
  let auth: { authenticated: boolean; authenticatedChanged: EventEmitter<void> };
  let service: Record<string, jest.Mock>;
  let dialogs: { openLogin: jest.Mock; confirm: jest.Mock };
  let error: jest.Mock;
  let location: Location;
  let fixture: ComponentFixture<RotationGalleryComponent>;
  let page: RotationGalleryComponent;

  const answer = (items: PublishedRotation[], total = items.length, at = 0): Observable<RotationGalleryPage> =>
    of({ items, total, page: at, pageSize: 24 });
  /** What the server was asked for last. */
  const asked = (): [RotationGalleryQuery, number] => service.list.mock.calls.at(-1) as never;
  const element = () => fixture.nativeElement as HTMLElement;
  const stage = () => element().querySelector(".stage");
  const jobButton = (name: string) => element().querySelector<HTMLButtonElement>(`[data-job="${name}"]`);
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };

  const open = (address = "/rotations") => {
    TestBed.configureTestingModule({
      imports: [RotationGalleryComponent],
      providers: [
        provideRouter([]),
        provideTranslateService(),
        provideNoopAnimations(),
        { provide: LocationStrategy, useClass: MockLocationStrategy },
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")) } },
        { provide: rotationGalleryServiceToken, useValue: service },
        { provide: authenticationServiceToken, useValue: auth },
        { provide: gameServiceToken, useValue: { jobRegistry: { getJobs: () => JOBS, getJob: (name: string) => JOBS.find((j) => j.name === name) } } },
        { provide: DialogService, useValue: dialogs },
        { provide: ScreenNotificationsService, useValue: { error } },
        LanguageService,
      ],
    });
    TestBed.overrideComponent(RotationGalleryComponent, { remove: { imports: [ToolbarComponent] }, add: { imports: [ToolbarStubComponent] } });
    location = TestBed.inject(Location);
    const [path, query] = address.split("?");
    location.go(path, query);
    fixture = TestBed.createComponent(RotationGalleryComponent);
    page = fixture.componentInstance;
    fixture.detectChanges();
    return element();
  };

  beforeEach(() => {
    localStorage.setItem("lang", "en");
    auth = { authenticated: true, authenticatedChanged: new EventEmitter<void>() };
    service = {
      list: jest.fn(() => answer([rotationOf("a"), rotationOf("b", { mine: true })])),
      jobs: jest.fn(() => of([{ job: "DRK", count: 2 }])),
      like: jest.fn(() => of({ likes: 4, liked: true })),
      bookmark: jest.fn(() => of({ bookmarked: true })),
      unpublish: jest.fn(() => of(undefined)),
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
    expect(paths).toContain("rotations");
    expect(paths.indexOf("rotations")).toBeLessThan(paths.indexOf(":fightId"));
    // and the page of one of them
    expect(paths).toContain("rotations/:id");
  });

  it("loads nothing of the planner by itself but the list of its jobs and of the browser's rotations", () => {
    const fs = require("fs");
    const path = require("path");
    const seen = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) {
        return;
      }
      seen.add(file);
      for (const m of (fs.readFileSync(file, "utf8") as string).matchAll(/^(?:import|export)\s+(?!type\b)[^;]*?from\s+["'](\.[^"']+)["']/gm)) {
        const found = [m[1] + ".ts", m[1] + "/index.ts"].map((f) => path.resolve(path.dirname(file), f)).find((f) => fs.existsSync(f));
        // the game's service is loaded with every page, and has the names of the party buffs with it
        if (found && !found.endsWith("game-ffxiv.service.ts")) {
          visit(found);
        }
      }
    };
    visit(path.join(__dirname, "rotationGallery.component.ts"));
    const planner = [...seen].map((f) => f.replace(/\\/g, "/")).filter((f) => f.includes("/core/Rotation/") || f.includes("/pages/rotation/"));
    expect(planner.map((f) => f.split("/").pop()).sort()).toEqual(["jobNames.ts", "library.ts"]);
  });

  it("lists all rotations as rows, the most liked first, each a link to its page", () => {
    const e = open();
    expect(asked()).toEqual([ALL, 0]);
    const rows = [...e.querySelectorAll("published-rotation .item.rows")];
    expect(rows).toHaveLength(2);
    expect(rows[0].querySelector("a").getAttribute("href")).toBe("/rotations/a");
    expect(rows[0].textContent).toContain("812.4");
    expect(rows[0].querySelectorAll("rotation-rail img")).toHaveLength(2);
  });

  it("draws the first of them large at the top, playing, without asking twice", () => {
    const e = open();
    expect(service.list).toHaveBeenCalledTimes(1);
    expect(e.querySelector(".feat-title").textContent).toBe("rotationGallery.mostLiked");
    expect(e.querySelector(".feat-open").getAttribute("href")).toBe("/rotations/a");
    expect(e.querySelector(".feat-open").textContent).toBe("publishedRotation.open");
    expect(e.querySelector(".feat .rail.play")).not.toBeNull();
    expect(e.querySelector(".feat .time").textContent).toBe("-3");
  });

  it("shows the description of the most liked one under its title as text, and nothing without one", () => {
    const description = '<img src=x onerror="alert(1)">';
    service.list.mockReturnValueOnce(answer([rotationOf("a", { description })]));
    const line = open().querySelector<HTMLElement>(".feat-line + .feat-description");
    expect([line.textContent, line.title, line.children.length]).toEqual([description, description, 0]);
    page.load();
    fixture.detectChanges();
    expect(element().querySelector(".feat-line")).not.toBeNull();
    expect(element().querySelector(".feat-description")).toBeNull();
  });

  it("asks for the most liked one on its own when the list is another, once", () => {
    service.list.mockImplementation((query: RotationGalleryQuery) => answer([rotationOf(query.sort === "top" && !query.q ? "top" : "x")]));
    const e = open("/rotations?sort=new");
    expect(service.list.mock.calls.map(([q]) => q)).toEqual([ALL, { ...ALL, sort: "new" }]);
    expect(e.querySelector(".feat-open").getAttribute("href")).toBe("/rotations/top");
    page.selectList("mine");
    expect(service.list).toHaveBeenCalledTimes(3);
  });

  it("shows only its text at the top when nothing is published", () => {
    service.list.mockReturnValue(answer([]));
    service.jobs.mockReturnValue(of([]));
    const e = open();
    fixture.detectChanges();
    expect(e.querySelector(".lead")).not.toBeNull();
    expect(e.querySelector(".feat, .feat-line, .feat-wait, .jobs")).toBeNull();
    expect(e.querySelector(".empty-text").textContent.trim()).toBe("rotationGallery.empty.all");
  });

  it("offers the planner's jobs by role, those without a published rotation dimmed", () => {
    const e = open();
    expect([...e.querySelectorAll("[data-job]")].map((b) => b.getAttribute("data-job"))).toEqual(["WAR", "DRK", "AST", "NIN"]);
    expect(e.querySelectorAll(".jobs-group.tank .job")).toHaveLength(2);
    expect([jobButton("DRK").classList.contains("none"), jobButton("WAR").classList.contains("none")]).toEqual([false, true]);
    expect(jobButton("DRK").getAttribute("aria-label")).toBe("rotationGallery.jobCount");
    // one stop for the Tab key
    expect([...e.querySelectorAll('.jobs [tabindex="0"]')].map((b) => b.className)).toEqual([expect.stringContaining("all")]);
  });

  it("writes a job picked in the address, lists its rotations and folds the top; Back unfolds it", () => {
    open();
    expect(stage().classList).not.toContain("folded");
    jobButton("WAR").click();
    fixture.detectChanges();
    expect(location.path()).toBe("/rotations?job=WAR");
    expect(asked()[0]).toEqual({ ...ALL, job: "WAR" });
    expect(stage().classList).toContain("folded");
    expect(element().querySelector(".fold").hasAttribute("inert")).toBe(true);
    expect(jobButton("WAR").getAttribute("aria-checked")).toBe("true");

    (TestBed.inject(LocationStrategy) as MockLocationStrategy).simulatePopState("/rotations");
    fixture.detectChanges();
    expect(asked()[0]).toEqual(ALL);
    expect(stage().classList).not.toContain("folded");
    expect(element().querySelector(".fold").hasAttribute("inert")).toBe(false);

    // Back out of the page is not for it to read
    const calls = service.list.mock.calls.length;
    (TestBed.inject(LocationStrategy) as MockLocationStrategy).simulatePopState("/");
    expect(service.list).toHaveBeenCalledTimes(calls);
  });

  it("asks for the most liked one only once the top is unfolded", () => {
    open("/rotations?job=DRK");
    expect(service.list.mock.calls.map(([q]) => q)).toEqual([{ ...ALL, job: "DRK" }]);
    expect(element().querySelector(".feat-line")).toBeNull();
    page.selectJob("");
    fixture.detectChanges();
    expect(service.list).toHaveBeenCalledTimes(2);
    expect(element().querySelector(".feat-line")).not.toBeNull();
  });

  it("goes through the jobs with the arrow keys, without a step of its own for Back", () => {
    open();
    const go = jest.spyOn(location, "go");
    const press = (key: string) => {
      (document.activeElement as HTMLElement).dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
      fixture.detectChanges();
    };
    document.body.appendChild(element());
    element().querySelector<HTMLElement>(".job.all").focus();
    press("ArrowRight");
    expect([page.query.job, document.activeElement]).toEqual(["WAR", jobButton("WAR")]);
    press("ArrowRight");
    expect(page.query.job).toBe("DRK");
    press("ArrowLeft");
    press("ArrowLeft");
    // from the first to the last
    press("ArrowLeft");
    expect(page.query.job).toBe("NIN");
    expect(location.path()).toBe("/rotations?job=NIN");
    expect(go).not.toHaveBeenCalled();
    press("a");
    expect(page.query.job).toBe("NIN");
  });

  it("switches between rows and cards, and remembers it in this browser", () => {
    const e = open();
    e.querySelector<HTMLButtonElement>('[data-view="cards"]').click();
    fixture.detectChanges();
    expect(e.querySelectorAll("published-rotation .item.cards")).toHaveLength(2);
    expect(localStorage.getItem(VIEW_KEY)).toBe("cards");
    fixture.destroy();
    TestBed.resetTestingModule();

    expect(open().querySelectorAll("published-rotation .item.cards")).toHaveLength(2);
    page.selectView("rows");
    fixture.detectChanges();
    expect(element().querySelectorAll("published-rotation .item.rows")).toHaveLength(2);
    expect(localStorage.getItem("rotationGalleryView")).toBe("rows");
  });

  it("asks for the search once the typing stops, without a step of its own for Back", () => {
    jest.useFakeTimers();
    open();
    const calls = service.list.mock.calls.length;
    const go = jest.spyOn(location, "go");
    page.onSearch("st");
    jest.advanceTimersByTime(200);
    page.onSearch("standard ");
    jest.advanceTimersByTime(399);
    expect(service.list).toHaveBeenCalledTimes(calls);
    jest.advanceTimersByTime(1);
    expect(asked()[0]).toEqual({ ...ALL, q: "standard" });
    expect(location.path()).toBe("/rotations?q=standard");
    expect(go).not.toHaveBeenCalled();
    // what is typed goes along with another filter
    page.onSearch("late");
    page.selectSort("new");
    expect(asked()[0]).toEqual({ ...ALL, q: "late", sort: "new" });
  });

  it("keeps only the answer to the last question", () => {
    const slow = new Subject<RotationGalleryPage>();
    open();
    service.list.mockReturnValueOnce(slow);
    page.selectSort("new");
    page.selectSort("top");
    slow.next({ items: [rotationOf("late")], total: 1, page: 0, pageSize: 24 });
    expect(page.items.map((r) => r.id)).toEqual(["a", "b"]);
  });

  it("loads the next page under the first, a rotation that moved down once", () => {
    service.list.mockReturnValueOnce(answer([rotationOf("a"), rotationOf("b")], 3));
    const e = open();
    service.list.mockReturnValueOnce(throwError(() => new Error("offline")));
    page.loadMore();
    expect([page.items.length, page.moreFailed, page.state]).toEqual([2, true, "loaded"]);
    service.list.mockReturnValueOnce(answer([rotationOf("b"), rotationOf("c")], 3, 1));
    fixture.detectChanges();
    e.querySelector<HTMLButtonElement>(".load-more").click();
    fixture.detectChanges();
    expect(asked()[1]).toBe(1);
    expect(page.items.map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(e.querySelector(".load-more")).toBeNull();
  });

  it("says what an empty list is, by the tab, the job and the text", () => {
    service.list.mockReturnValue(answer([]));
    const e = open();
    const said = () => {
      fixture.detectChanges();
      return e.querySelector(".results .empty-text").textContent.trim();
    };
    expect(said()).toBe("rotationGallery.empty.all");
    page.selectJob("DRK");
    expect(said()).toBe("rotationGallery.empty.job");
    page.selectList("mine");
    expect(said()).toBe("rotationGallery.empty.filtered");
    page.selectJob("");
    expect(said()).toBe("rotationGallery.empty.mine");
    page.selectList("bookmarked");
    expect(said()).toBe("rotationGallery.empty.bookmarked");
    page.selectList("all");
    page.onSearch("x");
    page.takeSearch();
    expect(said()).toBe("rotationGallery.empty.filtered");
  });

  it("offers to try again when the list did not load", () => {
    service.list.mockReturnValueOnce(throwError(() => new Error("offline")));
    const e = open();
    expect(page.state).toBe("failed");
    expect(e.querySelector(".feat-wait")).toBeNull();
    e.querySelector<HTMLButtonElement>(".retry").click();
    expect(page.state).toBe("loaded");
  });

  it("asks a visitor to sign in for Bookmarked and Mine, and lists them once signed in", () => {
    auth.authenticated = false;
    const e = open("/rotations?list=mine");
    // only the most liked one, which everyone sees
    expect(service.list.mock.calls.map(([q]) => q)).toEqual([ALL]);
    expect(e.querySelector(".results .empty-text").textContent.trim()).toBe("rotationGallery.signIn.mine");
    e.querySelector<HTMLButtonElement>(".sign-in").click();
    expect(dialogs.openLogin).toHaveBeenCalledTimes(1);

    auth.authenticated = true;
    auth.authenticatedChanged.emit();
    expect(asked()[0].list).toBe("mine");
    expect(page.state).toBe("loaded");

    service.list.mockReturnValueOnce(throwError(() => ({ status: 401 })));
    page.selectList("bookmarked");
    expect(page.state).toBe("signIn");
  });

  it("likes and bookmarks a rotation, on its row and at the top", async () => {
    const e = open();
    e.querySelector<HTMLButtonElement>(".act.like").click();
    await settle();
    expect(service.like).toHaveBeenCalledWith("a", true);
    expect(e.querySelector(".act.like").textContent).toContain("4");
    expect(page.featured).toMatchObject({ likes: 4, liked: true });
    e.querySelector<HTMLButtonElement>(".act.bookmark").click();
    await settle();
    expect(service.bookmark).toHaveBeenCalledWith("a", true);
    expect(e.querySelector(".act.bookmark").getAttribute("aria-pressed")).toBe("true");
  });

  it("asks a visitor to sign in for a like, and says when one did not work", async () => {
    auth.authenticated = false;
    const e = open();
    e.querySelector<HTMLButtonElement>(".act.like").click();
    expect(dialogs.openLogin).toHaveBeenCalledTimes(1);
    expect(service.like).not.toHaveBeenCalled();

    auth.authenticated = true;
    service.bookmark.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    await page.bookmark(page.items[0]);
    expect(error).toHaveBeenCalledWith("gallery.failed");
    expect([page.items[0].bookmarked, page.busyId]).toEqual([false, null]);
  });

  it("changes one rotation at a time", async () => {
    open();
    const slow = new Subject<{ likes: number; liked: boolean }>();
    service.like.mockReturnValueOnce(slow);
    const first = page.like(page.items[0]);
    await page.bookmark(page.items[1]);
    expect(service.bookmark).not.toHaveBeenCalled();
    slow.next({ likes: 4, liked: true });
    slow.complete();
    await first;
    expect(page.busyId).toBeNull();
  });

  it("unpublishes the user's own rotation after asking, and takes it off the list and the top", async () => {
    service.list.mockReturnValue(answer([rotationOf("b", { mine: true }), rotationOf("a")]));
    open();
    dialogs.confirm.mockResolvedValueOnce(false);
    await page.unpublish(page.items[0]);
    expect(service.unpublish).not.toHaveBeenCalled();

    service.list.mockReturnValue(answer([rotationOf("a")]));
    await page.unpublish(page.items[0]);
    expect(dialogs.confirm).toHaveBeenLastCalledWith(
      "dialog.publishRotation.unpublishTitle", "dialog.publishRotation.unpublishContent", "dialog.publish.unpublish");
    expect(service.unpublish).toHaveBeenCalledWith("b");
    expect([page.items.map((r) => r.id), page.total, page.featured.id]).toEqual([["a"], 1, "a"]);
    expect(service.jobs).toHaveBeenCalledTimes(2);
  });

  it("tells of an update only among the bookmarks", () => {
    service.list.mockReturnValue(answer([rotationOf("a", { bookmarked: true, updatedSince: true })]));
    const e = open("/rotations?list=bookmarked");
    expect(e.querySelectorAll(".tag.updated")).toHaveLength(1);
    page.selectList("all");
    fixture.detectChanges();
    expect(e.querySelectorAll(".tag.updated")).toHaveLength(0);
  });

  it("shows a title with markup in it as text, on its row and at the top, and a row without a rail for a preview it cannot read", () => {
    const title = '<img src=x onerror="alert(1)">';
    service.list.mockReturnValue(answer([rotationOf("a", { title, preview: "{" })]));
    const e = open();
    expect(e.querySelector(".card-link").textContent).toBe(title);
    expect(e.querySelector('img[src="x"]')).toBeNull();
    expect(e.querySelector("published-rotation")).not.toBeNull();
    expect(e.querySelector("rotation-rail")).toBeNull();
    expect(e.querySelector(".feat-line")).not.toBeNull();
  });

  it("leads to the planner and to the published plans", () => {
    const e = open();
    expect([...e.querySelectorAll(".links a")].map((a) => a.getAttribute("href"))).toEqual(["/rotation", "/gallery"]);
  });

  describe("on a phone", () => {
    let win: ReturnType<typeof phoneWindow>;
    beforeEach(() => (win = phoneWindow(true)));
    afterEach(() => win.restore());

    it("has only its title and the jobs at the top, and does not ask for the most liked one", () => {
      const e = open("/rotations?sort=new");
      expect(service.list.mock.calls.map(([q]) => q)).toEqual([{ ...ALL, sort: "new" }]);
      expect(stage().classList).toContain("folded");
      expect(e.querySelector(".headline")).not.toBeNull();
      expect(e.querySelector(".fold, .lead, .feat, .feat-line, .feat-open, .feat-wait")).toBeNull();
      // nor when the list on screen has it
      page.selectSort("top");
      fixture.detectChanges();
      expect(service.list).toHaveBeenCalledTimes(2);
      expect(e.querySelector(".lead, .feat-line")).toBeNull();
      expect(e.querySelectorAll("published-rotation")).toHaveLength(2);
    });

    it("picks a job as before; the names of the roles are read out", () => {
      const e = open();
      expect([...e.querySelectorAll(".jobs .job")].map((b) => b.getAttribute("data-job"))).toEqual([null, "WAR", "DRK", "AST", "NIN"]);
      expect([...e.querySelectorAll(".jobs-name")].map((n) => n.getAttribute("aria-hidden"))).toEqual([null, null, null]);
      jobButton("DRK").click();
      fixture.detectChanges();
      expect(location.path()).toBe("/rotations?job=DRK");
      expect(jobButton("DRK").getAttribute("aria-checked")).toBe("true");
      jobButton("DRK").dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      fixture.detectChanges();
      expect(location.path()).toBe("/rotations?job=AST");
    });

    it("scrolls the row to the job of the address and to one picked, not to one in sight", () => {
      // jobs 50 px apart in a row 200 px wide
      jest.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
        const row = this.closest<HTMLElement>(".jobs");
        const at = this === row || !row ? 0 : [...row.querySelectorAll(".job")].indexOf(this) * 50 - row.scrollLeft;
        return { left: at, right: at + (this === row ? 200 : 40) } as DOMRect;
      });
      const e = open("/rotations?job=NIN");
      const row = e.querySelector<HTMLElement>(".jobs");
      // NIN ends at 240: it and the 48 px beside it
      expect(row.scrollLeft).toBe(88);
      page.selectJob("AST");
      fixture.detectChanges();
      expect(row.scrollLeft).toBe(88);
      page.selectJob("WAR");
      fixture.detectChanges();
      expect(row.scrollLeft).toBe(2);
      // a scroll by hand stays
      row.scrollLeft = 70;
      fixture.detectChanges();
      expect(row.scrollLeft).toBe(70);
    });

    it("asks for the most liked one once the window is wider, once, and listens no more when it is left", () => {
      const e = open("/rotations?sort=new");
      win.change(false);
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
      expect(service.list.mock.calls.map(([q]) => q)).toEqual([{ ...ALL, sort: "new" }, ALL]);
      expect(stage().classList).not.toContain("folded");
      expect(e.querySelector(".lead")).not.toBeNull();
      expect(e.querySelector(".feat-line")).not.toBeNull();
      win.change(true);
      win.change(false);
      expect(service.list).toHaveBeenCalledTimes(2);
      expect(win.listeners).toBe(1);
      fixture.destroy();
      expect(win.listeners).toBe(0);
    });

    it("does not ask twice when it gets wider while the list with the most liked one is on its way", () => {
      const slow = new Subject<RotationGalleryPage>();
      service.list.mockReturnValueOnce(slow);
      open();
      win.change(false);
      slow.next({ items: [rotationOf("a")], total: 1, page: 0, pageSize: 24 });
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
      expect(service.list).toHaveBeenCalledTimes(1);
      expect(element().querySelector(".feat-line")).not.toBeNull();
    });
  });
});
