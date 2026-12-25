// the test helpers first, as the other specs: loading the commands first meets UndoRedo half loaded
import "../../tests/testFunctions";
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
