import { of } from "rxjs";
import * as M from "../../core/Models";
import { noUnreadJobs } from "../../core/Plan/UnreadJobs";
import { PlanLoading, PlanLoadingHost, planRoute, savedFightData, storedCommands } from "./planLoading";

describe("planRoute", () => {
  it("reads what the address asks for", () => {
    expect(planRoute({ fightId: "abc" }, "defence")).toEqual({ kind: "fight", id: "abc", preset: "defence" });
    expect(planRoute({ fightId: "abc" }, null)).toEqual({ kind: "fight", id: "abc", preset: undefined });
    expect(planRoute({ fightId: "dummy1" }, "p")).toEqual({ kind: "fight", id: "", preset: "p" });
    expect(planRoute({ fightId: "new" })).toEqual({ kind: "new" });
    expect(planRoute({ boss: "b1" })).toEqual({ kind: "boss", id: "b1" });
    expect(planRoute({ code: "r1", fight: "4" })).toEqual({ kind: "fflogs", code: "r1", fight: 4 });
    expect(planRoute({ code: "r1", fight: "0" })).toEqual({ kind: "fflogs", code: "r1", fight: 0 });
    expect(planRoute({ code: "r1" })).toEqual({ kind: "fflogs", code: "r1", fight: undefined });
    expect(planRoute({})).toEqual({ kind: "none" });
  });
});

describe("savedFightData and storedCommands", () => {
  const fightService = () => ({
    getCommandsAfter: jest.fn(() => of({ items: [], lastId: 0 })),
    getCommandsSince: jest.fn(() => of({ items: [], lastId: 0 })),
  });

  it("reads the plan of a saved fight, and nothing of one never saved", () => {
    expect(savedFightData({ data: JSON.stringify({ seq: 4 }) } as M.IFight)).toEqual({ seq: 4 });
    expect(savedFightData({ data: "" } as M.IFight)).toBeUndefined();
  });

  it("reads the commands after the one the save tells, or else after the time of the save", () => {
    const fight = { id: "F", dateModified: "2026-12-01T00:00:00Z" } as unknown as M.IFight;

    const withSeq = fightService();
    expect(storedCommands(withSeq as any, "f", fight, { seq: 9 } as any).seq).toBe(9);
    expect(withSeq.getCommandsAfter).toHaveBeenCalledWith("f", 9);

    const old = fightService();
    expect(storedCommands(old as any, "f", fight, {} as any).seq).toBeUndefined();
    expect(old.getCommandsSince).toHaveBeenCalledWith("f", Date.UTC(2026, 11, 1));
  });

  it("asks for no commands of a published copy, which has none", () => {
    const service = fightService();
    const pages: unknown[] = [];

    const { seq, stored } = storedCommands(service as any, "p", { id: "P", published: { id: "p" } } as M.IFight, { seq: 9 } as any);
    stored.subscribe((page) => pages.push(page));

    expect(seq).toBeUndefined();
    expect(pages).toEqual([{ items: [], lastId: 0 }]);
    expect(service.getCommandsAfter).not.toHaveBeenCalled();
    expect(service.getCommandsSince).not.toHaveBeenCalled();
  });
});

function setUp() {
  const calls: string[] = [];
  const ref = { close: jest.fn(() => calls.push("close")) };
  const session = { prepareReplay: jest.fn(() => ["replayed"]), start: jest.fn() };
  const controller = {
    data: { importedFrom: undefined as string | undefined },
    loader: { loadFight: jest.fn(), loadPreset: jest.fn() },
    attacks: { getLatestBossAttackTime: jest.fn(() => new Date(5)) },
    applyNewPlanDefaults: jest.fn(() => calls.push("defaults")),
  };
  let fightId = "";
  const host = {
    controller: () => controller as any,
    holders: { unreadJobs: noUnreadJobs() } as any,
    presenter: {
      reset: jest.fn(),
      setSettings: jest.fn(),
      load: jest.fn(),
      save: jest.fn(),
      fightLevel: 90,
    } as any,
    gameService: { jobRegistry: { setLevel: jest.fn() } } as any,
    fightService: {
      getFight: jest.fn(),
      newFight: jest.fn(() => of({ id: "NEW1", seq: 3 })),
      getCommandsAfter: jest.fn(() => of({ items: [{ id: 1 }], lastId: 12 })),
      getCommandsSince: jest.fn(),
    } as any,
    settingsService: { load: () => ({ main: {} }) } as any,
    dialogService: { executeWithLoading: (_: string, run: (r: typeof ref) => void) => run(ref) } as any,
    notification: { error: jest.fn(), showUnableToLoadFight: jest.fn(), showUnknownJobs: jest.fn() } as any,
    recent: { register: jest.fn() } as any,
    recentAfterChange: { wait: jest.fn() } as any,
    sync: { startLoaded: jest.fn((_s, _w, load: () => void) => (load(), true)), close: jest.fn(), session: undefined } as any,
    planSync: {
      follow: jest.fn(() => (calls.push("follow"), session)),
      start: jest.fn(() => (calls.push("start"), Promise.resolve())),
      describe: jest.fn(),
    } as any,
    progress: { start: jest.fn(), set: jest.fn(), complete: jest.fn() },
    fightId: () => fightId,
    setFightId: jest.fn((id: string) => (fightId = id)),
    replaceUrl: jest.fn(),
    loaded: jest.fn(),
    notFound: jest.fn(),
    showPlan: jest.fn(),
    refreshPlan: jest.fn(),
    pickFFLogsFight: jest.fn(),
  } satisfies PlanLoadingHost;
  return { loading: new PlanLoading(host), host, controller, session, ref, calls };
}

describe("PlanLoading", () => {
  it("asks for a fight of an FFLogs report only when the address names none", () => {
    const plan = setUp();
    const load = jest.spyOn(plan.loading, "loadFFLogsData").mockImplementation(() => undefined);

    plan.loading.start({ kind: "fflogs", code: "r1" });
    plan.loading.start({ kind: "fflogs", code: "r1", fight: 0 });

    expect(plan.host.pickFFLogsFight).toHaveBeenCalledWith("r1");
    expect(load).toHaveBeenCalledWith("r1", 0);
  });

  it("follows a saved fight before reading its commands, then loads it with them", () => {
    const plan = setUp();
    const fight = { id: "F1", name: "Plan", data: JSON.stringify({ seq: 10, own: { a: 1 } }) } as unknown as M.IFight;
    plan.host.fightService.getFight.mockReturnValue(of(fight));
    plan.host.fightService.getCommandsAfter.mockImplementation(() => (plan.calls.push("read"), of({ items: [{ id: 1 }], lastId: 12 })));

    plan.loading.loadFight("F1", "defence");

    expect(plan.calls.slice(0, 2)).toEqual(["follow", "read"]);
    expect(plan.host.sync.startLoaded).toHaveBeenCalledWith(plan.session, 12, expect.any(Function));
    expect(plan.session.prepareReplay).toHaveBeenCalledWith([{ id: 1 }], { a: 1 }, undefined);
    expect(plan.controller.loader.loadFight).toHaveBeenCalledWith(fight, { seq: 10, own: { a: 1 } }, ["replayed"]);
    expect(plan.controller.loader.loadPreset).toHaveBeenCalledWith("defence");
    expect(plan.host.recent.register).toHaveBeenCalledWith(expect.objectContaining({ id: "F1", url: "/f1" }));
    expect(plan.host.showPlan).toHaveBeenCalledWith(new Date(5));
    expect(plan.ref.close).toHaveBeenCalled();
  });

  it("shows a published copy without following it: no commands, no session, no live connection", () => {
    const plan = setUp();
    const fight = { id: "P1", name: "Clean", canEdit: false, data: JSON.stringify({ level: 90 }), published: { id: "p1" } } as unknown as M.IFight;
    plan.host.fightService.getFight.mockReturnValue(of(fight));

    plan.loading.loadFight("P1");

    expect(plan.host.planSync.follow).not.toHaveBeenCalled();
    expect(plan.host.sync.startLoaded).not.toHaveBeenCalled();
    expect(plan.host.fightService.getCommandsAfter).not.toHaveBeenCalled();
    expect(plan.host.fightService.getCommandsSince).not.toHaveBeenCalled();
    expect(plan.controller.loader.loadFight).toHaveBeenCalledWith(fight, { level: 90 }, []);
    expect(plan.host.loaded).toHaveBeenCalledWith(fight);
    expect(plan.host.showPlan).toHaveBeenCalled();
    expect(plan.host.recent.register).toHaveBeenCalledWith(expect.objectContaining({ id: "P1", name: "Clean" }));
    expect(plan.ref.close).toHaveBeenCalled();
  });

  it("says when a published copy cannot be loaded", () => {
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const plan = setUp();
    plan.host.fightService.getFight.mockReturnValue(of({ id: "P1", data: "{}", published: { id: "p1" } }));
    plan.controller.loader.loadFight.mockImplementation(() => {
      throw new Error("broken");
    });

    plan.loading.loadFight("P1");

    expect(plan.host.notification.error).toHaveBeenCalled();
    expect(plan.host.loaded).not.toHaveBeenCalled();
    expect(plan.ref.close).toHaveBeenCalled();
  });

  // unpublished, or removed by a moderator and not the user's: the server answers null, as for any id it does not have
  it("loads and follows nothing for a copy that is gone", () => {
    const plan = setUp();
    plan.host.fightService.getFight.mockReturnValue(of(null));

    plan.loading.loadFight("p1");

    expect(plan.ref.close).toHaveBeenCalled();
    expect(plan.controller.loader.loadFight).not.toHaveBeenCalled();
    expect(plan.host.planSync.follow).not.toHaveBeenCalled();
    expect(plan.host.recent.register).not.toHaveBeenCalled();
    expect(plan.host.notFound).toHaveBeenCalledTimes(1);
  });

  it("says that there is no plan only for an id that was asked for and not found", async () => {
    // /dummy, a page without a plan
    const dummy = setUp();
    dummy.host.fightService.getFight.mockReturnValue(of(null));
    dummy.loading.start(planRoute({ fightId: "dummy" }));
    expect(dummy.host.notFound).not.toHaveBeenCalled();

    const made = setUp();
    made.loading.start({ kind: "new" });
    await Promise.resolve();
    expect(made.host.notFound).not.toHaveBeenCalled();

    for (const fight of [{ id: "F1", data: "" }, { id: "F1", data: '{"seq":1}' }, { id: "P1", data: "{}", published: { id: "p1" } }]) {
      const plan = setUp();
      plan.host.fightService.getFight.mockReturnValue(of(fight));
      plan.host.fightService.getCommandsSince.mockReturnValue(of({ items: [], lastId: 0 }));
      plan.loading.start({ kind: "fight", id: fight.id });
      expect(plan.host.loaded).toHaveBeenCalled();
      expect(plan.host.notFound).not.toHaveBeenCalled();
    }
  });

  it("changes nothing of the others' fight when it cannot be followed", () => {
    const plan = setUp();
    plan.host.fightService.getFight.mockReturnValue(of({ id: "F1", data: JSON.stringify({ seq: 1 }) }));
    plan.host.sync.startLoaded.mockReturnValue(false);

    plan.loading.loadFight("F1");

    expect(plan.host.notification.error).toHaveBeenCalled();
    expect(plan.host.refreshPlan).toHaveBeenCalled();
    expect(plan.host.recent.register).not.toHaveBeenCalled();
    expect(plan.host.showPlan).not.toHaveBeenCalled();
    expect(plan.host.loaded).not.toHaveBeenCalled();
  });

  // building the plan runs commands, which a view-only plan refuses
  it("tells the page of the saved fight once it is built, and before it is shown", () => {
    const plan = setUp();
    const fight = { id: "F1", data: JSON.stringify({ seq: 1 }), canEdit: false };
    plan.host.fightService.getFight.mockReturnValue(of(fight));
    plan.controller.loader.loadFight.mockImplementation(() => plan.calls.push("built"));
    plan.host.loaded.mockImplementation(() => plan.calls.push("loaded"));
    plan.host.showPlan.mockImplementation(() => plan.calls.push("shown"));

    plan.loading.loadFight("F1");

    expect(plan.host.loaded).toHaveBeenCalledWith(fight);
    expect(plan.calls).toEqual(["follow", "built", "loaded", "shown", "close"]);
  });

  it("names the jobs of the loaded plan this version does not know", () => {
    const plan = setUp();
    plan.host.fightService.getFight.mockReturnValue(of({ id: "F1", data: JSON.stringify({ seq: 1 }) }));
    plan.controller.loader.loadFight.mockImplementation(() => {
      plan.host.holders.unreadJobs = { jobs: [{ id: "sch", name: "XYZ", order: 1 }], abilities: [] };
    });

    plan.loading.loadFight("F1");

    expect(plan.host.notification.showUnknownJobs).toHaveBeenCalledWith(["XYZ"]);
  });

  it("names no job when the loaded plan has none it does not know", () => {
    const plan = setUp();
    plan.host.fightService.getFight.mockReturnValue(of({ id: "F1", data: JSON.stringify({ seq: 1 }) }));

    plan.loading.loadFight("F1");

    expect(plan.host.notification.showUnknownJobs).toHaveBeenCalledWith([]);
  });

  it("starts a new plan under the new fight's id, with the new plan's settings once followed", async () => {
    const plan = setUp();

    plan.loading.startNew();
    await Promise.resolve();
    await Promise.resolve();

    expect(plan.host.setFightId).toHaveBeenCalledWith("NEW1");
    expect(plan.host.replaceUrl).toHaveBeenCalledWith("/NEW1");
    expect(plan.host.recentAfterChange.wait).toHaveBeenCalledWith(expect.objectContaining({ id: "new1" }));
    expect(plan.host.planSync.start).toHaveBeenCalledWith(3);
    expect(plan.calls).toEqual(["start", "defaults", "close"]);
  });

  it("works under the id the first save gives, from where the session got to", () => {
    const plan = setUp();
    plan.host.setFightId("draft");
    plan.host.sync.session = { watermark: 7 };

    plan.loading.switchToFight("DRAFT");
    expect(plan.host.planSync.start).not.toHaveBeenCalled();

    plan.loading.switchToFight("saved");
    expect(plan.host.fightId()).toBe("saved");
    expect(plan.host.presenter.save).toHaveBeenCalledWith("saved");
    expect(plan.host.planSync.start).toHaveBeenCalledWith(7);
  });
});
