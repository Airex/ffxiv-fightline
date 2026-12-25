import { TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { NzIconService, provideNzIcons } from "ng-zorro-antd/icon";
import { of, Subject } from "rxjs";
import { PresenterManager } from "../../core/PresentationManager";
import { FFXIVApiService } from "../../services/FFxivApiService";
import { VisStorageService } from "../../services/VisStorageService";
import { aoe, boss, job, jobs, play } from "../../tests/testFunctions";
import { SIDEPANEL_DATA, SidepanelParams } from "../sidepanel/ISidePanelComponent";
import { SingleAbilityComponent } from "./singleAbility.component";

// The setting Ends after in the side panel of a use, as it is drawn.
describe("SingleAbilityComponent and Ends after", () => {
  let plan: ReturnType<typeof play>;
  let refresh: Subject<void>;

  const draw = (mode: SidepanelParams["mode"] = "default") => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [SingleAbilityComponent],
      providers: [
        provideTranslateService(),
        provideNoopAnimations(),
        provideNzIcons([]),
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")), changeAssetsSource: () => undefined, normalizeSvgElement: () => undefined } },
        {
          provide: "DispatcherPayloads",
          useValue: {
            dispatch: (name: string, v: { id: string; settings: never[] }) =>
              name === "abilitySaveSettings" && plan.controller.uses.updateAbilitySettings(v.id, v.settings),
          },
        },
        { provide: FFXIVApiService, useValue: { loadDescription: () => of({}) } },
        { provide: VisStorageService, useValue: { holders: plan.holders, presenter: (plan.controller as unknown as { presenterManager: PresenterManager }).presenterManager } },
        { provide: SIDEPANEL_DATA, useValue: { items: plan.holders.itemUsages.getAll(), mode, refresh } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", {
      "component.singleAbility.seconds": "{{value}} s",
      "component.singleAbility.secondsOf": "{{value}} s of {{full}}",
    });
    translate.use("en");
    const fixture = TestBed.createComponent(SingleAbilityComponent);
    const redraw = () => {
      refresh.next();
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
    };
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    return {
      component: fixture.componentInstance,
      redraw,
      box: () => element.querySelector<HTMLInputElement>("#sp-setting-endsAfter"),
      chip: () => element.querySelector(".sp-chip").textContent.trim(),
      element,
    };
  };
  const use = () => plan.holders.itemUsages.getAll()[0];
  const covered = (component: SingleAbilityComponent) => component.covered.map((a) => a.attack.name);

  beforeEach(() => {
    localStorage.setItem("lang", "en");
    refresh = new Subject();
    plan = play(job("PLD"), boss("1:03", "First", aoe), boss("1:12", "Second", aoe), jobs.PLD("1:00", "Passage of Arms"));
  });

  afterEach(() => localStorage.clear());

  it("has a box from one second to one less than the full time, which it shows while it is empty", () => {
    const { box, element } = draw();
    expect(box().value).toBe("");
    expect(box().placeholder).toBe("18");
    expect([box().getAttribute("aria-valuemin") ?? box().min, box().getAttribute("aria-valuemax") ?? box().max]).toEqual(["1", "17"]);
    expect(element.querySelector(".ant-input-number-suffix").textContent.trim()).toBe("s");
  });

  it("says how long the effect lasts, of how long, and lists the attacks up to there", () => {
    const { component, redraw, chip, box } = draw();
    expect(chip()).toBe("18 s");
    expect(covered(component)).toEqual(["First", "Second"]);

    plan.controller.uses.setEndsAfter(use().id, 5);
    redraw();

    expect(chip()).toBe("5 s of 18");
    expect(covered(component)).toEqual(["First"]);
    expect(component.form.controls["endsAfter"].value).toBe(5);
    expect(box()).toBeTruthy();
  });

  it("saves the seconds, and no entry for an empty box", () => {
    const { component } = draw();
    const names = () => use().settings.map((s) => s.name);

    component.form.controls["endsAfter"].setValue(5);
    component.saveSettings();
    expect(use().endsAfter).toBe(5);

    component.form.controls["endsAfter"].setValue(null);
    component.saveSettings();
    expect(use().endsAfter).toBeUndefined();
    expect(names()).toEqual(["note"]);
  });

  it("is named in the language of the page, and cannot be changed in a table", () => {
    expect(draw().component.fields.map((f) => f.label)).toContain("component.singleAbility.setting.endsAfter");
    expect(draw("table").box().disabled).toBe(true);
  });
});
