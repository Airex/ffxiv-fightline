import { Component, EventEmitter, Input, NgZone } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { ActivatedRoute, convertToParamMap, ParamMap, provideRouter, Router } from "@angular/router";
import { provideTranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { BehaviorSubject, NEVER, Observable, of, Subject } from "rxjs";
import { ToolbarComponent } from "../../components/toolbar/toolbar.component";
import { Role } from "../../core/Models";
import { loadRotationJob } from "../../core/Rotation/jobs";
import { RotationDoc } from "../../core/Rotation/model";
import { simulate } from "../../core/Rotation/simulate";
import { DRK, exampleOf, rotationOf } from "../../core/Rotation/testing";
import { PublishedRotation } from "../../core/RotationGallery";
import type { ReasonDialogData } from "../../dialogs/reasonDialog/reasonDialog.component";
import { phoneWindow } from "../../helpers/phone.testing";
import { authenticationServiceToken } from "../../services/authentication/authentication.service-provider";
import { DialogService } from "../../services/DialogService";
import { FeedbackService } from "../../services/FeedbackService";
import { gameServiceToken } from "../../services/game.service-provider";
import { LanguageService } from "../../services/LanguageService";
import { rotationGalleryServiceToken } from "../../services/rotationGallery/rotationGallery.service-provider";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { FIRST_SHARES, OPENER_VIEW_KEY, PublishedRotationPageComponent } from "./publishedRotationPage.component";

const ID = "a".repeat(32);
const OTHER = "b".repeat(32);

@Component({ selector: "toolbar", template: "<ng-content></ng-content><ng-content select='[right]'></ng-content>" })
class ToolbarStubComponent {
  @Input() showHome = false;
  @Input() helpSection = "";
}

const rotationWith = (change: Partial<PublishedRotation> = {}): PublishedRotation => ({
  id: ID, title: "Standard opener", description: null, owner: "Alice", job: "DRK", level: 100, preview: "{}", pps: 1, gcd: 999, opener: 1,
  loop: 0, buffs: false, likes: 7, liked: false, bookmarked: false, updatedSince: false, published: "2026-12-20T10:00:00Z",
  modified: "2026-12-24T10:00:00Z", mine: false, canRemove: false, removed: null, ...change,
});

/** The server's refusal: it comes a moment later, as every answer of a server does. */
const refusal = (status: number) => new Observable<never>((observer) => {
  setTimeout(() => observer.error({ status }));
});

describe("the page of a published rotation", () => {
  let auth: { authenticated: boolean; authenticatedChanged: EventEmitter<void> };
  let service: Record<string, jest.Mock>;
  let dialogs: { openLogin: jest.Mock; openReason: jest.Mock; confirm: jest.Mock };
  let notification: { success: jest.Mock; error: jest.Mock; warn: jest.Mock };
  let feedback: boolean;
  let params: BehaviorSubject<ParamMap>;
  let navigate: jest.SpyInstance;
  let doc: RotationDoc;
  let fixture: ComponentFixture<PublishedRotationPageComponent>;
  let page: PublishedRotationPageComponent;

  const element = () => fixture.nativeElement as HTMLElement;
  const text = (selector: string) => element().querySelector(selector)?.textContent.replace(/\s+/g, " ").trim();
  const button = (name: string) => element().querySelector<HTMLButtonElement>("button." + name);
  const settle = async () => {
    // the job's data is loaded, then the rotation is played
    for (let i = 0; i < 5; i++) {
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };
  /** The items of the menu, once it is opened. */
  const menu = async () => {
    button("more").click();
    // the dropdown waits a moment, in case the click is one of two
    await new Promise((resolve) => setTimeout(resolve, 200));
    await settle();
    return [...document.querySelectorAll<HTMLElement>(".cdk-overlay-container li[nz-menu-item]")];
  };
  /** The server has the rotation. */
  const serve = (change: Partial<PublishedRotation> = {}, data = JSON.stringify(doc)) =>
    service.get.mockImplementation((id: string) => of({ rotation: rotationWith({ id, ...change }), data }));

  const open = async (id = ID) => {
    TestBed.resetTestingModule();
    params = new BehaviorSubject(convertToParamMap({ id }));
    TestBed.configureTestingModule({
      imports: [PublishedRotationPageComponent],
      providers: [
        provideRouter([]), provideTranslateService(), provideNoopAnimations(), LanguageService,
        { provide: ActivatedRoute, useValue: { paramMap: params } },
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")) } },
        { provide: rotationGalleryServiceToken, useValue: service },
        { provide: authenticationServiceToken, useValue: auth },
        { provide: gameServiceToken, useValue: { jobRegistry: {
          getJob: (name: string) => (name === "DRK"
            ? { name, role: Role.Tank, icon: "drk.png", fullName: "Dark Knight", fullNameTranslation: { en: "Dark Knight", de: "Dunkelritter" } }
            : undefined),
          getAbilityForJob: (_job: string, name: string) => ({ name, translation: { en: name, de: name + " (de)" } }),
        } } },
        { provide: DialogService, useValue: dialogs },
        { provide: FeedbackService, useValue: { enabled: () => Promise.resolve(feedback) } },
        { provide: ScreenNotificationsService, useValue: notification },
      ],
    });
    TestBed.overrideComponent(PublishedRotationPageComponent, { remove: { imports: [ToolbarComponent] }, add: { imports: [ToolbarStubComponent] } });
    navigate = jest.spyOn(TestBed.inject(Router), "navigate").mockResolvedValue(true);
    fixture = TestBed.createComponent(PublishedRotationPageComponent);
    page = fixture.componentInstance;
    fixture.detectChanges();
    await settle();
    return element();
  };

  beforeAll(async () => {
    // what draws the notes, loaded with the first of them: here before, so that no test waits for it
    await import("../../components/planNotes/planNotes.markdown");
    const job = await loadRotationJob("DRK");
    const steps = [
      DRK.hardSlash, DRK.edge, DRK.syphon, DRK.souleater,
      DRK.hardSlash, DRK.carve, DRK.syphon, DRK.livingShadow, DRK.souleater, DRK.saltedEarth, DRK.shadowbringer,
    ];
    doc = { ...rotationOf(job, steps, 4), prepull: [{ a: DRK.tbn, at: -3 }] };
    doc.settings = { ...doc.settings, fight: 300 };
  });

  beforeEach(() => {
    localStorage.setItem("lang", "en");
    auth = { authenticated: true, authenticatedChanged: new EventEmitter<void>() };
    service = {
      get: jest.fn(),
      like: jest.fn(() => of({ likes: 8, liked: true })),
      bookmark: jest.fn(() => of({ bookmarked: true })),
      seen: jest.fn(() => of(undefined)),
      complain: jest.fn(() => of(undefined)),
      unpublish: jest.fn(() => of(undefined)),
    };
    serve();
    // the dialog sends the reason itself, and closes with it
    const send = async (data: ReasonDialogData) => {
      await data.send("Names in it");
      return "Names in it";
    };
    dialogs = { openLogin: jest.fn(), openReason: jest.fn(send), confirm: jest.fn(() => Promise.resolve(true)) };
    notification = { success: jest.fn(), error: jest.fn(), warn: jest.fn() };
    feedback = true;
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => {
    fixture?.destroy();
    jest.restoreAllMocks();
    localStorage.clear();
  });

  describe("shows the rotation", () => {
    it("with its title, whose it is, and the numbers of the rotation itself", async () => {
      serve({ description: "Holds both <b>charges</b>" });
      const e = await open();
      expect(service.get).toHaveBeenCalledWith(ID);
      expect(text("h1")).toBe("Standard opener");
      expect(e.querySelector(".crest").getAttribute("src")).toBe("drk.png");
      expect(text(".by")).toBe("rotationGallery.byrotationGallery.updated");
      expect(e.querySelector(".description").textContent).toBe("Holds both <b>charges</b>");
      expect(e.querySelector(".say")).toBeNull();

      // not the numbers it was published with
      const result = simulate(await loadRotationJob("DRK"), doc);
      const number = (value: number, digits: number) =>
        new Intl.NumberFormat("en", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
      expect(text(".num.main b")).toBe(number(result.total.pps, 1));
      expect(text(".num.dps b")).toBe("≈ " + number(result.total.dps, 0));
      expect(text(".num.gcd b")).toBe("2.50");
      expect(text(".num.opener b")).toBe(Math.round(result.opener.to) + " s");
      expect(text(".num.loop b")).toBe(Math.round(result.loop.period) + " s");
      expect(e.querySelector(".tag")).toBeNull();
    });

    it("with a title that has markup in it as text", async () => {
      const title = '<img src=x onerror="alert(1)">';
      serve({ title });
      const e = await open();
      expect(e.querySelector("h1").textContent).toBe(title);
      expect(e.querySelector('img[src="x"]')).toBeNull();
    });

    it("with its opener as a chart without a title, and one pass of its loop as icons with their names", async () => {
      const e = await open();
      expect(e.querySelector("opener-chart .oc.dark")).not.toBeNull();
      expect(e.querySelector(".oc-head")).toBeNull();
      expect(e.querySelectorAll("opener-chart .oc-icon")).toHaveLength(5);
      expect(e.querySelector(".part.after")).toBeNull();
      expect(e.querySelectorAll(".part.loop .gcd")).toHaveLength(3);
      expect(e.querySelectorAll(".part.loop .weave")).toHaveLength(4);
      const first = e.querySelector(".part.loop .gcd");
      expect([first.getAttribute("title"), first.getAttribute("aria-label"), first.getAttribute("loading")]).toEqual(["Hard Slash", "Hard Slash", "lazy"]);
      expect(e.querySelector(".hint.left")).toBeNull();
      // the planner's track is not here
      expect(e.querySelector("rotation-track")).toBeNull();
    });

    it("without a loop when it has none, what is after the chart in rows, and says what was left out", async () => {
      const steps = [...Array.from({ length: 26 }, () => ({ a: DRK.hardSlash })), { a: DRK.bloodspiller }];
      serve({}, JSON.stringify({ ...doc, steps, loopStart: steps.length }));
      const e = await open();
      expect(e.querySelector(".part.loop, .num.loop")).toBeNull();
      expect(e.querySelectorAll(".part.after .gcd")).toHaveLength(2);
      expect(text(".hint.left")).toBe("rotation.image.left");
    });

    it("with where its damage comes from, the first rows and then all of them", async () => {
      const steps = [
        DRK.edge, DRK.hardSlash, DRK.carve, DRK.saltedEarth, DRK.syphon, DRK.saltAndDarkness, DRK.shadowbringer, DRK.souleater, DRK.livingShadow,
        DRK.delirium, DRK.scarlet, DRK.comeuppance, DRK.torcleaver, DRK.disesteem, DRK.unmend,
      ].map((a) => ({ a }));
      serve({}, JSON.stringify({ ...doc, steps, loopStart: steps.length }));
      const e = await open();
      const rows = () => [...e.querySelectorAll<HTMLElement>(".share")];
      expect(page.shares.length).toBeGreaterThan(FIRST_SHARES);
      expect(rows()).toHaveLength(FIRST_SHARES);
      expect(rows()[0].querySelector<HTMLElement>(".share-bar > span").style.width).toBe("100%");
      expect(rows()[0].querySelector(".share-part").textContent).toMatch(/^\d+\.\d%$/);
      button("more-shares").click();
      fixture.detectChanges();
      expect(rows()).toHaveLength(page.shares.length);
      expect(button("more-shares").getAttribute("aria-expanded")).toBe("true");
      expect(e.querySelectorAll(".share.quiet")).toHaveLength(1);
      expect(e.querySelector(".share.quiet .share-name").textContent).toBe("publishedRotation.autoAttacks");
      expect(e.querySelector(".share.quiet img")).toBeNull();
      expect(e.querySelector(".share:not(.quiet) .share-uses").textContent.trim()).toMatch(/^×\d+$/);
      button("more-shares").click();
      fixture.detectChanges();
      expect(rows()).toHaveLength(FIRST_SHARES);
    });

    it("with what it was made with, the party buffs by their names", async () => {
      const party = [{ buff: "SCH.chain", first: 7 }, { buff: "AST.spear", first: 59 }];
      serve({}, JSON.stringify({ ...doc, settings: { ...doc.settings, party } }));
      const e = await open();
      const rows = [...e.querySelectorAll(".setting")].map((s) => [s.querySelector("dt").textContent, s.querySelector("dd").textContent]);
      expect(rows[0]).toEqual(["rotation.settings.fight", "5:00"]);
      expect(rows).toContainEqual(["rotation.settings.party", "Chain Stratagem, The Spear"]);
      expect(text(".tag")).toBe("rotationGallery.fact.buffs");
    });

    it("with the notes of its owner as they are drawn, the abilities named in them with their icons, and no card without", async () => {
      expect((await open()).querySelector(".card.notes")).toBeNull();
      serve({}, JSON.stringify({ ...doc, notes: "## Why\n\nHold **Edge of Shadow**, not **this**." }));
      const e = await open();
      await settle();
      const card = e.querySelector(".card.notes");
      expect(card.querySelector("h2").textContent).toBe("notes._");
      expect(card.querySelector("h3").textContent).toBe("Why");
      const icons = [...card.querySelectorAll("img")];
      expect(icons).toHaveLength(1);
      expect(icons[0].nextSibling.textContent).toBe("Edge of Shadow");
      expect(icons[0].getAttribute("src")).toBe(page.icons.get("edge of shadow"));
      // under the opener, over where the damage comes from
      expect([...e.querySelectorAll("main > *")].map((c) => c.className)).toEqual(["card order", "card notes", "two"]);
    });

    it("with hostile notes as text", async () => {
      const bad = '<img src=x onerror="alert(1)"><script>alert(1)</script>';
      serve({}, JSON.stringify({
        ...doc, notes: bad + " [x](javascript:alert(1)) ![p](https://example.com/a.png)", steps: [{ ...doc.steps[0], n: bad }, ...doc.steps.slice(1)],
      }));
      const e = await open();
      await settle();
      expect(e.querySelectorAll("script, [onerror], img[src='x']")).toHaveLength(0);
      expect([...e.querySelectorAll(".card.notes a")].map((a) => a.getAttribute("href"))).toEqual(["https://example.com/a.png"]);
      expect(e.querySelectorAll(".card.notes img")).toHaveLength(0);
      expect(e.querySelector(".ability-note").textContent).toBe(bad);
    });

    it("with the notes on abilities as a list, with the numbers that stand at their icons", async () => {
      expect((await open()).querySelector(".part.ability-notes, .badge, .oc-badge")).toBeNull();
      const steps = doc.steps.map((s, i) => ({ ...s, ...({ 1: { n: "Before the buffs" }, 7: { n: "On its recast" } }[i] || {}) }));
      serve({}, JSON.stringify({ ...doc, steps, prepull: [{ ...doc.prepull[0], n: "Let it break" }] }));
      const e = await open();
      const rows = [...e.querySelectorAll(".ability-notes li")].map((li) =>
        [li.querySelector(".badge").textContent, li.querySelector("b").textContent, li.querySelector(".ability-note").textContent]);
      expect(rows).toEqual([
        ["1", "The Blackest Night", "Let it break"], ["2", "Edge of Shadow", "Before the buffs"], ["3", "Living Shadow", "On its recast"],
      ]);
      expect([...e.querySelectorAll("opener-chart .oc-badge")].map((b) => b.textContent)).toEqual(["1", "2"]);
      const inLoop = [...e.querySelectorAll(".part.loop .badge")];
      expect(inLoop.map((b) => [b.textContent, b.parentElement.querySelector("img").getAttribute("title")])).toEqual([["3", "Living Shadow"]]);
    });

    it("in another language once it is changed, without asking the server again", async () => {
      const e = await open();
      const english = text(".num.main b");
      TestBed.inject(LanguageService).set("de");
      fixture.detectChanges();
      expect(page.jobName).toBe("Dunkelritter");
      expect(text(".num.main b")).toBe(english.replace(/[.,]/g, (c) => (c === "." ? "," : ".")));
      expect(e.querySelector(".part.loop .gcd").getAttribute("title")).not.toBe("Hard Slash");
      expect(service.get).toHaveBeenCalledTimes(1);
    });

    it("with links to the planner, back to the rotations of its job, and to the lists", async () => {
      const e = await open();
      const href = (selector: string) => e.querySelector(selector).getAttribute("href");
      expect(href("a.go")).toBe("/rotation#p=" + ID);
      expect(href("a.back")).toBe("/rotations?job=DRK");
      expect(href("a.brand")).toBe("/rotations");
      expect([...e.querySelectorAll(".links a")].map((a) => a.getAttribute("href"))).toEqual(["/rotation", "/gallery"]);
    });

    it("of the next address when that changes, whatever the answers' order", async () => {
      await open();
      const slow = new Subject<unknown>();
      service.get.mockReturnValueOnce(slow);
      params.next(convertToParamMap({ id: OTHER }));
      serve({ title: "Another" });
      params.next(convertToParamMap({ id: "c".repeat(32) }));
      await settle();
      slow.next({ rotation: rotationWith({ id: OTHER, title: "Late" }), data: JSON.stringify(doc) });
      slow.complete();
      await settle();
      expect(service.get.mock.calls.map(([id]) => id)).toEqual([ID, OTHER, "c".repeat(32)]);
      expect(text("h1")).toBe("Another");
    });
  });

  describe("fits the chart into its card", () => {
    const original = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
    afterEach(() => {
      (globalThis as { ResizeObserver?: unknown }).ResizeObserver = original;
    });

    it("at its own size when the browser cannot measure, else as wide as its room", async () => {
      (globalThis as { ResizeObserver?: unknown }).ResizeObserver = undefined;
      await open();
      const fit = () => element().querySelector<HTMLElement>(".chart-fit");
      const { width } = page.order.chart;
      expect(fit().style.width).toBe(width + "px");

      let resized: (entries: unknown[]) => void;
      const disconnect = jest.fn();
      (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
        constructor(callback: typeof resized) {
          resized = callback;
        }
        observe = jest.fn();
        disconnect = disconnect;
      };
      await open();
      resized([{ contentRect: { width: width * 0.8 } }]);
      expect(page.scale).toBeCloseTo(0.8, 9);
      expect(parseFloat(fit().style.width)).toBeCloseTo(width * 0.8, 3);
      expect(element().querySelector<HTMLElement>("opener-chart").style.transform).toBe("scale(" + page.scale + ")");
      fixture.destroy();
      expect(disconnect).toHaveBeenCalled();
    });

    it("tighter when it does not fit at the smallest its names can be read, and as ever again with more room", async () => {
      let resized: (entries: unknown[]) => void;
      (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
        constructor(callback: typeof resized) {
          resized = callback;
        }
        observe = jest.fn();
        disconnect = jest.fn();
      };
      // long enough for its chart to be wider than the least it is
      serve({}, JSON.stringify(exampleOf(await loadRotationJob("DRK"))));
      await open();
      const full = page.order.chart;
      const width = () => parseFloat(element().querySelector<HTMLElement>("opener-chart .oc").style.width);
      expect([page.chart, width()]).toEqual([full, full.width]);
      const zone = jest.spyOn(TestBed.inject(NgZone), "run");
      resized([{ contentRect: { width: full.width * 0.76 } }]);
      expect(zone).toHaveBeenCalled();
      expect(page.chart).toBe(full);
      resized([{ contentRect: { width: full.width * 0.74 } }]);
      expect(page.chart.width).toBeLessThan(full.width);
      expect(page.scale).toBeCloseTo(Math.min(1, (full.width * 0.74) / page.chart.width), 9);
      expect(width()).toBe(page.chart.width);
      // with its names, and nothing of what a phone has
      expect(element().querySelectorAll(".oc-name")).toHaveLength(full.steps.length);
      expect(element().querySelector(".seg, .tapped, .tap, .oc-tap, .opener-rows, .statuses")).toBeNull();
      resized([{ contentRect: { width: full.width } }]);
      expect([page.chart, page.scale]).toEqual([full, 1]);
    });
  });

  describe("lets a chart wider than its card be moved along", () => {
    const original = (globalThis as { ResizeObserver?: unknown }).ResizeObserver;
    afterEach(() => {
      (globalThis as { ResizeObserver?: unknown }).ResizeObserver = original;
    });
    const scroller = () => element().querySelector<HTMLElement>(".chart-scroll");
    const fades = () => [".fade.left", ".fade.right"].map((f) => element().querySelector(f).classList.contains("on"));
    /** The card is this wide. */
    const openIn = async (room: number) => {
      let resized: (entries: unknown[]) => void;
      (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
        constructor(callback: typeof resized) {
          resized = callback;
        }
        observe = jest.fn();
        disconnect = jest.fn();
      };
      await open();
      resized([{ contentRect: { width: room } }]);
    };
    const scrollTo = (left: number) => {
      scroller().scrollLeft = left;
      scroller().dispatchEvent(new Event("scroll"));
      fixture.detectChanges();
    };

    it("with a fade on the side it goes on", async () => {
      await openIn(5000);
      expect(fades()).toEqual([false, false]);
      await openIn(400);
      const rest = page.order.chart.width * page.scale - 400;
      expect(rest).toBeGreaterThan(100);
      expect(fades()).toEqual([false, true]);
      scrollTo(50);
      expect(fades()).toEqual([true, true]);
      scrollTo(rest);
      expect(fades()).toEqual([true, false]);
    });

    it("by a drag, which ends with the press; a finger scrolls by itself", async () => {
      await openIn(400);
      const press = (type: string, clientX: number, more: object = {}) => Object.assign(new MouseEvent(type, { bubbles: true, clientX, button: 0 }), more);
      scroller().dispatchEvent(press("pointerdown", 300));
      expect(scroller().scrollLeft).toBe(0);
      window.dispatchEvent(press("pointermove", 240));
      expect(scroller().scrollLeft).toBe(60);
      window.dispatchEvent(press("pointerup", 240));
      window.dispatchEvent(press("pointermove", 100));
      expect(scroller().scrollLeft).toBe(60);
      scroller().dispatchEvent(press("pointerdown", 300, { pointerType: "touch" }));
      window.dispatchEvent(press("pointermove", 100));
      expect(scroller().scrollLeft).toBe(60);
      // and with the page
      scroller().dispatchEvent(press("pointerdown", 300));
      const chart = scroller();
      fixture.destroy();
      window.dispatchEvent(press("pointermove", 100));
      expect(chart.scrollLeft).toBe(60);
    });
  });

  describe("says why there is none", () => {
    it("while it is on its way, and then nothing of it", async () => {
      service.get.mockReturnValue(NEVER);
      const e = await open();
      expect(e.querySelector("nz-spin")).not.toBeNull();
      expect(e.querySelector("h1")).toBeNull();
    });

    it("when it is gone, with the way to the others", async () => {
      service.get.mockReturnValue(refusal(404));
      const e = await open();
      expect(text(".empty-text")).toBe("rotation.published.gone");
      expect(e.querySelector(".empty a").getAttribute("href")).toBe("/rotations");
    });

    it("when the address has no id, without asking", async () => {
      await open("nonsense");
      expect(text(".empty-text")).toBe("rotation.published.gone");
      expect(service.get).not.toHaveBeenCalled();
    });

    it.each([
      ["of a job the planner does not know", { job: "XYZ" }, undefined],
      ["that is no JSON", {}, "{"],
      ["that is no rotation", {}, "[]"],
    ])("when it is one %s", async (_what, change, data) => {
      serve(change, data);
      const e = await open();
      expect(text(".empty-text")).toBe("rotation.published.unknown");
      expect(e.querySelector(".empty a").getAttribute("href")).toBe("/rotations");
      expect(service.seen).not.toHaveBeenCalled();
    });

    it("when it did not load, and tries again", async () => {
      service.get.mockReturnValueOnce(refusal(500));
      await open();
      expect(text(".empty-text")).toBe("publishedRotation.loadFailed");
      button("retry").click();
      await settle();
      expect(text("h1")).toBe("Standard opener");
    });
  });

  describe("lets a visitor", () => {
    it("like and bookmark it, and says when one did not work", async () => {
      await open();
      const { chart } = page.order;
      button("like").click();
      await settle();
      expect(service.like).toHaveBeenCalledWith(ID, true);
      expect(button("like").getAttribute("aria-pressed")).toBe("true");
      expect(text("button.like b")).toBe("8");
      button("bookmark").click();
      await settle();
      expect(service.bookmark).toHaveBeenCalledWith(ID, true);
      expect(button("bookmark").getAttribute("aria-pressed")).toBe("true");
      expect(page.order.chart).toBe(chart);

      service.like.mockReturnValueOnce(refusal(500));
      button("like").click();
      await settle();
      expect(notification.error).toHaveBeenCalledWith("gallery.failed");
      expect([page.rotation.liked, page.busy]).toEqual([true, false]);
    });

    it("change one thing at a time", async () => {
      await open();
      const slow = new Subject<unknown>();
      service.like.mockReturnValueOnce(slow);
      button("like").click();
      fixture.detectChanges();
      expect(button("bookmark").disabled).toBe(true);
      await page.bookmark();
      expect(service.bookmark).not.toHaveBeenCalled();
    });

    it("sign in first, then shows it as it is for them, its parts as they were", async () => {
      auth.authenticated = false;
      serve();
      await open();
      const { chart } = page.order;
      button("like").click();
      button("bookmark").click();
      expect(dialogs.openLogin).toHaveBeenCalledTimes(2);
      expect(service.like).not.toHaveBeenCalled();

      auth.authenticated = true;
      serve({ liked: true, bookmarked: true });
      auth.authenticatedChanged.emit();
      await settle();
      expect(service.get).toHaveBeenCalledTimes(2);
      expect(button("like").getAttribute("aria-pressed")).toBe("true");
      expect(page.order.chart).toBe(chart);
      // it is one of their bookmarks, and open
      expect(service.seen).toHaveBeenCalledWith(ID);
    });

    it("copy the link of the page, and says when the browser did not allow it", async () => {
      const writeText = jest.fn(() => Promise.resolve());
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
      await open();
      button("copy-link").click();
      await settle();
      expect(writeText).toHaveBeenCalledWith(location.origin + "/rotations/" + ID);
      expect(notification.success).toHaveBeenCalledWith("dialog.publish.linkCopied");

      writeText.mockReturnValueOnce(Promise.reject(new Error("denied")));
      button("copy-link").click();
      await settle();
      expect(notification.warn).toHaveBeenCalledWith("publishedRotation.linkCopyFailed");
    });

    it("report it, only where the site takes feedback", async () => {
      await open();
      const items = await menu();
      expect(items.map((i) => i.className)).toEqual([expect.stringContaining("report-item")]);
      items[0].click();
      await settle();
      expect(service.complain).toHaveBeenCalledWith(ID, "Names in it");
      expect(notification.success).toHaveBeenCalledWith("gallery.complaint.sent");

      feedback = false;
      await open();
      expect(button("more")).toBeNull();
    });
  });

  it("tells the list of bookmarks that a bookmarked one was looked at, not of a visitor's or another", async () => {
    await open();
    expect(service.seen).not.toHaveBeenCalled();
    serve({ bookmarked: true });
    await open();
    expect(service.seen).toHaveBeenCalledWith(ID);
    service.seen.mockClear();
    auth.authenticated = false;
    await open();
    expect(service.seen).not.toHaveBeenCalled();
  });

  describe("shows its owner", () => {
    beforeEach(() => serve({ mine: true, canRemove: true }));

    it("the likes as a number, and where it is changed", async () => {
      const e = await open();
      expect(button("like")).toBeNull();
      expect(text(".likes")).toBe("7");
      expect(button("bookmark")).not.toBeNull();
      expect(text(".say")).toBe("rotation.published.mine");
      expect(e.querySelector("a.go")).not.toBeNull();
    });

    it("Unpublish, which asks and then leaves for the list", async () => {
      await open();
      dialogs.confirm.mockResolvedValueOnce(false);
      const items = await menu();
      expect(items.map((i) => i.className)).toEqual([expect.stringContaining("unpublish-item")]);
      items[0].click();
      await settle();
      expect(service.unpublish).not.toHaveBeenCalled();
      expect(navigate).not.toHaveBeenCalled();

      await page.unpublish();
      expect(dialogs.confirm).toHaveBeenLastCalledWith(
        "dialog.publishRotation.unpublishTitle", "dialog.publishRotation.unpublishContent", "dialog.publish.unpublish");
      expect(service.unpublish).toHaveBeenCalledWith(ID);
      expect(navigate).toHaveBeenCalledWith(["/rotations"]);
    });

    it("that it was not unpublished, and stays", async () => {
      await open();
      service.unpublish.mockReturnValueOnce(refusal(500));
      await page.unpublish();
      expect(notification.error).toHaveBeenCalledWith("gallery.failed");
      expect(navigate).not.toHaveBeenCalled();
    });

    it("why a moderator removed it, without Like, Bookmark and Report", async () => {
      serve({ mine: true, canRemove: true, removed: { reason: "Names", date: "2026-12-24T10:00:00Z" } });
      const e = await open();
      expect(text(".say.removed")).toBe("rotation.published.removed");
      expect(e.querySelector("button.like, .likes, button.bookmark")).toBeNull();
      expect((await menu()).map((i) => i.className)).toEqual([expect.stringContaining("unpublish-item")]);
    });
  });

  it("lets a moderator unpublish it with a reason, and shows it as removed", async () => {
    serve({ canRemove: true });
    await open();
    const items = await menu();
    expect(items).toHaveLength(2);
    items.find((i) => i.classList.contains("moderate-item")).click();
    await settle();
    expect(service.unpublish).toHaveBeenCalledWith(ID, "Names in it");
    expect(navigate).not.toHaveBeenCalled();
    expect(text(".say.removed")).toBe("rotation.published.removed");
    expect(button("like")).toBeNull();
    expect(button("more")).toBeNull();
  });

  describe("on a phone", () => {
    const global = globalThis as { ResizeObserver?: unknown };
    const original = global.ResizeObserver;
    let win: ReturnType<typeof phoneWindow>;
    /** Tells that the size of the element changed. */
    let resized: Map<Element, () => void>;
    /** The heights of the description: of all of it, and as it is shown. */
    let heights: { all: number; shown: number };

    const description = () => element().querySelector<HTMLElement>(".description");
    const measured = () => {
      for (const [key, name] of [["scrollHeight", "all"], ["clientHeight", "shown"]] as const) {
        Object.defineProperty(description(), key, { configurable: true, get: () => heights[name] });
      }
      resized.get(description())();
      fixture.detectChanges();
    };

    beforeEach(() => {
      win = phoneWindow(true);
      heights = { all: 140, shown: 60 };
      resized = new Map();
      global.ResizeObserver = class {
        constructor(private callback: (entries: unknown[]) => void) {}
        observe(target: Element) {
          resized.set(target, () => this.callback([{ contentRect: { width: 360 } }]));
        }
        disconnect() {}
      };
      serve({ description: "A long description" });
    });
    afterEach(() => {
      win.restore();
      global.ResizeObserver = original;
    });

    it("shows the first lines of a long description, all of it with its button, and the first lines again", async () => {
      await open();
      measured();
      expect(description().classList).toContain("cut");
      expect(description().textContent).toBe("A long description");
      expect(text(".more-description")).toBe("publishedRotation.descriptionMore");
      expect(button("more-description").getAttribute("aria-expanded")).toBe("false");
      button("more-description").click();
      heights.shown = 140;
      measured();
      expect(description().classList).not.toContain("cut");
      expect(text(".more-description")).toBe("publishedRotation.descriptionLess");
      expect(button("more-description").getAttribute("aria-expanded")).toBe("true");
      button("more-description").click();
      heights.shown = 60;
      measured();
      expect(description().classList).toContain("cut");
      expect(text(".more-description")).toBe("publishedRotation.descriptionMore");
    });

    it("has no button for a description that is short, until its window is too narrow for it", async () => {
      heights = { all: 20, shown: 20 };
      await open();
      measured();
      expect(button("more-description")).toBeNull();
      heights = { all: 80, shown: 60 };
      // the browser calls this outside Angular's zone: a click on the button must still be one of the app's
      const zone = TestBed.inject(NgZone);
      const run = jest.spyOn(zone, "run");
      zone.runOutsideAngular(() => measured());
      expect(run).toHaveBeenCalled();
      expect(button("more-description")).not.toBeNull();
    });

    it("offers the rest where the browser cannot measure", async () => {
      global.ResizeObserver = undefined;
      await open();
      expect(button("more-description")).not.toBeNull();
    });

    it("has the description whole and no button on a wide screen, also when it becomes one", async () => {
      await open();
      measured();
      expect(button("more-description")).not.toBeNull();
      win.change(false);
      fixture.detectChanges();
      expect(button("more-description")).toBeNull();
      expect(description().classList).not.toContain("cut");
      expect(text(".act.bookmark")).toBe("gallery.bookmark");
      fixture.destroy();
      expect(win.listeners).toBe(0);
    });

    describe("shows the opener", () => {
      const view = (id: string) => element().querySelector<HTMLButtonElement>(`.seg-item[data-view="${id}"]`);
      const checked = () => [...element().querySelectorAll(".seg-item")].map((b) => [b.textContent, b.getAttribute("aria-checked"), b.getAttribute("tabindex")]);
      const lines = () => [...element().querySelectorAll(".tapped")].map((t) => t.textContent.replace(/\s+/g, " ").trim());
      const click = (target: Element) => {
        (target as HTMLElement).click();
        fixture.detectChanges();
      };

      it("as rows at first, all of it: before the pull with the seconds, the pull, and the GCDs with what is woven after them", async () => {
        const e = await open();
        expect(e.querySelector("opener-chart")).toBeNull();
        expect(e.querySelector(".seg").getAttribute("aria-label")).toBe("publishedRotation.openerAs._");
        expect(checked()).toEqual([["publishedRotation.openerAs.rows", "true", "0"], ["publishedRotation.openerAs.line", "false", "-1"]]);
        const items = [...e.querySelectorAll(".opener-rows .flow > li")];
        const names = (li: Element) => [...li.querySelectorAll("button")].map((b) => b.getAttribute("aria-label"));
        expect(items.map((li) => [li.className, names(li)])).toEqual([
          ["before", ["The Blackest Night"]], ["pull", []], ["group", ["Hard Slash", "Edge of Shadow"]], ["group", ["Syphon Strike"]], ["group", ["Souleater"]],
        ]);
        expect([items[0].querySelector(".time").textContent, items[1].textContent]).toEqual(["-3", "rotation.track.pull"]);
      });

      it("without a block for what is after the chart: the rows have it", async () => {
        const steps = Array.from({ length: 26 }, () => ({ a: DRK.hardSlash }));
        serve({}, JSON.stringify({ ...doc, steps, loopStart: steps.length }));
        const e = await open();
        expect(e.querySelectorAll(".opener-rows .group")).toHaveLength(26);
        expect(e.querySelector(".part.after")).toBeNull();
        click(view("line"));
        expect(e.querySelectorAll(".part.after .gcd")).toHaveLength(2);
        click(e.querySelector(".part.after .tap"));
        expect(lines()).toEqual(["publishedRotation.tapHint", "Hard Slash"]);
      });

      it("with its statuses under the rows, and none where it has none", async () => {
        expect((await open()).querySelector(".statuses")).toBeNull();
        const drg = await loadRotationJob("DRG");
        serve({ job: "DRG" }, JSON.stringify(exampleOf(drg)));
        const e = await open();
        expect([...e.querySelectorAll(".status")].map((s) => s.textContent.replace(/\s+/g, " ").trim())).toEqual(["Lance Charge 20 s", "Life of the Dragon 20 s"]);
        expect(e.querySelectorAll(".status img")).toHaveLength(2);
      });

      it("on one line once that is picked, at its own size and without names, and so the next time", async () => {
        let e = await open();
        click(view("line"));
        expect(e.querySelector(".opener-rows")).toBeNull();
        expect(localStorage.getItem(OPENER_VIEW_KEY)).toBe("line");
        const drawn = () => {
          resized.forEach((tell) => tell());
          fixture.detectChanges();
          return [page.scale, e.querySelectorAll(".oc-icon").length, e.querySelectorAll(".oc-name").length, e.querySelectorAll(".oc-tap").length];
        };
        expect(drawn()).toEqual([1, 5, 0, 5]);
        expect(page.chart.steps.map((s) => s.size)).toEqual([24, 34, 24, 34, 34]);

        e = await open();
        expect(e.querySelector("opener-chart")).not.toBeNull();
        expect(checked().map(([, on]) => on)).toEqual(["false", "true"]);
        // the arrow keys go through the two
        const key = (name: string) => {
          document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: name, bubbles: true }));
          fixture.detectChanges();
        };
        document.body.append(fixture.nativeElement);
        view("line").focus();
        key("ArrowRight");
        expect([page.openerView, document.activeElement]).toEqual(["rows", view("rows")]);
        key("Enter");
        expect(page.openerView).toBe("rows");
        key("ArrowLeft");
        expect([page.openerView, localStorage.getItem(OPENER_VIEW_KEY)]).toEqual(["line", "line"]);
      });

      it("with the name of the ability tapped under its part, and the note on it", async () => {
        const steps = doc.steps.map((s, i) => ({ ...s, ...(i === 1 ? { n: "Before the buffs" } : {}) }));
        serve({}, JSON.stringify({ ...doc, steps }));
        const e = await open();
        expect(lines()).toEqual(["publishedRotation.tapHint", "publishedRotation.tapHint"]);
        expect(e.querySelector(".tapped").getAttribute("aria-live")).toBe("polite");
        const [first, second] = e.querySelectorAll(".opener-rows .group .tap");
        expect(second.parentElement.querySelector(".badge").textContent).toBe("1");
        click(second);
        expect(lines()).toEqual(["Edge of Shadow Before the buffs", "publishedRotation.tapHint"]);
        expect(e.querySelector(".tapped img").getAttribute("src")).toBe(second.querySelector("img").getAttribute("src"));
        click(first);
        click(e.querySelector(".part.loop .weave"));
        expect(lines()).toEqual(["Hard Slash", "Carve and Spit"]);
        // and on one line
        click(view("line"));
        click(e.querySelectorAll(".oc-tap")[2]);
        expect(lines()).toEqual(["Edge of Shadow Before the buffs", "Carve and Spit"]);
        TestBed.inject(LanguageService).set("de");
        fixture.detectChanges();
        expect(lines()[0]).not.toContain("Edge of Shadow");
        expect(lines()[0]).toContain("Before the buffs");
      });

      it("as the chart with its names, without a switch, once the window is wide", async () => {
        const e = await open();
        click(e.querySelector(".opener-rows .tap"));
        win.change(false);
        fixture.detectChanges();
        expect(e.querySelector(".seg, .tapped, .tap, .oc-tap, .opener-rows")).toBeNull();
        expect(e.querySelectorAll(".oc-name")).toHaveLength(5);
        expect(e.querySelector(".part.loop .gcd").getAttribute("title")).toBe("Hard Slash");
      });
    });

    it("has icons with their names for what a visitor does with it; only Open in the planner keeps its text", async () => {
      serve({ canRemove: true });
      await open();
      const names = (name: string) => [button(name).getAttribute("aria-label"), button(name).title, text("button." + name)];
      expect(names("like")).toEqual(["gallery.like, gallery.likes", "gallery.like", "7"]);
      expect(names("bookmark")).toEqual(["gallery.bookmark", "gallery.bookmark", ""]);
      expect(names("copy-link")).toEqual(["dialog.publish.copyLink", "dialog.publish.copyLink", ""]);
      expect(names("more")).toEqual(["gallery.more", "gallery.more", ""]);
      expect(text("a.go")).toBe("rotationGallery.open");
      button("like").click();
      await settle();
      expect(names("like")).toEqual(["rotationGallery.liked, gallery.likes", "rotationGallery.liked", "8"]);

      win.restore();
      await open();
      expect(names("bookmark")).toEqual([null, "", "gallery.bookmark"]);
      expect(names("like")).toEqual([null, "", "gallery.like 7"]);
    });
  });
});
