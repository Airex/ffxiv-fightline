import { Type } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { NzIconService, provideNzIcons } from "ng-zorro-antd/icon";
import { of, Subject } from "rxjs";
import en from "../../assets/i18n/lang_en.json";
import { FFXIVApiService } from "../../services/FFxivApiService";
import { gameServiceToken } from "../../services/game.service-provider";
import { FFXIVJobRegistryService } from "../../services/jobregistry-ffxiv.service";
import { VisStorageService } from "../../services/VisStorageService";
import { play, slots } from "../../tests/testFunctions";
import { JobAbilityComponent } from "../jobAbility/jobAbility.component";
import { SIDEPANEL_DATA } from "../sidepanel/ISidePanelComponent";
import { SingleAbilityComponent } from "../singleAbility/singleAbility.component";

/** The side panel of an ability's row and of a use, for a stand-in of a role slot. */
describe("the stand-in in an ability's side panel", () => {
  const registry = new FFXIVJobRegistryService();
  let loadDescription: jest.Mock;

  const draw = <T>(view: Type<T>, item: unknown, holders: unknown, presenter = { fightLevel: 100, language: "en" }): HTMLElement => {
    loadDescription = jest.fn(() => of({}));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [view],
      providers: [
        provideTranslateService(),
        provideNoopAnimations(),
        provideNzIcons([]),
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")), changeAssetsSource: () => undefined, normalizeSvgElement: () => undefined } },
        { provide: "DispatcherPayloads", useValue: { dispatch: jest.fn() } },
        { provide: FFXIVApiService, useValue: { loadDescription } },
        { provide: gameServiceToken, useValue: { jobRegistry: registry } },
        { provide: VisStorageService, useValue: { holders, presenter: { view: {}, filter: { attacks: {} }, ...presenter } } },
        { provide: SIDEPANEL_DATA, useValue: { items: [item], mode: "default", refresh: new Subject<void>() } },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.use("en");
    const fixture: ComponentFixture<T> = TestBed.createComponent(view);
    fixture.detectChanges();
    return fixture.nativeElement;
  };
  const block = (page: HTMLElement) => page.querySelector("stand-in");
  const rows = (page: HTMLElement) =>
    [...block(page).querySelectorAll(".sp-row")].map((r) => [r.querySelector("img").getAttribute("alt"), r.querySelector(".sp-row-name").textContent]);
  const counted = (page: HTMLElement) => block(page).querySelector(".counted").textContent.trim();

  afterEach(() => {
    registry.setLevel(100);
    localStorage.clear();
  });

  it("lists what the row's stand-in stands for, and names the one it is counted as", () => {
    const { holders } = play(slots.Tank("0:10", "Major cooldown"));
    const page = draw(JobAbilityComponent, holders.abilities.getByParentAndAbility("Tank", "Major cooldown"), holders);

    expect(block(page).textContent).toContain("Stands for");
    expect(rows(page)).toEqual([["WAR", "Damnation"], ["PLD", "Guardian"], ["DRK", "Shadowed Vigil"], ["GNB", "Great Nebula"]]);
    expect(block(page).querySelector("img").getAttribute("src")).toBe(registry.getJob("WAR").icon);
    expect(counted(page)).toBe("Counted as Damnation (WAR), the weakest of its kind at level 100, with the longest recast and the shortest duration of its kind.");
    // no ability of the game: nothing to ask its description for
    expect(loadDescription).not.toHaveBeenCalled();
  });

  it("does so for a use too, in the language of the site", () => {
    const { holders } = play(slots.Ranged("0:10", "Party mitigation"));
    const page = draw(SingleAbilityComponent, holders.itemUsages.getAll()[0], holders, { fightLevel: 100, language: "de" });

    expect(rows(page)).toEqual([["BRD", "Troubadour"], ["MCH", "Taktiker"], ["DNC", "Schildsamba"]].map(([job, name]) => [registry.getJob(job).translation.de, name]));
    expect(counted(page)).toContain("Counted as Schildsamba (" + registry.getJob("DNC").translation.de + ")");
  });

  it("says when no job has one at the fight level", () => {
    const { holders, controller } = play(slots.PureHealer("0:10", "Major healing cooldown"));
    (controller as any).ctx.presenter.setFightLevel(80);
    controller.view.applyFilter(undefined, "level");
    const page = draw(JobAbilityComponent, holders.abilities.getByParentAndAbility("Pure healer", "Major healing cooldown"), holders, { fightLevel: 80, language: "en" });

    expect(rows(page)).toEqual([]);
    expect(counted(page)).toBe("No job has an ability of this kind at level 80.");
  });

  it("is not there for a role action of a slot", () => {
    const { holders } = play(slots.Tank("0:10", "Rampart"));
    expect(block(draw(JobAbilityComponent, holders.abilities.getByParentAndAbility("Tank", "Rampart"), holders))).toBeNull();
    expect(block(draw(SingleAbilityComponent, holders.itemUsages.getAll()[0], holders))).toBeNull();
  });
});
