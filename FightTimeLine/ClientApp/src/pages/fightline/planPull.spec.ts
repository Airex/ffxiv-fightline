import { createController, createHolders } from "../../tests/testFunctions";
import { PresenterManager } from "../../core/PresentationManager";
import { PullData } from "../../core/PullComparison";
import { LocalStorageService } from "../../services";
import { PullPanel, PullPanelHost } from "./planPull";

const pull = { code: "abc", fight: 3 } as unknown as PullData;

function setUp(saved: { pullOnTimeSeconds?: number } = {}) {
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
});
