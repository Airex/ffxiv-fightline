import { TestBed } from "@angular/core/testing";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { of } from "rxjs";
import en from "../../../assets/i18n/lang_en.json";
import { ReportStatsBarComponent, statsSummary } from "./reportStatsBar.component";
import { ReportStats, UseStats } from "../../../core/ReportStats";

describe("the report statistics bar", () => {
  const use = (reached: number, late: number, missed = 0): UseStats => ({
    usageId: "u" + reached + late + missed,
    jobId: "WAR",
    abilityId: "r",
    planned: 0,
    reached,
    onTime: reached - late - missed,
    early: 0,
    late,
    missed,
  });
  const stats: ReportStats = {
    uses: [use(10, 7), use(10, 1, 1), use(4, 0), use(0, 0)],
    deaths: [{ at: 0, spreadMs: 0, deaths: 2, pulls: 2, firstDeaths: 1, players: [], jobs: [] }],
    pulls: 10,
    kills: 2,
  };

  it("counts the uses not on time in most pulls, in some, and the death groups", () => {
    expect(statsSummary(stats)).toEqual({ pulls: 10, kills: 2, mostlyOff: 1, sometimesOff: 1, deathGroups: 1 });
    expect(statsSummary(undefined)).toBeUndefined();
  });

  it("asks for a new window only when it changes", () => {
    const bar = new ReportStatsBarComponent();
    const changes: number[] = [];
    bar.windowChange.subscribe((s) => changes.push(s));
    bar.seconds = 3;

    bar.setWindow("3");
    bar.setWindow("abc");
    bar.setWindow("5");
    expect(changes).toEqual([5]);
  });

  const render = (inputs: Partial<ReportStatsBarComponent>) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [ReportStatsBarComponent],
      providers: [
        provideTranslateService(),
        {
          provide: NzIconService,
          useValue: {
            getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")),
            changeAssetsSource: () => undefined,
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation("en", en);
    translate.use("en");
    const fixture = TestBed.createComponent(ReportStatsBarComponent);
    Object.assign(fixture.componentInstance, inputs);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const text = (selector: string) => element.querySelector(selector)?.textContent.replace(/\s+/g, " ").trim();
    return { bar: fixture.componentInstance, element, text };
  };

  it("says how many of the pulls follow the boss's timeline, while that is on", () => {
    expect(statsSummary({ ...stats, aligned: 7 }).aligned).toBe(7);
    expect(render({ stats: { ...stats, aligned: 7 }, align: true }).text(".alignment")).toBe("Aligned 7 of 10 pulls");
    expect(render({ stats: { ...stats, aligned: 0 }, align: true }).text(".alignment")).toBe("Aligned 0 of 10 pulls");
    expect(render({ stats, align: false }).text(".alignment")).toBeUndefined();
  });

  it("says which role slots are not compared, and nothing without one", () => {
    expect(render({ stats, slots: ["Melee"] }).text(".slots")).toBe(
      "Role slots are not compared: Melee. Change job gives a slot the player's job."
    );
    expect(render({ stats }).text(".slots")).toBeUndefined();
  });

  it("has a checkbox for following the boss's timeline that asks for the change", () => {
    const { bar, element, text } = render({ stats, align: false });
    const changes: boolean[] = [];
    bar.alignChange.subscribe((on) => changes.push(on));
    const box = element.querySelector<HTMLInputElement>(".align input");

    expect(text(".align")).toBe("Follow the boss's timeline");
    expect(box.checked).toBe(false);
    box.click();
    expect(changes).toEqual([true]);
  });
});
