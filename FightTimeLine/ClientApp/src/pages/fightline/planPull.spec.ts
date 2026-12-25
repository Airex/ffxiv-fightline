import { createController, createHolders } from "../../tests/testFunctions";
import { PresenterManager } from "../../core/PresentationManager";
import { PullData } from "../../core/PullComparison";
import { PullSummary } from "../../core/ReportStats";
import { LocalStorageService } from "../../services";
import { PullPanel, PullPanelHost } from "./planPull";

const pull = { code: "abc", fight: 3 } as unknown as PullData;

function setUp(saved: { pullOnTimeSeconds?: number; pullAlign?: boolean } = {}) {
  localStorage.setItem("lang", "en");
  const holders = createHolders();
  const presenter = new PresenterManager(new LocalStorageService());
  const controller = createController(holders, { presenter });
  let settings = { main: { ...saved } } as any;
  const host = {
    controller: () => controller,
    holders,
    presenter,
    settingsService: { load: () => settings, save: jest.fn((s) => (settings = s)) } as any,
    gameService: {} as any,
    dialogService: {} as any,
    notification: {} as any,
    translate: { instant: (key: string) => key } as any,
    progress: { start: jest.fn(), set: jest.fn(), complete: jest.fn() },
    fflogsCode: () => null,
    fightId: () => "f1",
    openTable: jest.fn(),
    openStatsTable: jest.fn(),
  } satisfies PullPanelHost;
  // the comparison itself is worked out in core (PullComparison.spec): here only what the panel asks for
  let compared: PullData | undefined;
  const setComparison = jest
    .spyOn(controller.overlays, "setPullComparison")
    .mockImplementation((c) => (compared = c?.pull));
  jest.spyOn(controller.overlays, "comparedPull", "get").mockImplementation(() => compared);
  return { panel: new PullPanel(host), host, holders, controller, presenter, setComparison, settings: () => settings };
}

afterEach(() => localStorage.clear());

describe("PullPanel", () => {
  it("compares with the user's window and shows the marks without changing the plan's view", () => {
    const plan = setUp({ pullOnTimeSeconds: 5 });
    const keptView = plan.presenter.view.pullComparison;

    plan.panel.open(pull);

    expect(plan.panel.seconds).toBe(5);
    expect(plan.setComparison).toHaveBeenCalledWith(expect.objectContaining({ pull, onTimeMs: 5000 }));
    expect(plan.presenter.view.pullComparison).toBe(true);
    plan.panel.close();
    expect(plan.setComparison).toHaveBeenLastCalledWith(undefined);
    expect(plan.presenter.view.pullComparison).toBe(keptView);
  });

  it("keeps a new window in the settings and compares again with it", () => {
    const plan = setUp();
    plan.panel.open(pull);

    plan.panel.setWindow(8);

    expect(plan.settings().main.pullOnTimeSeconds).toBe(8);
    expect(plan.setComparison).toHaveBeenLastCalledWith(expect.objectContaining({ pull, onTimeMs: 8000 }));
  });

  it("follows the boss's timeline at first, and as the user left it", () => {
    const plan = setUp();
    plan.panel.open(pull);
    expect(plan.panel.align).toBe(true);
    expect(plan.setComparison).toHaveBeenLastCalledWith(expect.objectContaining({ pull, align: true }));

    const off = setUp({ pullAlign: false });
    off.panel.open(pull);
    expect(off.panel.align).toBe(false);
    expect(off.setComparison).toHaveBeenLastCalledWith(expect.objectContaining({ pull, align: false }));
  });

  it("keeps the switch in the settings and compares again with it", () => {
    const plan = setUp({ pullOnTimeSeconds: 5 });
    plan.panel.open(pull);

    plan.panel.setAlign(false);

    expect(plan.settings().main).toEqual({ pullOnTimeSeconds: 5, pullAlign: false });
    expect(plan.setComparison).toHaveBeenLastCalledWith(expect.objectContaining({ pull, onTimeMs: 5000, align: false }));
    // a change of the window keeps the switch
    plan.panel.setWindow(8);
    expect(plan.settings().main).toEqual({ pullOnTimeSeconds: 8, pullAlign: false });
    expect(plan.setComparison).toHaveBeenLastCalledWith(expect.objectContaining({ onTimeMs: 8000, align: false }));
  });

  it("opens the table of the comparison only with a pull", () => {
    const plan = setUp();
    plan.panel.openTable();
    expect(plan.host.openTable).not.toHaveBeenCalled();

    plan.panel.open(pull);
    plan.panel.openTable();
    expect(plan.host.openTable).toHaveBeenCalledWith("f1", expect.any(String));
  });

  it("names the jobs the pull has no player for by their player, or the job", () => {
    const plan = setUp();
    plan.controller.party.addJob("pld", "PLD", "Tanky");
    plan.controller.party.addJob("whm", "WHM");
    plan.controller.overlays.pullResult = { unmatchedJobs: ["pld", "whm", "gone"] } as any;

    expect(plan.panel.unmatchedJobs).toEqual(["Tanky", plan.holders.jobs.get("whm").translated, "gone"]);
  });

  it("names the role slots once each, for the comparison and for the statistics", () => {
    const plan = setUp();
    plan.controller.party.addJob("t1", "Tank", "Tanky");
    plan.controller.party.addJob("t2", "Tank");
    plan.controller.party.addJob("h", "Pure healer");
    expect(plan.panel.slotNames).toEqual([]);

    plan.controller.overlays.pullResult = { slots: ["t1", "t2", "h", "gone"] } as any;
    expect(plan.panel.slotNames).toEqual(["Tank", "Pure healer"]);

    plan.controller.overlays.pullResult = undefined;
    plan.controller.overlays.reportStatsResult = { slots: ["h"] } as any;
    expect(plan.panel.slotNames).toEqual(["Pure healer"]);
  });

  describe("the report statistics", () => {
    const pulls = [
      { code: "abc", fight: 3, name: "Boss", players: [], casts: [], kill: false, durationMs: 60000, deaths: [] },
      { code: "abc", fight: 5, name: "Boss", players: [], casts: [], kill: true, durationMs: 90000, deaths: [] },
    ] as PullSummary[];

    it("sums up the pulls with the user's window and shows the marks without changing the plan's view", () => {
      const plan = setUp({ pullOnTimeSeconds: 4 });
      const keptView = plan.presenter.view.reportStats;

      plan.panel.openStats("abc", pulls);

      expect(plan.controller.overlays.statsReport).toEqual(expect.objectContaining({ code: "abc", pulls, onTimeMs: 4000 }));
      expect(plan.controller.overlays.reportStatsResult).toEqual(expect.objectContaining({ pulls: 2, kills: 1 }));
      expect(plan.presenter.view.reportStats).toBe(true);
      plan.panel.closeStats();
      expect(plan.controller.overlays.statsReport).toBeUndefined();
      expect(plan.presenter.view.reportStats).toBe(keptView);
    });

    it("closes the pull comparison when the statistics open, and the other way round", () => {
      const plan = setUp();
      plan.panel.open(pull);

      plan.panel.openStats("abc", pulls);
      expect(plan.setComparison).toHaveBeenLastCalledWith(undefined);
      expect(plan.presenter.view.pullComparison).toBe(false);
      expect(plan.presenter.view.reportStats).toBe(true);

      plan.panel.open(pull);
      expect(plan.controller.overlays.statsReport).toBeUndefined();
      expect(plan.presenter.view.reportStats).toBe(false);
      expect(plan.presenter.view.pullComparison).toBe(true);
    });

    it("closes a comparison with a version when the pull comparison or the statistics open", () => {
      const plan = setUp();
      const closeVersionComparison = jest.fn();
      const panel = new PullPanel({ ...plan.host, closeVersionComparison });

      panel.open(pull);
      expect(closeVersionComparison).toHaveBeenCalledTimes(1);
      panel.openStats("abc", pulls);
      expect(closeVersionComparison).toHaveBeenCalledTimes(2);
    });

    it("sums up again with a new window", () => {
      const plan = setUp();
      plan.panel.openStats("abc", pulls);

      plan.panel.setWindow(9);

      expect(plan.settings().main.pullOnTimeSeconds).toBe(9);
      expect(plan.controller.overlays.statsReport.onTimeMs).toBe(9000);
      expect(plan.setComparison).not.toHaveBeenCalled();
    });

    it("follows the boss's timeline as the user left it, and sums up again when that is switched", () => {
      const plan = setUp({ pullAlign: false });
      plan.panel.openStats("abc", pulls);
      expect(plan.controller.overlays.statsReport.align).toBe(false);
      expect(plan.controller.overlays.reportStatsResult.aligned).toBeUndefined();

      plan.panel.setAlign(true);

      expect(plan.settings().main.pullAlign).toBe(true);
      expect(plan.controller.overlays.statsReport.align).toBe(true);
      expect(plan.controller.overlays.reportStatsResult.aligned).toBe(0);
      expect(plan.setComparison).not.toHaveBeenCalled();
    });

    it("opens the table of the statistics with the report and its pulls in the link", () => {
      const plan = setUp();
      plan.panel.openStatsTable();
      expect(plan.host.openStatsTable).not.toHaveBeenCalled();

      plan.panel.openStats("abc", pulls);
      plan.panel.openStatsTable();
      expect(plan.host.openStatsTable).toHaveBeenCalledWith("f1", { report: "abc", pulls: "3,5" });
    });

    it("asks for the pulls, reads them and opens the statistics", async () => {
      const plan = setUp();
      const getPullsForStats = jest.fn(async (_code: string, _ids: number[], progress: (p: number) => void) => {
        progress(0.5);
        return pulls;
      });
      Object.assign(plan.host.dialogService, {
        openReportStatsPulls: jest.fn(async () => ({ reportId: "abc", fightIds: [3, 5] })),
        executeWithLoading: (_: string, run: (ref: { close: () => void }) => void) => run({ close: jest.fn() }),
      });
      Object.assign(plan.host.gameService, { dataService: { getPullsForStats } });

      plan.panel.reportStatsFromFFLogs();
      await new Promise((resolve) => setTimeout(resolve));

      expect(getPullsForStats).toHaveBeenCalledWith("abc", [3, 5], expect.any(Function));
      expect(plan.host.progress.set).toHaveBeenCalledWith(50);
      expect(plan.controller.overlays.statsReport?.pulls).toBe(pulls);
      expect(plan.host.progress.complete).toHaveBeenCalled();
    });
  });
});
