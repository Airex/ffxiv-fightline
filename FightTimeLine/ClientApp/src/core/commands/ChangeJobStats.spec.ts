import { createController, createHolders } from "../../tests/testFunctions";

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
    const { controller, id, stats } = setup();
    const given = { hp: 5 };
    controller.party.setJobStats(id, given);

    stats().hp = 6;

    expect(given.hp).toBe(5);
  });
});
