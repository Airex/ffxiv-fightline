import { Type } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { NzIconService, provideNzIcons } from "ng-zorro-antd/icon";
import { of, Subject } from "rxjs";
import { FFXIVApiService } from "../../services/FFxivApiService";
import { VisStorageService } from "../../services/VisStorageService";
import { aoe, boss, damage, hp, job, jobs, play } from "../../tests/testFunctions";
import { JobComponent } from "../job/job.component";
import { JobAbilityComponent } from "../jobAbility/jobAbility.component";
import { SingleAbilityComponent } from "../singleAbility/singleAbility.component";
import { SingleAttackComponent } from "../singleAttack/singleAttack.component";
import { SIDEPANEL_DATA, SidePanelMode } from "./ISidePanelComponent";

/** The views of the side panel as they are drawn, on a plan that is view-only for the user. */
describe("the side panel on a view-only plan", () => {
  let plan: ReturnType<typeof play>;
  let dispatch: jest.Mock;

  const draw = <T>(view: Type<T>, item: unknown, mode: SidePanelMode): ComponentFixture<T> => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [view],
      providers: [
        provideTranslateService(),
        provideNoopAnimations(),
        provideNzIcons([]),
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")), changeAssetsSource: () => undefined, normalizeSvgElement: () => undefined } },
        { provide: "DispatcherPayloads", useValue: { dispatch } },
        { provide: FFXIVApiService, useValue: { loadDescription: () => of({}) } },
        {
          provide: VisStorageService,
          useValue: { holders: plan.holders, presenter: { fightLevel: 100, language: "en", view: {}, filter: { attacks: {} } } },
        },
        { provide: SIDEPANEL_DATA, useValue: { items: [item], mode, refresh: new Subject<void>() } },
      ],
    });
    const fixture = TestBed.createComponent(view);
    fixture.detectChanges();
    return fixture;
  };
  /** What can be clicked or typed in, that is not disabled. */
  const controls = (fixture: ComponentFixture<unknown>) =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>("button, input, textarea, nz-select, nz-switch")]
      .filter((el) => !(el as HTMLButtonElement).disabled && !el.closest(".ant-select-disabled"));
  const texts = (fixture: ComponentFixture<unknown>) => controls(fixture).map((el) => el.textContent.trim());

  beforeEach(() => {
    dispatch = jest.fn();
    plan = play(
      job("WAR", hp(100000)),
      boss("00:30", "Raidwide", aoe, damage(50000)),
      boss("02:30", "Raidwide", aoe, damage(50000)),
      jobs.WAR("00:25", "Rampart")
    );
  });

  afterEach(() => localStorage.clear());

  it("shows a job with its cheat sheet, and nothing to edit, change or remove", () => {
    const war = plan.holders.jobs.get("WAR");
    expect(texts(draw(JobComponent, war, "default"))).toEqual(expect.arrayContaining(["component.job.change", "component.job.remove", "component.job.edit"]));
    // a table changes and removes a job too: a view-only plan is not one
    expect(texts(draw(JobComponent, war, "table"))).toEqual(expect.arrayContaining(["component.job.change", "component.job.remove"]));

    const view = draw(JobComponent, war, "view");
    expect(view.componentInstance.editable).toBe(false);
    expect(view.componentInstance.removable).toBe(false);
    expect(texts(view)).toContain("component.job.cheatSheet");
    for (const gone of ["component.job.change", "component.job.remove", "component.job.edit", "component.job.filterState.show"]) {
      expect(texts(view)).not.toContain(gone);
    }
  });

  it("shows a use with its settings, none of which can be changed", () => {
    const use = plan.holders.itemUsages.getAll()[0];
    const view = draw(SingleAbilityComponent, use, "view");

    expect(view.componentInstance.form.disabled).toBe(true);
    expect(controls(view).filter((el) => ["INPUT", "TEXTAREA", "NZ-SELECT", "NZ-SWITCH"].includes(el.tagName))).toEqual([]);
    expect(texts(view)).not.toContain("component.singleAbility.save");
  });

  it("shows the row of an ability with its uses, and nothing to clear", () => {
    const row = plan.holders.itemUsages.getAll()[0].ability;
    expect(texts(draw(JobAbilityComponent, row, "default"))).toContain("component.jobAbility.clear");
    const view = texts(draw(JobAbilityComponent, row, "view"));
    expect(view).toContain("00:25");
    for (const gone of ["component.jobAbility.clear", "component.jobAbility.hide"]) {
      expect(view).not.toContain(gone);
    }
  });

  // a click on one adds a use of it: in a table too, where the attack itself is not edited here
  it("lists the available defensives of an attack without adding them", () => {
    const attack = plan.holders.bossAttacks.getAll()[0];
    const adds = (mode: SidePanelMode) => draw(SingleAttackComponent, attack, mode).nativeElement.querySelectorAll(".sp-row-btn.add");
    expect(adds("default").length).toBeGreaterThan(0);
    expect(adds("table").length).toBe(adds("default").length);

    const view = draw(SingleAttackComponent, attack, "view");
    expect(view.nativeElement.querySelectorAll(".sp-row-btn.add")).toHaveLength(0);
    expect(view.componentInstance.available.length).toBeGreaterThan(0);
    expect(view.nativeElement.textContent).toContain(view.componentInstance.available[0].abilities[0].ability.name);
    expect(texts(view)).not.toContain("component.singleAttack.copy");
  });
});
