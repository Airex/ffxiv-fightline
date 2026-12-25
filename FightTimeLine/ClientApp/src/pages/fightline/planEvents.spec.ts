import { createController, createHolders } from "../../tests/testFunctions";
import { defaultStats } from "../../Jobs/FFXIV/defaults";
import { DamageType, IBossAbility } from "../../core/Models";
import { PresenterManager } from "../../core/PresentationManager";
import { targetSettings } from "../../core/Survival/FixSuggestions";
import { Utils } from "../../core/Utils";
import { LocalStorageService } from "../../services";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { bindPlanEvents, bindSelectionEvents, PlanEventsHost } from "./planEvents";

function setUp() {
  localStorage.setItem("lang", "en");
  const holders = createHolders();
  const presenter = new PresenterManager(new LocalStorageService());
  const controller = createController(holders, { presenter });
  const dispatcher = new DispatcherService<DispatcherPayloads>();
  const host = {
    controller: () => controller,
    holders,
    presenter,
    dialogService: {} as any,
    storage: {} as any,
    show: jest.fn(),
    savePresenter: jest.fn(),
    setSidePanel: jest.fn(),
    settingsChanged: jest.fn(),
    startPasting: jest.fn(),
    armStamp: jest.fn(),
    markAttacks: jest.fn(),
    openAttackCatalogs: jest.fn(),
    updateFilter: jest.fn(),
    updateView: jest.fn(),
    openTable: jest.fn(),
    openCheatSheet: jest.fn(),
    changeJob: jest.fn(),
  } satisfies PlanEventsHost;
  return { holders, controller, dispatcher, host };
}

function addAttack(plan: ReturnType<typeof setUp>, attack: Partial<IBossAbility> = {}) {
  plan.controller.attacks.addBossAttack("", { offset: "0:10", type: DamageType.Physical, name: "Hit", ...attack } as IBossAbility);
  return plan.holders.bossAttacks.getAll().slice(-1)[0];
}

afterEach(() => localStorage.clear());

describe("bindSelectionEvents", () => {
  it("shows the attacks or the use clicked in the side panel", () => {
    const plan = setUp();
    bindSelectionEvents(plan.dispatcher, plan.host);

    plan.dispatcher.dispatch("similarClick", "b1");
    plan.dispatcher.dispatch("similarAllClick", ["b1", "b2"]);
    plan.dispatcher.dispatch("abilityClick", "u1");

    expect(plan.host.show.mock.calls).toEqual([
      ["attacks", ["b1"]],
      ["attacks", ["b1", "b2"]],
      ["abilities", ["u1"]],
    ]);
  });

  it("adds a use of an available ability before the attack, on the player it is for", () => {
    const plan = setUp();
    bindSelectionEvents(plan.dispatcher, plan.host);
    plan.controller.party.addJob("pld", "PLD");
    const attack = addAttack(plan, { offset: "1:00" });
    const abilityMap = plan.holders.abilities.getByParentAndAbility("pld", "Rampart");
    const add = jest.spyOn(plan.controller.uses, "addClassAbility");

    plan.dispatcher.dispatch("availAbilityClick", { abilityMap, attackId: attack.id, target: "whm" });

    expect(add).toHaveBeenCalledWith(null, abilityMap, expect.any(Date), false, targetSettings("whm"));
    expect(plan.holders.itemUsages.getByAbility(abilityMap.id)).toHaveLength(1);
  });
});

describe("bindPlanEvents", () => {
  it("colours the attacks as one step to undo, and takes the colour away without one", () => {
    const plan = setUp();
    bindPlanEvents(plan.dispatcher, plan.host);
    const a = addAttack(plan);
    const b = addAttack(plan, { offset: "0:20" });
    plan.controller.history.clear();

    plan.dispatcher.dispatch("attacksSetColor", { ids: [a.id, b.id, "gone"], color: "#ff0000" });
    expect([a.attack.color, b.attack.color]).toEqual(["#ff0000", "#ff0000"]);
    plan.controller.history.undo();
    expect(a.attack.color).toBeUndefined();
    expect(plan.controller.history.canUndo).toBe(false);

    plan.dispatcher.dispatch("attacksSetColor", { ids: [a.id], color: "#00ff00" });
    plan.dispatcher.dispatch("attacksSetColor", { ids: [a.id], color: null });
    expect(plan.holders.bossAttacks.get(a.id).attack.color).toBeUndefined();
  });

  it("passes what the attack palette asks on to the page", () => {
    const plan = setUp();
    bindPlanEvents(plan.dispatcher, plan.host);
    const known = { key: "k", name: "Akh Morn", count: 1, attack: { name: "Akh Morn", offset: "00:10" } as IBossAbility };

    plan.dispatcher.dispatch("paletteArm", known);
    plan.dispatcher.dispatch("paletteArm", null);
    plan.dispatcher.dispatch("paletteMark", ["a", "b"]);
    plan.dispatcher.dispatch("attackCatalogsOpen");

    expect(plan.host.armStamp.mock.calls).toEqual([[known], [null]]);
    expect(plan.host.markAttacks).toHaveBeenCalledWith(["a", "b"]);
    expect(plan.host.openAttackCatalogs).toHaveBeenCalled();
  });

  it("opens the attack dialog on all copies of an attack", () => {
    const plan = setUp();
    bindPlanEvents(plan.dispatcher, plan.host);
    const edit = jest.spyOn(plan.controller.attacks, "updateBossAttacks").mockImplementation(() => undefined);

    plan.dispatcher.dispatch("attacksEditAll", ["a", "b"]);

    expect(edit).toHaveBeenCalledWith(["a", "b"]);
  });

  it("opens the dialog that repeats attacks, and shows what it added as the selection", () => {
    const plan = setUp();
    bindPlanEvents(plan.dispatcher, plan.host);
    const repeat = jest.spyOn(plan.controller.attacks, "repeatBossAttacks").mockImplementation((_, added) => added(["x", "y"]));

    plan.dispatcher.dispatch("attacksRepeat", ["a", "b"]);

    expect(repeat).toHaveBeenCalledWith(["a", "b"], expect.any(Function));
    expect(plan.host.show).toHaveBeenCalledWith("attacks", ["x", "y"]);
  });

  it("keeps, changes, removes and copies sequences of the plan", () => {
    const plan = setUp();
    bindPlanEvents(plan.dispatcher, plan.host);
    const attacks = plan.controller.attacks;
    const save = jest.spyOn(attacks, "saveAsSequence").mockImplementation(() => undefined);
    const edit = jest.spyOn(attacks, "editSequence").mockImplementation(() => undefined);
    const fromCatalog = { id: "c1:0", name: "Adds", attacks: [{ at: 0, attack: { name: "Add spawn" } }] };

    plan.dispatcher.dispatch("sequenceSave", ["a", "b"]);
    plan.dispatcher.dispatch("sequenceEdit", "s1");
    plan.dispatcher.dispatch("sequenceKeep", fromCatalog);
    const kept = plan.holders.sequences[0];
    plan.dispatcher.dispatch("sequenceRemove", kept.id);

    expect(save).toHaveBeenCalledWith(["a", "b"]);
    expect(edit).toHaveBeenCalledWith("s1");
    expect(kept).toEqual(expect.objectContaining({ name: "Adds", attacks: fromCatalog.attacks }));
    expect(kept.id).not.toBe("c1:0");
    expect(plan.holders.sequences).toEqual([]);
  });

  it("copies attacks and makes Copy & Paste the tool in use", () => {
    const plan = setUp();
    bindPlanEvents(plan.dispatcher, plan.host);
    const a = addAttack(plan);

    plan.dispatcher.dispatch("attackCopy", [a.id]);

    expect(plan.controller.attacks.copiedAttacks).toBe(1);
    expect(plan.host.startPasting).toHaveBeenCalled();
  });

  it("removes a job and closes the side panel", () => {
    const plan = setUp();
    bindPlanEvents(plan.dispatcher, plan.host);
    plan.controller.party.addJob("war", "WAR");

    plan.dispatcher.dispatch("removeJob", "war");

    expect(plan.holders.jobs.get("war")).toBeUndefined();
    expect(plan.host.setSidePanel).toHaveBeenCalledWith(null);
  });

  it("hides an ability row and shows it again, keeping how the plan looks", () => {
    const plan = setUp();
    bindPlanEvents(plan.dispatcher, plan.host);
    plan.controller.party.addJob("pld", "PLD");
    const row = plan.holders.abilities.getByParentAndAbility("pld", "Rampart");

    plan.dispatcher.dispatch("hideJobAbility", row.id);
    expect(plan.host.presenter.jobFilter("pld").abilityHidden).toContain("Rampart");
    expect(plan.host.setSidePanel).toHaveBeenCalledWith(null);

    plan.dispatcher.dispatch("jobAbilityRestoreAll", "pld");
    expect(plan.host.presenter.jobFilter("pld").abilityHidden).not.toContain("Rampart");
    expect(plan.host.savePresenter).toHaveBeenCalledTimes(2);
  });

  it("shows the hidden rows again after the player got another job, whose rows those of the old one are not", () => {
    const plan = setUp();
    bindPlanEvents(plan.dispatcher, plan.host);
    plan.controller.party.addJob("pld", "PLD");
    ["Cover", "Rampart"].forEach((name) => plan.dispatcher.dispatch("hideJobAbility", plan.holders.abilities.getByParentAndAbility("pld", name).id));
    plan.controller.party.changeJob("pld", "WAR", {});

    plan.dispatcher.dispatch("jobAbilityRestoreAll", "pld");

    expect(plan.holders.abilities.getByParentAndAbility("pld", "Rampart").hidden).toBe(false);
    // kept for when an undo brings the old job back
    expect(plan.host.presenter.jobFilter("pld").abilityHidden).toEqual(["Cover"]);
  });

  it("removes a phase and closes the side panel; selecting one shows it", () => {
    const plan = setUp();
    bindPlanEvents(plan.dispatcher, plan.host);
    plan.controller.downtimes.addDownTime(
      { start: Utils.getDateFromOffset("1:00"), startId: "s", end: Utils.getDateFromOffset("1:30"), endId: "e" },
      "#ff0000"
    );
    const phase = plan.holders.bossDownTime.getAll()[0];

    plan.dispatcher.dispatch("selectDowntimes", phase.id);
    expect(plan.host.setSidePanel).toHaveBeenLastCalledWith({ items: [phase.id] });

    plan.dispatcher.dispatch("downtimeCheckpoint", { id: phase.id, checkpoint: true });
    expect(phase.checkpoint).toBe(true);

    plan.dispatcher.dispatch("downtimeRemove", phase.id);
    expect(plan.holders.bossDownTime.getAll()).toHaveLength(0);
    expect(plan.host.setSidePanel).toHaveBeenLastCalledWith(null);
  });

  it("puts the text of the side panel in place of the plan's notes, as one step to undo", () => {
    const plan = setUp();
    bindPlanEvents(plan.dispatcher, plan.host);
    plan.dispatcher.dispatch("planNote", "# Strategy");
    expect(plan.holders.note).toBe("# Strategy");
    plan.controller.history.undo();
    expect(plan.holders.note).toBe("");
  });

  it("opens the stats of a job as they are at the fight level, with the defaults of that level", async () => {
    const plan = setUp();
    bindPlanEvents(plan.dispatcher, plan.host);
    const id = plan.controller.party.addJobs([{ name: "WHM", stats: { hp: 17000 } }])[0];
    plan.host.presenter.setFightLevel(70);
    plan.controller.view.applyFilter(undefined, "level");
    const defaults = defaultStats(plan.holders.jobs.get(id).job, 70);
    const openCharacterDialog = jest.fn().mockResolvedValue(undefined);
    plan.host.dialogService = { openCharacterDialog };
    plan.host.storage = { getObject: () => undefined };

    plan.dispatcher.dispatch("editJobStats", id);
    await Promise.resolve();

    expect(openCharacterDialog).toHaveBeenCalledWith(
      expect.objectContaining({ level: 70, defaults, stats: { ...defaults, hp: 17000 } })
    );
  });

  it("opens the stats of a role slot without gear sets or members of saved parties", async () => {
    const plan = setUp();
    bindPlanEvents(plan.dispatcher, plan.host);
    const member = { id: "m", name: "Ann", mainJob: "WAR", jobs: {} };
    plan.host.storage = { getObject: () => ({ version: 1, parties: [{ id: "p", name: "Static", members: [member] }] }) };
    const openCharacterDialog = jest.fn().mockResolvedValue(undefined);
    plan.host.dialogService = { openCharacterDialog };

    for (const [name, slot] of [["Tank", true], ["WAR", false]] as const) {
      plan.dispatcher.dispatch("editJobStats", plan.controller.party.addJob(null, name, "Ann"));
      await Promise.resolve();
      const data = openCharacterDialog.mock.calls.pop()[0];
      expect([data.job.name, data.job.slot, !!data.party]).toEqual([name, slot, !slot]);
      expect(data.defaults).toEqual(defaultStats(plan.holders.jobs.getByName("WAR")?.job ?? plan.holders.jobs.getByName("Tank").job, 100));
    }
  });

  it("passes the page's own events on to it", () => {
    const plan = setUp();
    bindPlanEvents(plan.dispatcher, plan.host);

    plan.dispatcher.dispatch("updateSettings");
    plan.dispatcher.dispatch("updateFilter");
    plan.dispatcher.dispatch("updateView");
    plan.dispatcher.dispatch("openTable", "defence");

    expect(plan.host.settingsChanged).toHaveBeenCalled();
    expect(plan.host.updateFilter).toHaveBeenCalled();
    expect(plan.host.updateView).toHaveBeenCalled();
    expect(plan.host.openTable).toHaveBeenCalledWith("defence");
  });

  it("opens the cheat sheet of the job the side panel asks for", () => {
    const plan = setUp();
    bindPlanEvents(plan.dispatcher, plan.host);

    plan.dispatcher.dispatch("openCheatSheet", "war");

    expect(plan.host.openCheatSheet).toHaveBeenCalledWith("war");
  });

  it("opens Change job for the job the side panel asks for", () => {
    const plan = setUp();
    bindPlanEvents(plan.dispatcher, plan.host);

    plan.dispatcher.dispatch("changeJob", "war");

    expect(plan.host.changeJob).toHaveBeenCalledWith("war");
  });
});
