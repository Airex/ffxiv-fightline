import { ComponentFixture, TestBed } from "@angular/core/testing";
import { provideTranslateService } from "@ngx-translate/core";
import { GearSet, GearSheet, GearSource } from "../../core/GearSet";
import { GearError, XivGearService } from "../../services/XivGearService";
import { GearPickerComponent, PickedGear } from "./gearPicker.component";

const UUID = "0f1e2d3c-4b5a-6978-8796-a5b4c3d2e1f0";
const SHARED = `sl|${UUID}`;
const LINK = `https://xivgear.app/?page=${SHARED}`;

const setOf = (index: number, name: string, change: Partial<GearSet> = {}): GearSet => ({
  index, name, job: "WAR", level: 100,
  stats: { weaponDamage: 158, mainStat: 6795, determination: 2567, criticalHit: 3344, directHit: 1234, skillSpeed: 420, spellSpeed: 420, tenacity: 900, hp: 325262 },
  ...change,
});
const sheetOf = (...sets: GearSet[]): GearSheet => ({ page: SHARED, name: "Sheet", sets });

describe("GearPickerComponent", () => {
  let sheet: jest.Mock;
  let fixture: ComponentFixture<GearPickerComponent>;
  let picked: PickedGear[];

  /** The picker drawn for a Warrior; `answer` is what our server gives. */
  function open(inputs: Partial<GearPickerComponent> = {}, answer: GearSheet | GearError = sheetOf(setOf(0, "A"), setOf(2, "B"))) {
    sheet = jest.fn(async () => {
      if (answer instanceof GearError) {
        throw answer;
      }
      return answer;
    });
    TestBed.configureTestingModule({
      imports: [GearPickerComponent],
      providers: [provideTranslateService(), { provide: XivGearService, useValue: { sheet } }],
    });
    fixture = TestBed.createComponent(GearPickerComponent);
    fixture.componentRef.setInput("job", "WAR");
    Object.entries(inputs).forEach(([key, value]) => fixture.componentRef.setInput(key, value));
    picked = [];
    fixture.componentInstance.picked.subscribe((p) => picked.push(p));
    document.body.appendChild(fixture.nativeElement);
    // draws after every event, as the app does
    fixture.autoDetectChanges();
    return fixture.componentInstance;
  }

  afterEach(() => fixture?.nativeElement.remove());

  const root = (): HTMLElement => fixture.nativeElement;
  const text = (selector: string) => root().querySelector(selector)?.textContent.replace(/\s+/g, " ").trim();
  const settle = async () => {
    // past the answer, and the focus that is set once the part is drawn
    await new Promise((resolve) => setTimeout(resolve, 1));
    fixture.detectChanges();
  };
  const click = async (selector: string) => {
    root().querySelector<HTMLElement>(selector).click();
    await settle();
  };
  const type = (value: string) => {
    const input = root().querySelector<HTMLInputElement>("input");
    input.value = value;
    input.dispatchEvent(new Event("input"));
    return input;
  };
  /** Opens the chooser and loads a link. */
  const loadLink = async (link = LINK) => {
    await click(".gp-toggle");
    type(link);
    await click(".gp-load");
  };
  const message = () => fixture.componentInstance.message;
  const setNames = () => [...root().querySelectorAll(".gp-set-name")].map((e) => e.textContent);

  const source: GearSource = { page: SHARED, set: 2, name: "B" };

  it("is one quiet button with no source, and opens the chooser in its place", async () => {
    open();
    expect(root().querySelectorAll("button").length).toBe(1);
    expect(text(".gp-toggle")).toBe("gear.open");
    expect(root().querySelector("a")).toBeNull();

    await click(".gp-toggle");

    const input = root().querySelector<HTMLInputElement>("input");
    expect(root().querySelector("label").htmlFor).toBe(input.id);
    expect(document.activeElement).toBe(input);
    expect(root().querySelector(".gp-toggle").getAttribute("aria-expanded")).toBe("true");
    expect(sheet).not.toHaveBeenCalled();

    await click(".gp-toggle");
    expect(root().querySelector("input")).toBeNull();
  });

  it("lists the job's sets of a sheet, and picks the one pressed", async () => {
    open({ party: true }, sheetOf(setOf(0, "A"), setOf(2, ""), setOf(3, "Other", { job: "PLD" })));
    await loadLink();

    expect(sheet).toHaveBeenCalledWith(SHARED, true);
    // a set without a name goes by its place
    expect(setNames()).toEqual(["A", 'gear.set']);
    expect(text(".gp-set .gp-soft")).toBe("gear.hp");
    expect(picked).toEqual([]);

    await click("li:nth-child(2) .gp-set");

    expect(picked).toEqual([{ set: setOf(2, ""), source: { page: SHARED, set: 2, name: "" } }]);
    expect(root().querySelector(".gp-chooser")).toBeNull();
    expect(root().querySelector(".gp-sets")).toBeNull();
    expect(message()).toBeNull();
  });

  it("gives the keyboard back to its button once a set was picked with it", async () => {
    open();
    await loadLink();
    root().querySelector<HTMLElement>(".gp-set").focus();
    await click(".gp-set");
    expect(document.activeElement).toBe(root().querySelector(".gp-toggle"));
  });

  it("shows the line the place gives for a set", async () => {
    const line = jest.fn((set: GearSet, locale: string) => ({ key: `${set.name} ${locale}` }));
    open({ line, lang: "cn" });
    await loadLink();
    expect(text(".gp-set .gp-soft")).toBe("A zh-CN");
    // made once, not on every check
    fixture.detectChanges();
    expect(line).toHaveBeenCalledTimes(2);
  });

  it("picks the set a link names at once", async () => {
    open();
    await loadLink(`${LINK}&onlySetIndex=2`);
    expect(picked.map((p) => p.source)).toEqual([{ page: SHARED, set: 2, name: "B" }]);
  });

  it("lists the sets when the one the link names is for another job", async () => {
    open({}, sheetOf(setOf(0, "A"), setOf(1, "B"), setOf(2, "P", { job: "PLD" })));
    await loadLink(`${LINK}&onlySetIndex=2`);
    expect(picked).toEqual([]);
    expect(setNames()).toEqual(["A", "B"]);
  });

  it("picks the only set that fits at once", async () => {
    open({}, sheetOf(setOf(0, "A"), setOf(1, "P", { job: "PLD" })));
    await loadLink();
    expect(picked.map((p) => p.set.name)).toEqual(["A"]);
  });

  it("loads the job's best-in-slot sheet", async () => {
    open();
    await click(".gp-toggle");
    await click(".gp-bis");
    expect(sheet).toHaveBeenCalledWith("bis|war|current", false);
    await click(".gp-set");
    expect(picked[0].source).toEqual({ page: "bis|war|current", set: 0, name: "A" });
  });

  it("loads on Enter, which does not reach the dialog around it", async () => {
    open();
    const outside = jest.fn();
    document.body.addEventListener("keydown", outside);
    await click(".gp-toggle");
    const enter = () => new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });

    const pressed = enter();
    type(LINK).dispatchEvent(pressed);
    await settle();
    expect(sheet).toHaveBeenCalledTimes(1);
    expect(pressed.defaultPrevented).toBe(true);
    // nor does Enter on a button of the picker, which presses it
    const onButton = enter();
    root().querySelector(".gp-set").dispatchEvent(onButton);
    expect(onButton.defaultPrevented).toBe(false);
    expect(outside).not.toHaveBeenCalled();
    document.body.removeEventListener("keydown", outside);
  });

  it("loads a whole link as soon as it is pasted, and leaves other text alone", async () => {
    const picker = open();
    await click(".gp-toggle");
    const paste = (pasted: string) => {
      const event = { clipboardData: { getData: () => pasted }, preventDefault: jest.fn() };
      picker.onPaste(event as unknown as ClipboardEvent);
      return event.preventDefault;
    };
    expect(paste("hello")).not.toHaveBeenCalled();
    expect(sheet).not.toHaveBeenCalled();
    expect(paste(` ${LINK} `)).toHaveBeenCalled();
    expect(picker.text).toBe(LINK);
    await settle();
    expect(setNames()).toEqual(["A", "B"]);
  });

  describe("messages", () => {
    it("says when the text is no link to xivgear, and asks nothing", async () => {
      open();
      await loadLink("https://example.com/");
      expect(text("[role=status]")).toBe("gear.notLink");
      expect(sheet).not.toHaveBeenCalled();
    });

    it("says that it is loading", () => {
      const picker = open();
      picker.toggle();
      void picker.loadBis();
      expect(message()).toEqual({ key: "gear.loading" });
    });

    it.each([["notFound"], ["unavailable"]] as const)("has one message for a sheet that is not there and a site out of reach (%s)", async (reason) => {
      open({}, new GearError(reason));
      await loadLink();
      expect(message()).toEqual({ key: "gear.notFound" });
      expect(root().querySelector("input")).not.toBeNull();
    });

    it("says when the job has no best-in-slot sheet", async () => {
      open({}, new GearError("notFound"));
      await click(".gp-toggle");
      await click(".gp-bis");
      expect(message()).toEqual({ key: "gear.noBis", params: { job: "WAR" } });
    });

    it("does not say so when the server is out of reach", async () => {
      open({}, new GearError("unavailable"));
      await click(".gp-toggle");
      await click(".gp-bis");
      expect(message()).toEqual({ key: "gear.notFound" });
    });

    it("says when there were too many requests, for a best-in-slot sheet too", async () => {
      open({}, new GearError("rateLimited"));
      await loadLink();
      expect(message()).toEqual({ key: "gear.rateLimited" });
      await click(".gp-bis");
      expect(message()).toEqual({ key: "gear.rateLimited" });
    });

    it("names the jobs of a sheet for others", async () => {
      open({ lang: "en" }, sheetOf(setOf(0, "a", { job: "PLD" }), setOf(1, "b", { job: "PLD" }), setOf(2, "c", { job: "DRK" })));
      await loadLink();
      expect(message()).toEqual({ key: "gear.otherJob", params: { jobs: "PLD and DRK", job: "WAR" } });
      expect(picked).toEqual([]);
    });
  });

  describe("level", () => {
    const old = sheetOf(setOf(0, "A", { level: 90 }));

    it("is a note where any level will do", async () => {
      open({ level: 100 }, old);
      await loadLink();
      expect(picked.length).toBe(1);
      expect(message()).toEqual({ key: "gear.otherLevel", params: { level: 90, wanted: 100 } });
    });

    it("is not asked about where there is none", async () => {
      open({ level: null }, old);
      await loadLink();
      expect(picked.length).toBe(1);
      expect(message()).toBeNull();
    });

    it("refuses a sheet of another level where it is strict", async () => {
      open({ level: 100, strictLevel: true }, old);
      await loadLink(`${LINK}&onlySetIndex=0`);
      expect(picked).toEqual([]);
      expect(message()).toEqual({ key: "gear.onlyLevel", params: { level: "90", wanted: 100 } });
    });

    it("shows sets of another level, not to be chosen, where it is strict", async () => {
      open({ level: 100, strictLevel: true }, sheetOf(setOf(0, "A"), setOf(1, "B"), setOf(2, "Old", { level: 90 })));
      await loadLink();
      expect([...root().querySelectorAll<HTMLButtonElement>(".gp-set")].map((b) => b.disabled)).toEqual([false, false, true]);
      expect(text("li:nth-child(3) .gp-soft")).toBe("gear.level · gear.hp");
    });
  });

  describe("with a source", () => {
    it("links to the set, and says when it was changed", () => {
      open({ source: { ...source, edited: true } });
      const link = root().querySelector("a");
      expect(link.textContent).toBe("B");
      expect(link.getAttribute("href")).toBe(`https://xivgear.app/?page=sl%7C${UUID}&onlySetIndex=2`);
      expect(link.target).toBe("_blank");
      expect(link.rel).toBe("noopener noreferrer");
      expect(text(".gp-changed")).toBe("gear.changed");
      expect(text(".gp-toggle")).toBe("gear.another");
      fixture.componentRef.setInput("source", source);
      fixture.detectChanges();
      expect(root().querySelector(".gp-changed")).toBeNull();
    });

    it("shows no source that is not one", () => {
      open({ source: { page: "javascript:alert(1)", set: 0, name: "x" } });
      expect(root().querySelector("a")).toBeNull();
      expect(text(".gp-toggle")).toBe("gear.open");
    });

    it("takes the set again, where it is now, no longer changed", async () => {
      open({ source: { ...source, set: 7, edited: true } });
      await click(".gp-refresh");
      expect(sheet).toHaveBeenCalledWith(SHARED, false);
      expect(picked.map((p) => p.source)).toEqual([source]);
    });

    it("says when the set is gone, and lists what is there", async () => {
      open({ source: { ...source, name: "Gone" } });
      await click(".gp-refresh");
      expect(picked).toEqual([]);
      expect(message()).toEqual({ key: "gear.gone", params: { name: "Gone" } });
      expect(setNames()).toEqual(["A", "B"]);
      await click(".gp-set");
      expect(picked[0].source).toEqual({ page: SHARED, set: 0, name: "A" });
    });
  });

  describe("answers that come too late", () => {
    /** Our server answers when told to, in any order. */
    function slow(inputs: Partial<GearPickerComponent> = {}) {
      const picker = open(inputs);
      const answers: ((s: GearSheet) => void)[] = [];
      sheet.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
      return { picker, answers };
    }
    const one = sheetOf(setOf(0, "A"));

    it("are dropped after a newer request", async () => {
      const { picker, answers } = slow();
      picker.toggle();
      const first = picker.loadBis();
      picker.text = LINK;
      const second = picker.loadLink();
      answers[1](sheetOf(setOf(5, "New")));
      await second;
      answers[0](one);
      await first;
      expect(picked.map((p) => p.source)).toEqual([{ page: SHARED, set: 5, name: "New" }]);
    });

    it("are dropped after the job changed", async () => {
      const { picker, answers } = slow();
      picker.toggle();
      const load = picker.loadBis();
      fixture.componentRef.setInput("job", "PLD");
      fixture.detectChanges();
      answers[0](one);
      await load;
      expect(picked).toEqual([]);
      expect(picker.open).toBe(false);
      expect(picker.message).toBeNull();
    });

    it("are dropped after the chooser was closed", async () => {
      const { picker, answers } = slow();
      picker.toggle();
      const load = picker.loadBis();
      picker.toggle();
      answers[0](one);
      await load;
      expect(picked).toEqual([]);
    });

    it("are dropped after the picker is gone", async () => {
      const { picker, answers } = slow({ source });
      const load = picker.refresh();
      fixture.destroy();
      answers[0](sheetOf(setOf(2, "B")));
      await load;
      expect(picked).toEqual([]);
    });
  });
});
