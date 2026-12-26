import { Component, Input } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { provideRouter } from "@angular/router";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { of } from "rxjs";
import { ToolbarComponent } from "../../components/toolbar/toolbar.component";
import { DialogService } from "../../services/DialogService";
import { gameServiceToken } from "../../services/game.service-provider";
import { LanguageService } from "../../services/LanguageService";
import { rotationGalleryServiceToken } from "../../services/rotationGallery/rotationGallery.service-provider";
import { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { BAR_STEPS } from "./barFit.directive";
import { RotationComponent } from "./rotation.component";

// the page's items are in an element of this class in the shared toolbar too
@Component({ selector: "toolbar", template: `<div class="content"><ng-content></ng-content></div>` })
class ToolbarStubComponent {
  @Input() showHome = false;
  @Input() helpSection = "";
}

describe("the planner's top bar", () => {
  const global = globalThis as { ResizeObserver?: unknown };
  const original = global.ResizeObserver;
  let fixture: ComponentFixture<RotationComponent>;
  let watched: Map<Element, () => void>;
  let disconnect: jest.Mock;
  /** The stand-in for the layout: the room in the bar, and how wide its items are in each state. */
  let layout: { room: number; widths: number[] };

  const bar = () => (fixture.nativeElement as HTMLElement).querySelector("toolbar");
  const content = () => bar().querySelector(".content");
  const steps = () => BAR_STEPS.filter((step) => bar().classList.contains(step));
  const settle = async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    }
  };
  const roomIs = (room: number) => {
    layout.room = room;
    watched.get(content())();
  };

  const open = async () => {
    fixture = TestBed.createComponent(RotationComponent);
    Object.defineProperties(content(), {
      clientWidth: { get: () => layout.room },
      scrollWidth: { get: () => Math.max(layout.room, layout.widths[steps().length]) },
    });
    fixture.detectChanges();
    await settle();
  };

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("lang", "en");
    layout = { room: 1000, widths: [900, 830, 720, 400] };
    watched = new Map();
    disconnect = jest.fn();
    global.ResizeObserver = class {
      constructor(private callback: () => void) {}
      observe(element: Element) {
        watched.set(element, this.callback);
      }
      disconnect() {
        disconnect();
      }
    };
    TestBed.configureTestingModule({
      imports: [RotationComponent],
      providers: [
        provideRouter([]), provideTranslateService(), provideNoopAnimations(), LanguageService,
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")) } },
        { provide: DialogService, useValue: {} },
        { provide: ScreenNotificationsService, useValue: {} },
        { provide: rotationGalleryServiceToken, useValue: {} },
        { provide: gameServiceToken, useValue: { jobRegistry: { getJobs: () => [{ name: "DRK", icon: "drk.png" }], getAbilityForJob: (): undefined => undefined } } },
      ],
    });
    TestBed.overrideComponent(RotationComponent, { remove: { imports: [ToolbarComponent] }, add: { imports: [ToolbarStubComponent] } });
  });
  afterEach(() => {
    fixture.destroy();
    global.ResizeObserver = original;
    localStorage.clear();
  });

  it("shows as much as its room takes: a shorter name field, then no planner's name, then only icons, and all of it again", async () => {
    await open();
    roomIs(900);
    expect(steps()).toEqual([]);
    roomIs(899);
    expect(steps()).toEqual(["short-name"]);
    roomIs(750);
    expect(steps()).toEqual(["short-name", "no-brand"]);
    roomIs(600);
    expect(steps()).toEqual(["short-name", "no-brand", "icons-only"]);
    // nothing more to take away: the bar scrolls
    roomIs(300);
    expect(steps()).toEqual(["short-name", "no-brand", "icons-only"]);
    roomIs(1000);
    expect(steps()).toEqual([]);
  });

  it("is measured again when the language changes, and when a rotation is loaded", async () => {
    await open();
    roomIs(1000);
    expect(steps()).toEqual([]);
    layout.widths = [1100, 1020, 900, 400];
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("fr", { "rotation.settings._": "Statistiques et groupe" });
    translate.use("fr");
    await settle();
    expect(bar().textContent).toContain("Statistiques et groupe");
    expect(steps()).toEqual(["short-name", "no-brand"]);

    // no rotation, no items of its own
    layout.widths = [300, 300, 300, 300];
    fixture.componentInstance.job = null;
    await settle();
    expect(steps()).toEqual([]);
  });

  it("keeps the texts it does not show in the page, to be read out", async () => {
    await open();
    const texts = () => [bar().querySelector(".rp-brand-name"), ...bar().querySelectorAll(".rp-item .tp-trigger-label")].map((e) => e.textContent);
    const all = texts();
    expect(all).toEqual([
      "home.rotation", "rotation.saved._", "rotation.optimize._", "rotation.settings._", "fightline.toolbar.view._", "notes._", "rotation.share._",
    ]);
    roomIs(300);
    expect(steps()).toHaveLength(3);
    expect(texts()).toEqual(all);
    expect(bar().querySelectorAll(".rp-item [aria-hidden='true'] .tp-trigger-label")).toHaveLength(0);
  });

  it("shows everything where the browser cannot measure", async () => {
    global.ResizeObserver = undefined;
    layout.room = 300;
    await open();
    expect(steps()).toEqual([]);
  });

  it("stops watching when the page is left", async () => {
    await open();
    expect(watched.has(content())).toBe(true);
    disconnect.mockClear();
    fixture.destroy();
    expect(disconnect).toHaveBeenCalled();
  });
});
