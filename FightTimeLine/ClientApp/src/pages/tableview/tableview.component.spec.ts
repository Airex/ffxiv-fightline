// the test helpers first, as the other specs: loading the commands first meets UndoRedo half loaded
import { addPhase, aoe, boss, job, jobs, play } from "../../tests/testFunctions";
import { NgClass, NgStyle } from "@angular/common";
import { Component, NO_ERRORS_SCHEMA } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { FormsModule } from "@angular/forms";
import { provideNoopAnimations } from "@angular/platform-browser/animations";
import { provideTranslateService, TranslatePipe } from "@ngx-translate/core";
import { NzDropdownMenuComponent } from "ng-zorro-antd/dropdown";
import { NzIconService } from "ng-zorro-antd/icon";
import { of } from "rxjs";
import { ViewOnlyTagComponent } from "../../components/viewOnlyTag/viewOnlyTag.component";
import { Parser } from "../../core/Parser";
import { ReportFightsResponse } from "../../core/FFLogs";
import { defaultView } from "../../core/Models";
import { TableViewTemplate } from "../../core/BaseExportTemplate";
import { BossAttackDefensiveTemplateV2 } from "../../core/ExportTemplates/BossAttackDefensiveTemplate";
import { CheatSheetTemplate } from "../../core/ExportTemplates/CheatSheetTemplate";
import { CooldownUseTemplate } from "../../core/ExportTemplates/CooldownUseTemplate";
import { PullComparisonTemplate } from "../../core/ExportTemplates/PullComparisonTemplate";
import { IdGenerator } from "../../core/Generators";
import { PresenterManager } from "../../core/PresentationManager";
import { attackTimeEditor } from "../../core/TableActions";
import { startOffsetConst, Utils } from "../../core/Utils";
import { LocalStorageService } from "../../services/LocalStorageService";
import { TableViewComponent } from "./tableview.component";

// the page is not made here: it needs every service, and this is what it does with who can change the plan
describe("the table page and who can change the plan", () => {
  const page = (options: { viewOnly?: boolean; compact?: boolean } = {}) =>
    Object.assign(Object.create(TableViewComponent.prototype), {
      planAccess: { viewOnly: !!options.viewOnly },
      compact: !!options.compact,
      contextMenu: { close: jest.fn() },
      editing: { rowId: "b1" },
      markedIds: ["b1"],
      tpl: {
        getActions: () => [{ id: "remove", place: "row" }, { id: "add", place: "table" }],
        getEditors: () => [{ column: "time" }],
      },
    });
  const taken = (p: any) => {
    p.takeActions();
    return [p.editable, p.actions.length, p.editors.length, p.tableActions.map((a: { id: string }) => a.id)];
  };

  it("edits a plan the user can change, not a view-only one and not on a phone", () => {
    expect(taken(page())).toEqual([true, 2, 1, ["add"]]);
    expect(taken(page({ viewOnly: true }))).toEqual([false, 0, 0, []]);
    expect(taken(page({ compact: true }))).toEqual([false, 0, 0, []]);
  });

  it("closes what was open to change the plan when it becomes view-only, and gives it back after", () => {
    const p = page();
    taken(p);
    expect(p.editing).not.toBeNull();

    p.planAccess.viewOnly = true;
    taken(p);
    expect(p.editing).toBeNull();
    expect(p.markedIds).toEqual([]);
    expect(p.contextMenu.close).toHaveBeenCalled();

    p.planAccess.viewOnly = false;
    expect(taken(p)).toEqual([true, 2, 1, ["add"]]);
  });
});

describe("the table page and Change job", () => {
  const page = (viewOnly: boolean) =>
    Object.assign(Object.create(TableViewComponent.prototype), {
      planAccess: { viewOnly },
      compact: false,
      visStorage: { holders: { jobs: { get: (): undefined => undefined } }, presenter: { fightLevel: 100 } },
      gameService: {},
      storage: { getObject: jest.fn(() => undefined) },
      sidepanel: { setSidePanel: jest.fn() },
    });

  it("opens it where the table is edited, not on a view-only plan", () => {
    const viewed = page(true);
    viewed.changeJob("war");
    expect(viewed.storage.getObject).not.toHaveBeenCalled();

    const edited = page(false);
    edited.changeJob("war");
    expect(edited.storage.getObject).toHaveBeenCalled();
  });
});

describe("the table page and the pulls of its link", () => {
  const report = {
    fights: [{ id: 3, name: "Boss", start_time: 0, end_time: 60000 }],
    friendlies: [],
    friendlyPets: [],
    enemies: [],
  } as unknown as ReportFightsResponse;
  const read = async (main: { pullOnTimeSeconds?: number; pullAlign?: boolean }) => {
    const parser = new Parser(3, report);
    parser.setEvents([]);
    const page = Object.assign(Object.create(TableViewComponent.prototype), {
      gameService: { jobRegistry: {}, dataService: { getEvents: async () => parser, getPullsForStats: async (): Promise<unknown[]> => [] } },
      settingsService: { load: () => ({ main }) },
      notification: { showUnableToImport: jest.fn() },
    });
    page.loadPull("abc", 3);
    page.loadReportStats("abc", [3]);
    await new Promise((resolve) => setTimeout(resolve));
    return [page.pull, page.reportStats].map((x: { onTimeMs: number; align: boolean }) => [x.onTimeMs, x.align]);
  };

  it("reads the window and following the boss's timeline from the settings, on when not set", async () => {
    expect(await read({})).toEqual([[3000, true], [3000, true]]);
    expect(await read({ pullOnTimeSeconds: 5, pullAlign: false })).toEqual([[5000, false], [5000, false]]);
  });
});

/** The page's template over the few things its top bar reads: the page itself needs every service. */
@Component({
  selector: "tableview-template",
  templateUrl: "./tableview.component.html",
  imports: [ViewOnlyTagComponent, NzDropdownMenuComponent, NgClass, NgStyle, FormsModule, TranslatePipe],
  schemas: [NO_ERRORS_SCHEMA],
})
class TableViewTemplateComponent {
  planAccess = { viewOnly: false, editorsOnly: false, hint: "Only the owner (Alice)" };
  compact = false;
  gameService = {};
  authenticationService = {};
  fightHubService = { users: [] as unknown[] };
  sync = { state: "ok" };
  image = { title: "" };
  actions: unknown[] = [];
  legend: unknown[] = [];
  set = { headers: [] as unknown[] };
  filtered: unknown[] = [];
  menu = { groups: [] as unknown[] };
  trackByName = (index: number) => index;
  trackByRow = (index: number) => index;
}

describe("the table page on a published copy", () => {
  const load = (fight: object) => {
    const session = { prepareReplay: jest.fn((): unknown[] => ["replayed"]), start: jest.fn() };
    const page = Object.assign(Object.create(TableViewComponent.prototype), {
      template: "defence",
      dialogService: { executeWithLoading: (_: string, run: (ref: { close(): void }) => void) => run({ close: jest.fn() }) },
      fightService: {
        getFight: () => of(fight),
        getCommandsAfter: jest.fn(() => of({ items: [], lastId: 3 })),
        getCommandsSince: jest.fn(() => of({ items: [], lastId: 3 })),
      },
      planSync: { follow: jest.fn(() => session), describe: jest.fn() },
      planAccess: { fromFight: jest.fn(), viewOnly: true },
      fightLineController: { data: { fight }, loader: { loadFight: jest.fn() } },
      notification: { showUnknownJobs: jest.fn() },
      visStorage: { holders: { unreadJobs: { jobs: [] } } },
      gameService: { jobRegistry: { setLevel: jest.fn() } },
      contextMenu: { close: jest.fn() },
      templates: { defence: class { getLegend = (): unknown[] => []; getLegendHint = (): undefined => undefined; onExecuted = of(); } },
      loadTable: jest.fn(),
    });
    page.load("p1");
    return { page, session };
  };

  it("neither follows it nor asks for its commands, as it does for a plan", () => {
    const { page } = load({ id: "p1", data: "{}", published: { id: "p1" } });
    expect(page.planSync.follow).not.toHaveBeenCalled();
    expect(page.fightService.getCommandsAfter).not.toHaveBeenCalled();
    expect(page.fightService.getCommandsSince).not.toHaveBeenCalled();
    expect(page.fightLineController.loader.loadFight).toHaveBeenCalledWith(expect.anything(), {}, []);
    expect(page.planAccess.fromFight).toHaveBeenCalled();
    expect(page.loadTable).toHaveBeenCalled();

    const plan = load({ id: "f1", data: '{"seq":3}' });
    expect(plan.page.planSync.follow).toHaveBeenCalled();
    expect(plan.page.fightService.getCommandsAfter).toHaveBeenCalled();
    expect(plan.session.start).toHaveBeenCalledWith(3);
  });

  it("leaves room for the bar over the table", () => {
    const height = (published?: { offsetHeight: number }) => {
      const page = Object.assign(Object.create(TableViewComponent.prototype), { legend: [], publishedBarElement: published });
      page.resizeHandler();
      return parseInt(page.tableHeight, 10);
    };
    expect(height() - height({ offsetHeight: 38 })).toBe(38);
  });
});

describe("the View only tag of the table page", () => {
  const tag = (viewOnly: boolean, compact = false) => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TableViewTemplateComponent],
      providers: [
        provideTranslateService(),
        provideNoopAnimations(),
        {
          provide: NzIconService,
          useValue: {
            getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")),
            changeAssetsSource: () => undefined,
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(TableViewTemplateComponent);
    fixture.componentInstance.planAccess.viewOnly = viewOnly;
    fixture.componentInstance.compact = compact;
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).querySelector("toolbar .view-only");
  };

  it("is in the top bar while the plan is view-only for the user, with who can change it, on a phone too", () => {
    for (const compact of [false, true]) {
      expect(tag(true, compact).textContent.trim()).toBe("fightline.viewOnly.tag");
      expect(tag(true, compact).getAttribute("aria-description")).toBe("Only the owner (Alice)");
    }
  });

  it("is not there for a plan the user can change", () => {
    expect(tag(false)).toBeNull();
  });
});

describe("the plan's notes on the table page", () => {
  const page = (options: { viewOnly?: boolean; compact?: boolean } = {}) =>
    Object.assign(Object.create(TableViewComponent.prototype), {
      planAccess: { viewOnly: !!options.viewOnly },
      compact: !!options.compact,
      sidepanel: { setSidePanel: jest.fn() },
      notes: { unsaved: false },
    });

  it("open with the button of the top bar, which a picture of the table does not have", () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TableViewTemplateComponent],
      providers: [
        provideTranslateService(),
        provideNoopAnimations(),
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")), changeAssetsSource: (): void => undefined } },
      ],
    });
    const fixture = TestBed.createComponent(TableViewTemplateComponent);
    const showNotes = jest.fn();
    Object.assign(fixture.componentInstance, { showNotes });
    for (const compact of [false, true]) {
      fixture.componentInstance.compact = compact;
      fixture.changeDetectorRef.markForCheck();
      fixture.detectChanges();
      const element = fixture.nativeElement as HTMLElement;
      expect(element.querySelectorAll("notesButton")).toHaveLength(1);
      expect(element.querySelector("toolbar notesButton")).not.toBeNull();
      expect(element.querySelector(".tv-capture notesButton, .tv-capture sidepanel")).toBeNull();
    }
    fixture.nativeElement.querySelector("notesButton").dispatchEvent(new CustomEvent("opened"));
    expect(showNotes).toHaveBeenCalledTimes(1);

    const p = page();
    p.showNotes();
    expect(p.sidepanel.setSidePanel).toHaveBeenCalledWith("notes");
  });

  // a table is opened for the table: the dot of the button says that there are some
  it("do not open by themselves when a table is opened", () => {
    const fight = { id: "f1", data: '{"note":"# Strategy","seq":3}' };
    const p = Object.assign(page(), {
      template: "defence",
      dialogService: { executeWithLoading: (_: string, run: (ref: { close(): void }) => void) => run({ close: jest.fn() }) },
      fightService: { getFight: () => of(fight), getCommandsAfter: () => of({ items: [], lastId: 3 }) },
      planSync: { follow: (): undefined => undefined, describe: jest.fn() },
      fightLineController: { data: { fight }, loader: { loadFight: jest.fn() } },
      notification: { showUnknownJobs: jest.fn() },
      visStorage: { holders: { unreadJobs: { jobs: [] }, note: "# Strategy" } },
      gameService: { jobRegistry: { setLevel: jest.fn() } },
      templates: { defence: class { getLegend = (): unknown[] => []; getLegendHint = (): undefined => undefined; getActions = (): unknown[] => []; getEditors = (): unknown[] => []; onExecuted = of(); } },
      loadTable: jest.fn(),
    });
    p.planAccess.fromFight = jest.fn();
    p.load("f1");
    expect(p.loadTable).toHaveBeenCalled();
    expect(p.sidepanel.setSidePanel).not.toHaveBeenCalled();
  });

  it("make the browser ask before the page goes while they are not saved", () => {
    const p = page();
    const preventDefault = jest.fn();
    p.beforeUnloadHandler({ preventDefault });
    expect(preventDefault).not.toHaveBeenCalled();
    p.notes.unsaved = true;
    p.beforeUnloadHandler({ preventDefault });
    expect(preventDefault).toHaveBeenCalledTimes(1);
  });
});

describe("the table page and a checkpoint", () => {
  const checkpoint = { id: "checkpoint_1", row: { cells: [] as unknown[], checkpoint: "Checkpoint" }, checkpoint: "Checkpoint", cells: [] as unknown[] };
  const attack = (id: string, visible = true) => ({ id, row: { cells: [{ items: [] as unknown[] }], filterData: { visible } }, attack: { id }, cells: [] as unknown[] });
  const page = (rows: unknown[] = [], phases: object[] = []) =>
    Object.assign(Object.create(TableViewComponent.prototype), {
      rows,
      filterData: { time: ["x"] },
      set: { columns: [{ name: "time", filterFn: (_: unknown, row: { filterData: { visible: boolean } }) => row.filterData.visible }] },
      visStorage: {
        holders: { bossDownTime: { getAll: () => phases } },
        presenter: { view: defaultView(), checkpoints: () => [startOffsetConst + 360_000], fflogsSource: false },
      },
      tpl: { loadOptions: (): unknown[] => [] },
    });

  it("keeps its row while a row after it passes the filters", () => {
    const shown = page([attack("a"), checkpoint, attack("b")]);
    shown.filterChange(null, null);
    expect(shown.filtered.map((r: { id: string }) => r.id)).toEqual(["a", "checkpoint_1", "b"]);

    const last = page([attack("a"), checkpoint, attack("b", false)]);
    last.filterChange(null, null);
    expect(last.filtered.map((r: { id: string }) => r.id)).toEqual(["a"]);

    const none = page([checkpoint, attack("b", false)]);
    none.filterChange(null, null);
    expect(none.filtered).toEqual([]);
  });

  it("has a switch of its own for the clock, on at first, only with a checkpoint in the plan", () => {
    const phase = { start: new Date(startOffsetConst), end: new Date(startOffsetConst + 360_000), checkpoint: true };
    const clock = (p: any) => p.createOptions().find((o: { name: string }) => o.name === "clk");
    expect(clock(page([], [phase]))).toMatchObject({ defaultValue: true, visible: true });
    expect(clock(page()).visible).toBe(false);

    // opened from a plan that shows the running clock, it goes on so
    const off = page([], [phase]);
    off.visStorage.presenter.view.checkpointClock = false;
    expect(clock(off).initialValue).toBe(false);
  });

  it("says the time since the checkpoint while a time after it is edited", () => {
    const p = page();
    const editing = (text: string, editor: object = attackTimeEditor) => Object.assign(p, { editing: { editor, text } }).editSince;
    expect([editing("6:20"), editing("380"), editing("5:00"), editing("x")]).toEqual(["00:20", "00:20", undefined, undefined]);
    expect(editing("6:20", {})).toBeUndefined();
    p.visStorage.presenter.view.checkpointClock = false;
    expect(editing("6:20")).toBeUndefined();
  });

  it("draws the row over every column", () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TableViewTemplateComponent],
      providers: [
        provideTranslateService(),
        provideNoopAnimations(),
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")), changeAssetsSource: () => undefined } },
      ],
    });
    const fixture = TestBed.createComponent(TableViewTemplateComponent);
    Object.assign(fixture.componentInstance, { set: { headers: [], columns: [{}, {}, {}] }, filtered: [checkpoint] });
    fixture.detectChanges();
    const cell = (fixture.nativeElement as HTMLElement).querySelector<HTMLTableCellElement>("tr.tv-checkpoint > td");
    expect(cell.textContent.trim()).toBe("Checkpoint");
    expect(cell.colSpan).toBe(3);
  });
});

describe("the table page and one phase", () => {
  afterEach(() => localStorage.clear());

  /** A plan of two phases with an attack in each and one after them. */
  const twoPhases = () => {
    const p = play(job("WAR"), boss("0:30", "A", aoe), boss("1:30", "B", aoe), boss("5:00", "C", aoe), jobs.WAR("1:28", "Reprisal"));
    return { p, p1: addPhase(p, "0:00", "1:00", "P1"), p2: addPhase(p, "1:00", "2:00", "P2") };
  };
  /** The page with this plan, table and link, its table built. */
  const open = (p: ReturnType<typeof play>, query = "", tpl: TableViewTemplate = new BossAttackDefensiveTemplateV2()) => {
    const presenter = new PresenterManager(new LocalStorageService());
    presenter.view = defaultView();
    const address = { url: "/table/f1/defence" + (query && "?" + query) };
    const page = Object.assign(Object.create(TableViewComponent.prototype), {
      fightId: "f1",
      template: "defence",
      tpl,
      actions: [],
      editors: [],
      filterData: {},
      selectedTarget: {},
      image: { title: "", hideUnmitigated: false },
      idgen: new IdGenerator(),
      visStorage: { holders: p.holders, presenter },
      gameService: { jobRegistry: { setLevel: jest.fn() } },
      fightLineController: { data: { fight: { id: "f1", name: "Week 2" } }, view: { applyFilter: jest.fn() }, attacks: { stampAttack: jest.fn() } },
      translate: { instant: (key: string) => "t:" + key },
      location: { path: () => address.url, replaceState: (url: string) => (address.url = url) },
    });
    page.loadTable();
    return { page, address };
  };
  const names = (page: any) => page.filtered.map((r: { attack: { attack: { name: string } } }) => r.attack.attack.name);
  const optionNames = (page: any) => page.options.map((o: { name: string }) => o.name);
  const items = (page: any) => page.options[0].options.items.map((i: { text: string }) => i.text);

  it("has the option first for a table in time order, and not for another", () => {
    const { p } = twoPhases();
    expect(optionNames(open(p).page)[0]).toBe("ph");
    expect(optionNames(open(p, "", new CooldownUseTemplate()).page)).not.toContain("ph");
  });

  it("opens the phase of its link, and the whole fight for one the plan does not have", () => {
    const { p, p2 } = twoPhases();
    const { page } = open(p, "ph=" + p2);
    expect([names(page), page.phaseLabel]).toEqual([["B"], "P2"]);
    const dead = open(p, "ph=gone").page;
    expect([names(dead), dead.phaseLabel]).toEqual([["A", "B", "C"], undefined]);
    // a table without the option takes nothing from it
    expect(open(p, "ph=" + p2, new CooldownUseTemplate()).page.phaseLabel).toBeUndefined();
  });

  it("names Outside phases in the language of the page", () => {
    const { page } = open(twoPhases().p, "ph=none");
    expect([names(page), page.phaseLabel]).toEqual([["C"], "t:tableview.phase.outside"]);
  });

  it("lists the phases again when one is renamed, with what was chosen", () => {
    const { p, p2 } = twoPhases();
    const { page } = open(p, `ph=${p2}&h=true`);
    p.controller.downtimes.setDownTimeComment(p2, "Adds");
    page.loadTable();
    expect(items(page)).toContain("Adds");
    expect([names(page), page.phaseLabel, page.currentOptions.h]).toEqual([["B"], "Adds", true]);
    // the form of the options starts with what is chosen, and what Show Healing shows stays shown
    expect(page.options[0].initialValue).toBe(p2);
    expect(page.options.find((o: { name: string }) => o.name === "hr").visible).toBe(true);
  });

  it("shows the whole fight when the phase picked is removed, in its link too", () => {
    const { p, p2 } = twoPhases();
    const { page, address } = open(p, `l=90&ph=${p2}`);
    p.controller.downtimes.removeDownTime(p2);
    page.loadTable();
    expect([names(page), page.phaseLabel, page.currentOptions.ph]).toEqual([["A", "B", "C"], undefined, "all"]);
    expect(address.url).toBe("/table/f1/defence?l=90");
  });

  it("lists a phase without a name by the clock switched in the options", () => {
    const { p } = twoPhases();
    const last = addPhase(p, "2:00", "3:00");
    p.controller.downtimes.setDownTimeCheckpoint(addPhase(p, "1:50", "2:00", "Door"), true);
    const { page } = open(p, "ph=" + last);
    page.visStorage.presenter.checkpoints = () => [Utils.getDateFromOffset("2:00").valueOf()];
    page.loadTable();
    expect(page.phaseLabel).toBe("00:00–01:00");
    page.optionsChanged({ ...page.currentOptions, clk: false });
    expect(page.phaseLabel).toBe("02:00–03:00");
    expect(items(page)).toContain("02:00–03:00");
  });

  it("goes back to the whole fight with the × of the tag", () => {
    const { p, p2 } = twoPhases();
    const { page, address } = open(p, `ph=${p2}&l=90`);
    page.showWholeFight();
    expect([names(page), page.phaseLabel]).toEqual([["A", "B", "C"], undefined]);
    expect([page.currentOptions.ph, page.currentOptions.l, page.options[0].initialValue]).toEqual(["all", 90, "all"]);
    expect(address.url).toBe("/table/f1/defence?l=90");
  });

  it("offers the phase in the title of the picture, until another title is typed", () => {
    const { p, p1, p2 } = twoPhases();
    const { page } = open(p, "ph=" + p2);
    const title = () => {
      page.imageOpenChange(true);
      return page.image.title;
    };
    expect(title()).toBe("Week 2 — P2");
    page.optionsChanged({ ...page.currentOptions, ph: p1 });
    expect(title()).toBe("Week 2 — P1");
    page.showWholeFight();
    expect(title()).toBe("Week 2");
    page.image.title = "Mine";
    page.optionsChanged({ ...page.currentOptions, ph: p1 });
    expect(title()).toBe("Mine");

    const sheet = open(p, "ph=" + p2, new CheatSheetTemplate()).page;
    sheet.imageOpenChange(true);
    expect(sheet.image.title).toBe(p.holders.jobs.get("WAR").translated + " — Week 2 — P2");
  });

  it("says that the phase has no rows, unless the table says something of its own", () => {
    const { p } = twoPhases();
    const empty = addPhase(p, "3:00", "4:00", "Nothing");
    const { page } = open(p, "ph=" + empty);
    expect([page.filtered, page.emptyText]).toEqual([[], "tableview.phase.empty"]);
    page.showWholeFight();
    expect(page.emptyText).toBeUndefined();

    const own = Object.assign(new BossAttackDefensiveTemplateV2(), { getEmptyText: () => "own" });
    expect(open(p, "ph=" + empty, own).page.emptyText).toBe("own");
  });

  it("keeps the pull of its link when an option changes", () => {
    const { p, p2 } = twoPhases();
    const { page, address } = open(p, "pull=abc:3", new PullComparisonTemplate());
    page.optionsChanged({ ...page.currentOptions, ph: p2 });
    const query = new URLSearchParams(address.url.split("?")[1]);
    expect([query.get("pull"), query.get("ph")]).toEqual(["abc:3", p2]);
  });

  it("copies a link that opens the table as it is, from the menu; the Share dialog copies the one it shows", async () => {
    const { p, p2 } = twoPhases();
    const { page } = open(p, "pull=abc:3&ph=" + p2);
    const writeText = jest.fn(async (): Promise<void> => undefined);
    Object.assign(page, { planAccess: {}, notification: { info: jest.fn(), warn: jest.fn() }, dialogService: {} });
    const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    try {
      page.copyLink();
      page.copyLink(false);
      page.showWholeFight();
      page.copyLink();
      await new Promise((resolve) => setTimeout(resolve));
    } finally {
      if (clipboard) {
        Object.defineProperty(navigator, "clipboard", clipboard);
      } else {
        delete (navigator as any).clipboard;
      }
    }
    const link = location.origin + "/table/f1/defence";
    expect(writeText.mock.calls).toEqual([[link + "?ph=" + encodeURIComponent(p2)], [link], [link]]);
  });

  it("adds a chip of the palette in the phase, after the last attack there", () => {
    const { p, p2 } = twoPhases();
    const { page } = open(p, "ph=" + p2);
    const stamped = () => Utils.formatTime(page.fightLineController.attacks.stampAttack.mock.calls.pop()[1]);
    page.stamp({});
    expect(stamped()).toBe("01:40");
    page.showWholeFight();
    page.stamp({});
    expect(stamped()).toBe("05:10");
    // after the attack selected, whatever the phase
    page.selectedTarget = { attack: p.holders.bossAttacks.get(p.attackId("A")) };
    page.stamp({});
    expect(stamped()).toBe("00:35");
  });

  it("gives its actions the phase it shows", () => {
    const { p, p2 } = twoPhases();
    const access = { authenticatedChanged: of() };
    const args = Array.from({ length: 22 }, () => ({}) as any);
    args[1] = access;
    args[3] = { holders: p.holders, presenter: {} };
    const made = new (TableViewComponent as any)(...args);
    expect(made.host.phase).toBeUndefined();
    made.phase = open(p, "ph=" + p2).page.phase;
    expect(made.host.phase).toEqual({ from: Utils.getDateFromOffset("1:00").valueOf(), to: Utils.getDateFromOffset("2:00").valueOf() });
  });

  it("lets go of a selected attack that the phase picked leaves out", () => {
    const { p, p2 } = twoPhases();
    const { page } = open(p);
    const attack = (name: string) => p.holders.bossAttacks.get(p.attackId(name));
    Object.assign(page, { selectedId: attack("A").id, selectedTarget: { attack: attack("A") } });
    page.optionsChanged({ ...page.currentOptions, ph: p2 });
    expect([page.selectedId, page.selectedTarget]).toEqual([null, {}]);
    // one the phase shows stays selected
    Object.assign(page, { selectedId: attack("B").id, selectedTarget: { attack: attack("B") } });
    page.loadTable();
    expect(page.selectedTarget.attack).toBe(attack("B"));
  });

  it("shows the tag with the name and its × in the top bar while a phase is picked, on a phone too", () => {
    const showWholeFight = jest.fn();
    const draw = (state: object): HTMLElement => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({
        imports: [TableViewTemplateComponent],
        providers: [
          provideTranslateService(),
          provideNoopAnimations(),
          { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")), changeAssetsSource: (): void => undefined } },
        ],
      });
      const fixture = TestBed.createComponent(TableViewTemplateComponent);
      Object.assign(fixture.componentInstance, { showWholeFight, ...state });
      fixture.detectChanges();
      return (fixture.nativeElement as HTMLElement).querySelector("toolbar .tv-phase-tag");
    };
    expect(draw({})).toBeNull();
    for (const compact of [false, true]) {
      const tag = draw({ compact, phaseLabel: "A long name" });
      // "Phase: name" where there is room and in the title, the name alone where there is not
      expect(tag.querySelector(".tv-phase-name").getAttribute("title")).toBe("tableview.phase.tag");
      expect(tag.querySelector(".tv-phase-full").textContent).toBe("tableview.phase.tag");
      expect(tag.querySelector(".tv-phase-short").textContent).toBe("A long name");
      expect(tag.querySelector("button").getAttribute("aria-label")).toBe("tableview.phase.showWhole");
    }
    draw({ phaseLabel: "P2" }).querySelector<HTMLButtonElement>(".tv-phase-clear").click();
    expect(showWholeFight).toHaveBeenCalledTimes(1);
  });
});

describe("Undo and Redo of the table page", () => {
  it("say their names and keys in their titles, for a window where they are icons only", () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [TableViewTemplateComponent],
      providers: [
        provideTranslateService(),
        provideNoopAnimations(),
        { provide: NzIconService, useValue: { getRenderedContent: () => of(document.createElementNS("http://www.w3.org/2000/svg", "svg")), changeAssetsSource: (): void => undefined } },
      ],
    });
    const fixture = TestBed.createComponent(TableViewTemplateComponent);
    Object.assign(fixture.componentInstance, { actions: [{}], tableActions: [] });
    fixture.detectChanges();
    const buttons = [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>("toolbar .tv-history")];
    expect(buttons.map((b) => [b.getAttribute("aria-label"), b.getAttribute("title")])).toEqual([
      ["fightline.toolbar.undo", "fightline.toolbar.undo (Ctrl+Z)"],
      ["fightline.toolbar.redo", "fightline.toolbar.redo (Ctrl+Y)"],
    ]);
  });
});
