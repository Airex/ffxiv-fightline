import { createController, createHolders } from "./testFunctions";
import { LocalStorageService } from "../services/LocalStorageService";
import { SettingsService } from "../services/SettingsService";
import { Utils } from "../core/Utils";

// Follow-up abilities, second part: Settings → Plan defaults → Add follow-up abilities automatically
describe("Adding follow-up abilities automatically", () => {
  afterEach(() => localStorage.clear());

  const setAddFollowUps = (on: boolean) => {
    const settings = new SettingsService(new LocalStorageService());
    const loaded = settings.load();
    settings.save({ ...loaded, main: { ...loaded.main, addFollowUps: on } });
  };

  const plan = (job: string) => {
    const holders = createHolders();
    const c = createController(holders);
    c.party.addJob(job, job);
    const place = (ability: string, at: string, loaded = false) =>
      c.uses.addClassAbility(null, holders.abilities.getByParentAndAbility(job, ability), Utils.getDateFromOffset(at), loaded);
    /** The uses of the plan, as "name time", in time order. */
    const uses = () =>
      holders.itemUsages
        .getAll()
        .sort((a, b) => a.startAsNumber - b.startAsNumber)
        .map((u) => `${u.ability.ability.name} ${u.offset}`);
    const idOf = (ability: string, at: string) =>
      holders.itemUsages.getAll().find((u) => u.ability.ability.name === ability && u.offset === Utils.formatTime(Utils.getDateFromOffset(at))).id;
    return { c, place, uses, idOf };
  };

  it("is off at first: placing Temperance adds Temperance only", () => {
    const p = plan("WHM");
    p.place("Temperance", "1:00");

    expect(p.uses()).toEqual(["Temperance 01:00"]);
  });

  it("adds the follow-up in the middle of its window, undone in one step with its parent", () => {
    setAddFollowUps(true);
    const whm = plan("WHM");
    whm.place("Temperance", "1:00");
    const ast = plan("AST");
    ast.place("Neutral Sect", "1:00");
    const sch = plan("SCH");
    sch.place("Summon Seraph", "1:00");

    expect(whm.uses()).toEqual(["Temperance 01:00", "Divine Caress 01:15"]);
    expect(ast.uses()).toEqual(["Neutral Sect 01:00", "Sun Sign 01:15"]);
    expect(sch.uses()).toEqual(["Summon Seraph 01:00", "Consolation 01:11"]);

    whm.c.history.undo();
    expect(whm.uses()).toEqual([]);
  });

  it("adds no follow-up to a use loaded from a save or a log", () => {
    setAddFollowUps(true);
    const p = plan("WHM");
    p.place("Temperance", "1:00", true);

    expect(p.uses()).toEqual(["Temperance 01:00"]);
  });

  it("adds none when the follow-up is in the window already", () => {
    setAddFollowUps(true);
    const p = plan("WHM");
    p.place("Divine Caress", "1:05");
    p.place("Temperance", "1:00");

    expect(p.uses()).toEqual(["Temperance 01:00", "Divine Caress 01:05"]);
  });

  it("deleting the parent deletes its follow-up, in one step to undo", () => {
    setAddFollowUps(true);
    const p = plan("WHM");
    p.place("Temperance", "1:00");
    p.c.items.handleDelete([p.idOf("Temperance", "1:00")]);

    expect(p.uses()).toEqual([]);

    p.c.history.undo();
    expect(p.uses()).toEqual(["Temperance 01:00", "Divine Caress 01:15"]);
  });

  it("deleting one use of the parent keeps the follow-ups of its other uses", () => {
    setAddFollowUps(true);
    const p = plan("SCH");
    p.place("Summon Seraph", "1:00");
    p.place("Summon Seraph", "3:00");
    p.c.items.handleDelete([p.idOf("Summon Seraph", "3:00")]);

    expect(p.uses()).toEqual(["Summon Seraph 01:00", "Consolation 01:11"]);
  });

  it("deleting the parent with the setting off keeps the follow-up", () => {
    setAddFollowUps(true);
    const p = plan("WHM");
    p.place("Temperance", "1:00");
    setAddFollowUps(false);
    p.c.items.handleDelete([p.idOf("Temperance", "1:00")]);

    expect(p.uses()).toEqual(["Divine Caress 01:15"]);
  });
});
