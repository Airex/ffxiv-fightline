import { createController, createHolders } from "../../tests/testFunctions";
import { defaultStats } from "../../Jobs/FFXIV/defaults";
import { LocalStorageService } from "../../services/LocalStorageService";
import { captureSyncState } from "../Collab/SyncState";
import { PresenterManager } from "../PresentationManager";

describe("ChangeJobStats", () => {
  const setup = () => {
    localStorage.setItem("lang", "en");
    const holders = createHolders();
    const controller = createController(holders);
    const id = controller.party.addJob(null, "WHM");
    return { holders, controller, id, stats: () => holders.jobs.get(id).stats };
  };

  afterEach(() => localStorage.clear());

  // the stats were merged, so a stat emptied in the dialog came back
  it("takes away a stat the new stats leave out", () => {
    const { controller, id, stats } = setup();

    controller.party.setJobStats(id, { hp: 70000 });

    expect(stats()).toEqual({ hp: 70000 });
  });

  // undo merged the old stats over the new ones and kept what the change had added
  it("undo puts back exactly the stats before", () => {
    const { controller, id, stats } = setup();
    controller.party.setJobStats(id, { hp: 1 });
    controller.party.setJobStats(id, { hp: 2, tenacity: 3 });

    controller.history.undo();

    expect(stats()).toEqual({ hp: 1 });
  });

  it("keeps the gear set with the stats, and undo puts back the one before, or none", () => {
    const { controller, id, stats } = setup();
    const gear = { page: "bis|whm|current", set: 0, name: "2.50" };
    controller.party.setJobStats(id, { hp: 1 });
    controller.party.setJobStats(id, { hp: 2, gear });
    controller.party.setJobStats(id, { hp: 3, gear: { ...gear, edited: true } });

    controller.history.undo();
    expect(stats()).toEqual({ hp: 2, gear });

    controller.history.undo();
    expect(stats()).toEqual({ hp: 1 });

    controller.history.redo();
    expect(stats()).toEqual({ hp: 2, gear });
  });

  it("does not share the stats object it is given", () => {
    const { holders, controller, id } = setup();
    const given = { hp: 5 };
    controller.party.setJobStats(id, given);

    holders.jobs.get(id).storedStats.hp = 6;

    expect(given.hp).toBe(5);
  });
});

// the fight level belongs to each viewer: what it shows is worked out, what is stored stays
describe("The stats of a job at the fight level", () => {
  const setup = () => {
    localStorage.setItem("lang", "en");
    const holders = createHolders();
    const presenter = new PresenterManager(new LocalStorageService());
    const controller = createController(holders, { presenter });
    const id = controller.party.addJob(null, "WHM");
    const job = () => holders.jobs.get(id);
    const setLevel = (level: number) => {
      presenter.setFightLevel(level);
      controller.view.applyFilter(null, "level");
    };
    const defaults = (level: number) => defaultStats(job().job, level);
    return { holders, controller, presenter, id, job, setLevel, defaults };
  };

  afterEach(() => localStorage.clear());

  it("follow it without a change of the plan: nothing stored, sent or to undo", () => {
    const { holders, controller, job, setLevel, defaults } = setup();
    const stored = { ...job().storedStats };
    const before = captureSyncState(holders);
    const sent = jest.fn();
    controller.history.commandExecuted.subscribe(sent);
    controller.history.clear();

    setLevel(70);

    expect(job().stats).toEqual(defaults(70));
    expect(job().storedStats).toEqual(stored);
    expect(captureSyncState(holders)).toEqual(before);
    expect(sent).not.toHaveBeenCalled();
    expect(controller.history.canUndo).toBe(false);

    setLevel(100);
    expect(job().stats).toEqual(defaults(100));
  });

  it("calculates with the formula of the same level", () => {
    const { holders, setLevel } = setup();

    setLevel(70);

    expect(holders.level).toBe(70);
  });

  it("start at the level the plan has when the job is added, and follow from there", () => {
    const { holders, controller, setLevel, defaults } = setup();
    setLevel(70);

    const added = controller.party.addJobs([{ name: "WHM" }, { name: "WHM", stats: { hp: 17000 } }]).map((it) => holders.jobs.get(it));
    expect(added.map((j) => j.storedStats)).toEqual([defaults(70), { ...defaults(70), hp: 17000 }]);

    setLevel(90);
    expect(added.map((j) => j.stats)).toEqual([defaults(90), { ...defaults(90), hp: 17000 }]);
  });

  it("are the level's for what a party member who takes the job over has not set", () => {
    const { controller, job, setLevel, defaults } = setup();
    setLevel(80);

    controller.party.replaceParty([{ name: "WHM", actorName: "Ann", stats: { determination: 1 } }, { name: "WHM", actorName: "Bob" }]);

    expect(job().storedStats).toEqual({ ...defaults(80), determination: 1 });
  });

  it("undo and redo after a change of level put back exactly what was stored", () => {
    const { controller, id, job, setLevel, defaults } = setup();
    const first = { ...job().storedStats };
    const typed = { ...first, hp: 200000 };
    controller.party.setJobStats(id, typed);
    setLevel(70);

    expect(job().stats).toEqual({ ...defaults(70), hp: 200000 });

    controller.history.undo();
    expect(job().storedStats).toEqual(first);
    expect(job().stats).toEqual(defaults(70));

    controller.history.redo();
    expect(job().storedStats).toEqual(typed);
    expect(job().stats).toEqual({ ...defaults(70), hp: 200000 });
  });

  it("undo of stats changed at another level puts back what was stored, not what was shown", () => {
    const { controller, id, job, setLevel } = setup();
    const first = { ...job().storedStats };
    setLevel(70);

    controller.party.setJobStats(id, { hp: 1 });
    controller.history.undo();

    expect(job().storedStats).toEqual(first);
  });

  it("are worked out once for the same stats and level", () => {
    const { controller, id, job, setLevel } = setup();
    const shown = job().stats;
    expect(job().stats).toBe(shown);

    setLevel(70);
    expect(job().stats).not.toBe(shown);

    controller.party.setJobStats(id, { hp: 5 });
    expect(job().stats).toEqual({ hp: 5 });
  });
});
