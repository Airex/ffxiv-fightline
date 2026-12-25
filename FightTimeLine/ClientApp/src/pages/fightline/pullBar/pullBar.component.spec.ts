import { TestBed } from "@angular/core/testing";
import { provideTranslateService, TranslateService } from "@ngx-translate/core";
import { NzIconService } from "ng-zorro-antd/icon";
import { of } from "rxjs";
import en from "../../../assets/i18n/lang_en.json";
import { alignmentLine, PullBarComponent, parseWindow, pullCounts } from "./pullBar.component";
import { PullComparison, PullData } from "../../../core/PullComparison";
import { PullAlignment } from "../../../core/PullAlignment";
import { startOffsetConst } from "../../../core/Utils";

describe("the pull comparison bar", () => {
  const result: PullComparison = {
    planned: [
      { usageId: "a", jobId: "WAR", abilityId: "r", planned: 0, pullAt: 1000, status: "onTime", delta: 1000 },
      { usageId: "b", jobId: "WAR", abilityId: "r", planned: 0, pullAt: 9000, status: "late", delta: 9000 },
      { usageId: "c", jobId: "WAR", abilityId: "r", planned: 0, status: "missed", delta: 0 },
      { usageId: "d", jobId: "WAR", abilityId: "r", planned: 0, status: "notReached", delta: 0 },
      { usageId: "e", jobId: "WAR", abilityId: "r", planned: 0, status: "notReached", delta: 0 },
    ],
    extra: [{ jobId: "WAR", abilityId: "p", at: 0 }],
    unmatchedJobs: [],
    slots: [],
    unmatchedPlayers: [],
  };

  it("counts the planned uses by how they went, then the uses not in the plan", () => {
    expect(pullCounts(result).map((c) => [c.status, c.count])).toEqual([
      ["onTime", 1],
      ["late", 1],
      ["early", 0],
      ["missed", 1],
      ["notReached", 2],
      ["extra", 1],
    ]);
    expect(pullCounts(undefined)).toEqual([]);
  });

  it("takes a window of whole seconds, 0..30", () => {
    expect(parseWindow("5")).toBe(5);
    expect(parseWindow("2,6")).toBe(3);
    expect(parseWindow("-1")).toBe(0);
    expect(parseWindow("99")).toBe(30);
    expect(parseWindow("")).toBeUndefined();
    expect(parseWindow("x")).toBeUndefined();
  });

  it("asks for a new window only when it changes", () => {
    const bar = new PullBarComponent();
    const changes: number[] = [];
    bar.windowChange.subscribe((s) => changes.push(s));
    bar.seconds = 3;

    bar.setWindow("3");
    bar.setWindow("abc");
    bar.setWindow("6");
    expect(changes).toEqual([6]);
  });

  describe("following the boss's timeline", () => {

    const render = (inputs: Partial<PullBarComponent>) => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [PullBarComponent],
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
      const fixture = TestBed.createComponent(PullBarComponent);
      Object.assign(fixture.componentInstance, inputs);
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;
      const text = (selector: string) => element.querySelector(selector)?.textContent.replace(/\s+/g, " ").trim();
      return { bar: fixture.componentInstance, element, text };
    };

    const pull = { code: "abc", fight: 3, name: "Boss" } as PullData;
    /** An alignment with these stretches: where each begins in the pull (s), and its shift (ms). */
    const aligned = (...stretches: [number, number][]): PullAlignment => ({
      aligned: true,
      stretches: stretches.map(([begins, shift]) => {
        const at = startOffsetConst + begins * 1000;
        return { begins: at, cut: at, shift, anchors: 5 };
      }),
      matched: 5,
      planAnchors: 5,
      skipped: [],
    });
    const not = (reason: PullAlignment["reason"]): PullAlignment => ({ ...aligned(), aligned: false, reason });
    const line = (alignment: PullAlignment | undefined) =>
      render({ pull, result: { ...result, ...(alignment ? { alignment } : {}) } }).text(".alignment");

    it("says from when the pull runs how far ahead or behind, without the stretches under 2 s", () => {
      expect(line(aligned([6, -1000], [77, 8400], [318, -11000], [799, -39000]))).toBe(
        "from 1:17 8 s behind · from 5:18 11 s ahead · from 13:19 39 s ahead"
      );
      expect(line(aligned([6, -1999], [100, 1500]))).toBe("The pull runs with the plan's boss timeline.");
      // from 2 s on it is told
      expect(alignmentLine(aligned([6, -2000])).stretches).toEqual([{ from: "0:06", seconds: 2, shiftKey: "pullComparison.shift.ahead" }]);
    });

    it("says how far a pull that begins at a checkpoint is ahead or behind there, not that it left out the plan before", () => {
      const startsAt = startOffsetConst + 373_000;
      expect(line({ ...aligned([6, -373000]), startsAt })).toBe("The pull runs with the plan's boss timeline.");
      expect(line({ ...aligned([6, -373000], [100, -380000]), startsAt })).toBe("from 1:40 7 s ahead");
    });

    it("says why the pull is not aligned, and nothing with the switch off", () => {
      const unmatched = "Not aligned: the pull's boss casts could not be matched with the plan's.";
      expect(line(not("noPlanCasts"))).toBe("Not aligned: the plan has no boss attacks timed by casts from FFLogs.");
      expect(line(not("noPullCasts"))).toBe(unmatched);
      expect(line(not("noMatch"))).toBe(unmatched);
      expect(line(undefined)).toBeUndefined();
    });

    it("has a checkbox for it that asks for the change", () => {
      const { bar, element, text } = render({ pull, result, align: true });
      const changes: boolean[] = [];
      bar.alignChange.subscribe((on) => changes.push(on));
      const box = element.querySelector<HTMLInputElement>(".align input");

      expect(text(".align")).toBe("Follow the boss's timeline");
      expect(box.checked).toBe(true);
      box.click();
      expect(changes).toEqual([false]);
      expect(render({ pull, result, align: false }).element.querySelector<HTMLInputElement>(".align input").checked).toBe(false);
    });

    it("says which role slots are not compared, and nothing without one", () => {
      expect(render({ pull, result, slots: ["Tank", "Pure healer"] }).text(".slots")).toBe(
        "Role slots are not compared: Tank, Pure healer. Change job gives a slot the player's job."
      );
      expect(render({ pull, result }).text(".slots")).toBeUndefined();
    });

    it("counts the uses the pull did not reach", () => {
      expect(render({ pull, result }).text(".count.notReached")).toBe("2 not reached");
    });
  });
});
