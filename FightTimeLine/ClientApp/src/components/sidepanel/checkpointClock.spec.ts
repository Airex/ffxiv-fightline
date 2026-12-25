import { Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { NzIconService, provideNzIcons } from "ng-zorro-antd/icon";
import { of, Subject } from "rxjs";
import { PresenterManager } from "../../core/PresentationManager";
import { FFXIVApiService } from "../../services/FFxivApiService";
import { SettingsService } from "../../services/SettingsService";
import { VisStorageService } from "../../services/VisStorageService";
import { addCheckpoint, aoe, boss, damage, hp, job, notHealed, placeUse, play } from "../../tests/testFunctions";
import { FixSuggestionsComponent } from "../fixSuggestions/fixSuggestions.component";
import { JobComponent } from "../job/job.component";
import { JobAbilityComponent } from "../jobAbility/jobAbility.component";
import { MultipleAbilityComponent } from "../multipleAbility/multipleAbility.component";
import { MultipleAttackComponent } from "../multipleAttack/multipleAttack.component";
import { MultipleDownTimeComponent } from "../multipleDowntime/multipleDowntime.component";
import { SingleAbilityComponent } from "../singleAbility/singleAbility.component";
import { SingleAttackComponent } from "../singleAttack/singleAttack.component";
import { WarningsComponent } from "../warnings/warnings.component";
import { SIDEPANEL_DATA } from "./ISidePanelComponent";

// Every time the side panel shows of a plan with a checkpoint at 6:00, as it is drawn.
describe("the times of the side panel after a checkpoint", () => {
  let plan: ReturnType<typeof play>;
  let presenter: PresenterManager;

  const draw = <T>(view: Type<T>, items: unknown[]) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [view],
      providers: [
        provideTranslateService(),
        provideNoopAnimations(),
        provideNzIcons([]),
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")), changeAssetsSource: () => undefined, normalizeSvgElement: () => undefined } },
        { provide: "DispatcherPayloads", useValue: { dispatch: jest.fn() } },
        { provide: FFXIVApiService, useValue: { loadDescription: () => of({}) } },
        { provide: SettingsService, useValue: { load: () => ({ main: {} }) } },
        { provide: VisStorageService, useValue: { holders: plan.holders, presenter } },
        { provide: SIDEPANEL_DATA, useValue: { items, mode: "default", refresh: new Subject<void>() } },
      ],
    });
    const fixture = TestBed.createComponent(view);
    fixture.detectChanges();
    return fixture;
  };
  /** Every "mm:ss" the panel has, in order. */
  const times = <T>(view: Type<T>, items: unknown[]) =>
    ((draw(view, items).nativeElement as HTMLElement).textContent.match(/-?\d\d:\d\d/g) || []).join(" ");
  const attack = (name: string) => plan.holders.bossAttacks.getByName(name)[0];
  const uses = () => plan.holders.itemUsages.getAll();

  beforeEach(() => {
    localStorage.setItem("lang", "en");
    plan = play(
      job("WAR", hp(100000)),
      boss("5:50", "Raidwide", aoe, damage(50000)),
      boss("6:20", "Raidwide", aoe, damage(50000)),
      boss("6:40", "Flare", aoe, damage(50000), notHealed("WAR")),
      boss("7:00", "Holy", aoe, damage(1000))
    );
    addCheckpoint(plan, "5:30", "6:00");
    placeUse(plan, "WAR", "Rampart", "5:45");
    placeUse(plan, "WAR", "Rampart", "6:15");
    presenter = (plan.controller as any).presenterManager;
    presenter.view.showUnavailableAbilities = false;
  });

  afterEach(() => localStorage.clear());

  it("start again at it, and run on with the View option off", () => {
    const panel = () => times(SingleAbilityComponent, [uses()[1]]);
    // the use at 6:15, and the hit at 6:20 it covers
    expect(panel()).toBe("00:15 00:20");
    presenter.view = { ...presenter.view, checkpointClock: false };
    expect(panel()).toBe("06:15 06:20");
  });

  it("are those of the use, and the attacks it covers up to the checkpoint", () => {
    expect(times(SingleAbilityComponent, [uses()[0]])).toBe("05:45 05:50");
    plan.controller.items.handleDelete([uses()[0].id]);
    placeUse(plan, "WAR", "Rampart", "5:55");
    const late = uses().find((u) => u.offset === "05:55");
    // 20 s long, but over at the checkpoint
    expect(draw(SingleAbilityComponent, [late]).componentInstance.covered).toEqual([]);
  });

  it("are those of the attack, of the uses on it and of the same attack elsewhere", () => {
    expect(times(SingleAttackComponent, [attack("Raidwide")])).toBe("05:50 05:45 00:20");
    expect(draw(SingleAttackComponent, [attack("Holy")]).componentInstance.healing.rows[0].after).toBe("Flare (00:40)");
  });

  it("say when an ability is ready again", () => {
    presenter.view.showUnavailableAbilities = true;
    const reasons = (name: string) =>
      draw(SingleAttackComponent, [attack(name)])
        .componentInstance.unavailable.flatMap((g) => g.abilities)
        .filter((a) => a.name === "Rampart")
        .map((a) => a.reasonParams.ready);
    // used at 6:15, back at 7:45
    expect(reasons("Flare")).toEqual(["01:45"]);
    // ready at the checkpoint: told in the part before it
    plan.controller.items.handleDelete(uses().map((u) => u.id));
    placeUse(plan, "WAR", "Rampart", "5:20");
    expect(reasons("Raidwide")).toEqual(["06:00"]);
  });

  it("are those of an ability's row, of several uses, several attacks and several phases", () => {
    const row = plan.holders.abilities.getByParentAndAbility("WAR", "Rampart");
    expect(times(JobAbilityComponent, [row])).toBe("05:45 00:15");
    expect(times(MultipleAbilityComponent, uses())).toContain("05:45 00:15");
    expect(times(MultipleAttackComponent, plan.holders.bossAttacks.getAll())).toContain("05:50 01:00");
    plan.controller.downtimes.addDownTime(
      { start: new Date(attack("Flare").start), startId: "s", end: new Date(attack("Holy").start), endId: "e" },
      null
    );
    expect(times(MultipleDownTimeComponent, plan.holders.bossDownTime.getAll())).toBe("05:30 06:00 00:40 01:00");
  });

  it("are those of the drifted uses of a job", () => {
    plan = play(job("WAR"), boss("7:40", "Last"));
    addCheckpoint(plan, "5:30", "6:00");
    placeUse(plan, "WAR", "Rampart", "6:20");
    presenter = (plan.controller as any).presenterManager;
    const job1 = draw(JobComponent, [plan.holders.jobs.get("WAR")]).componentInstance;
    expect(job1.cooldowns.find((c) => c.name === "Rampart").drifted.map((d) => d.time)).toEqual(["00:20"]);
  });

  it("are those of the warnings and of what would keep a player alive", () => {
    plan.holders.warnings = [
      { id: "a", type: "warning", message: "m", source: attack("Flare").id },
      { id: "u", type: "warning", message: "m", source: uses()[1].id },
    ];
    expect(times(WarningsComponent, [])).toBe("00:15 00:40");

    const fixes = draw(FixSuggestionsComponent, []).componentInstance;
    fixes.fixes = [{ abilityId: uses()[0].ability.id, at: uses()[1].start, hpLeft: 1, maxHp: 10 }];
    expect(fixes.rows[0].time).toBe("00:15");
  });
});
