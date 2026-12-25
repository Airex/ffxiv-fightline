import { createController, createHolders } from "../../tests/testFunctions";
import { IdGenerator } from "../../core/Generators";
import { DamageType, IBossAbility } from "../../core/Models";
import { PresenterManager } from "../../core/PresentationManager";
import { Utils } from "../../core/Utils";
import { KEY_COMMANDS } from "../../helpers/keyHandler.directive";
import { LocalStorageService } from "../../services";
import { boxPoint, PlanAreaActions, PlanAreaActionsHost, takenOnViewOnly } from "./planAreaActions";

function setUp() {
  localStorage.setItem("lang", "en");
  const holders = createHolders();
  const presenter = new PresenterManager(new LocalStorageService());
  const idgen = new IdGenerator();
  const controller = createController(holders, { presenter, idgen });
  const host = {
    controller: () => controller,
    holders,
    presenter,
    idgen,
    planArea: { clearSelection: jest.fn(), updateSelection: jest.fn(), refresh: jest.fn() },
    colors: () => ({}) as any,
    canChange: jest.fn(() => true),
    setSidePanel: jest.fn(),
    refreshSidePanel: jest.fn(),
    savePresenter: jest.fn(),
    selectUse: jest.fn(),
    undo: jest.fn(),
    redo: jest.fn(),
  } satisfies PlanAreaActionsHost;
  return { holders, presenter, controller, host, actions: new PlanAreaActions(host) };
}

function addPhase(plan: ReturnType<typeof setUp>) {
  plan.controller.downtimes.addDownTime(
    { start: Utils.getDateFromOffset("1:00"), startId: "s", end: Utils.getDateFromOffset("1:30"), endId: "e" },
    "#ff0000"
  );
  return plan.holders.bossDownTime.getAll()[0];
}

afterEach(() => localStorage.clear());

describe("PlanAreaActions", () => {
  it("passes deleting and moving on to the plan", () => {
    const plan = setUp();
    const items = plan.controller.items;
    const del = jest.spyOn(items, "handleDelete");
    const move = jest.spyOn(items, "notifyMove");
    const keyMove = jest.spyOn(items, "moveSelection");

    plan.actions.handle({ name: "delete", source: "player", payload: ["u1"] });
    plan.actions.handle({ name: "move", source: "player", payload: [] });
    plan.actions.handle({ name: "keyMove", source: "user", payload: { delta: 5, selection: ["u1"] } });

    expect(del).toHaveBeenCalledWith(["u1"]);
    expect(move).toHaveBeenCalledWith([]);
    expect(keyMove).toHaveBeenCalledWith(5, ["u1"]);
  });

  it("undoes and redoes as the page does", () => {
    const plan = setUp();

    plan.actions.handle({ name: "undo", source: "user" });
    expect([plan.host.undo.mock.calls.length, plan.host.redo.mock.calls.length]).toEqual([1, 0]);

    plan.actions.handle({ name: "redo", source: "user" });
    expect([plan.host.undo.mock.calls.length, plan.host.redo.mock.calls.length]).toEqual([1, 1]);
  });

  // Ctrl+Z and Ctrl+Y came here without a handler, and were dropped without a word
  it("has a handler for every command of the keys", () => {
    const { actions } = setUp();
    for (const name of KEY_COMMANDS) {
      expect(typeof actions["handlers"][name], name).toBe("function");
    }
  });

  it("answers whether an item can move, and drags a boss attack along", () => {
    const plan = setUp();
    jest.spyOn(plan.controller.items, "canMove").mockReturnValue(true);
    const drag = jest.spyOn(plan.controller.items, "moveBossAttack").mockImplementation(() => undefined);
    const handler = jest.fn();

    plan.actions.handle({ name: "canMove", source: "player", payload: { item: { id: "u1" }, selection: [], handler } });
    expect(drag).not.toHaveBeenCalled();
    plan.actions.handle({ name: "canMove", source: "boss", payload: { item: { id: "b1" }, selection: [], handler } });
    expect(drag).toHaveBeenCalledWith({ id: "b1" });
    expect(handler.mock.calls).toEqual([[true], [true]]);
  });

  it("shows the phases at a click on the boss's row, and selects elsewhere", () => {
    const plan = setUp();
    const phase = addPhase(plan);

    plan.actions.handle({ name: "clickEmpty", source: "boss", payload: { time: Utils.getDateFromOffset("1:10") } });
    expect(plan.host.setSidePanel).toHaveBeenCalledWith(expect.objectContaining({ items: [phase.id] }));
    expect(plan.host.planArea.clearSelection).toHaveBeenCalled();

    // the party's rows show no phases unless the view says so
    const event = { time: Utils.getDateFromOffset("1:10") };
    plan.actions.handle({ name: "clickEmpty", source: "player", payload: event });
    expect(plan.host.planArea.updateSelection).toHaveBeenCalledWith("player", event);
  });

  it("collapses a job's rows and makes an ability row compact at a double click, keeping the look", () => {
    const plan = setUp();
    plan.controller.party.addJob("pld", "PLD");
    const row = plan.holders.abilities.getByParentAndAbility("pld", "Rampart");
    const collapse = jest.spyOn(plan.controller.view, "toggleJobCollapsed");
    const compact = jest.spyOn(plan.controller.view, "toggleCompactViewAbility");

    plan.actions.handle({ name: "doubleClickGroup", source: "player", payload: { group: "pld" } });
    plan.actions.handle({ name: "doubleClickGroup", source: "player", payload: { group: row.id } });
    plan.actions.handle({ name: "doubleClickGroup", source: "boss", payload: { group: "pld" } });

    expect(collapse).toHaveBeenCalledTimes(1);
    expect(compact).toHaveBeenCalledWith(row.id);
    expect(plan.host.savePresenter).toHaveBeenCalledTimes(2);
  });

  it("swaps two jobs' rows, and moves an ability row only within its job", () => {
    const plan = setUp();
    plan.controller.party.addJob("pld", "PLD");
    plan.controller.party.addJob("war", "WAR");
    const [pld, war] = [plan.holders.jobs.get("pld"), plan.holders.jobs.get("war")];
    const [pldIndex, warIndex] = [pld.index, war.index];
    const handler = jest.fn();

    plan.actions.handle({ name: "groupOrderSwap", source: "player", payload: { from: { id: "pld" }, to: { id: "war" }, handler } });
    expect([pld.index, war.index]).toEqual([warIndex, pldIndex]);

    const rampart = plan.holders.abilities.getByParentAndAbility("pld", "Rampart");
    const warRampart = plan.holders.abilities.getByParentAndAbility("war", "Rampart");
    plan.actions.handle({
      name: "groupOrderSwap",
      source: "player",
      payload: { from: { id: rampart.id }, to: { id: warRampart.id }, handler },
    });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(plan.host.savePresenter).not.toHaveBeenCalled();
  });

  it("selects the planned use of a pull mark, if the plan still has it", () => {
    const plan = setUp();
    plan.controller.party.addJob("pld", "PLD");
    plan.controller.uses.addClassAbility(
      "",
      plan.holders.abilities.getByParentAndAbility("pld", "Rampart"),
      Utils.getDateFromOffset("0:30"),
      false
    );
    const use = plan.holders.itemUsages.getAll()[0];

    plan.actions.handle({ name: "pullMarkClick", source: "player", payload: { usageId: "gone" } });
    plan.actions.handle({ name: "pullMarkClick", source: "player", payload: { usageId: use.id } });

    expect(plan.host.selectUse.mock.calls).toEqual([[use.id]]);
  });

  describe("with a use of Passage of Arms", () => {
    const withUse = () => {
      const plan = setUp();
      plan.controller.party.addJob("pld", "PLD");
      plan.controller.uses.addClassAbility(
        "",
        plan.holders.abilities.getByParentAndAbility("pld", "Passage of Arms"),
        Utils.getDateFromOffset("0:30"),
        false
      );
      const use = plan.holders.itemUsages.getAll()[0];
      const frame = () => {
        const handler = jest.fn();
        plan.actions.handle({ name: "visibleFrameTemplate", source: "player", payload: { item: { id: use.id, group: use.ability.id }, handler } });
        return handler.mock.calls[0][0] as string;
      };
      return { plan, use, frame };
    };

    it("ends it by hand where the end of its effect was dragged to, and shows it in the side panel", () => {
      const { plan, use } = withUse();

      plan.actions.handle({ name: "useEnd", source: "player", payload: { usageId: use.id, seconds: 5 } });
      expect(use.endsAfter).toBe(5);
      expect(plan.host.refreshSidePanel).toHaveBeenCalledTimes(1);

      plan.actions.handle({ name: "useEnd", source: "player", payload: { usageId: use.id, seconds: undefined } });
      expect(use.endsAfter).toBeUndefined();

      // one drag is one step to undo
      plan.controller.history.undo();
      expect(use.endsAfter).toBe(5);
      plan.controller.history.undo();
      expect(use.endsAfter).toBeUndefined();
      expect(plan.holders.itemUsages.getAll()).toHaveLength(1);
    });

    it("draws the handle only where uses can be moved", () => {
      const { plan, frame } = withUse();
      expect(frame()).toContain("use-end-handle");

      plan.host.canChange.mockReturnValue(false);
      expect(frame()).not.toContain("use-end-handle");
    });

    it("draws the mark as the View option says, and with a view from before the option", () => {
      const { plan, use, frame } = withUse();
      expect(frame()).not.toContain("use-end-mark");
      plan.controller.uses.setEndsAfter(use.id, 5);
      expect(frame()).toContain("use-end-mark");

      plan.presenter.view = { ...plan.presenter.view, endedByHandMark: false };
      expect(frame()).not.toContain("use-end-mark");

      delete plan.presenter.view.endedByHandMark;
      expect(frame()).toContain("use-end-mark");
    });
  });

  it("passes a double click on an empty spot on with where the pointer was", () => {
    const plan = setUp();
    const doubleClick = jest.spyOn(plan.controller.items, "notifyDoubleClick").mockImplementation(() => undefined);
    const time = Utils.getDateFromOffset("0:20").valueOf();

    plan.actions.handle({
      name: "doubleClickEmpty",
      source: "boss",
      payload: { item: null, group: "boss", time, event: { clientX: 500, clientY: 90 } },
    });
    plan.actions.handle({ name: "doubleClickEmpty", source: "boss", payload: { item: null, group: "boss", time } });

    expect(doubleClick.mock.calls).toEqual([
      [null, "boss", new Date(time), { x: 466, y: 104 }],
      [null, "boss", new Date(time), undefined],
    ]);
  });

  it("opens the quick add box under the pointer, a little to its left", () => {
    expect(boxPoint({ event: { clientX: 500, clientY: 90 } })).toEqual({ x: 466, y: 104 });
    expect(boxPoint({ event: {} })).toBeUndefined();
    expect(boxPoint({})).toBeUndefined();
  });

  it("shows the time of an item while it is dragged", () => {
    const plan = setUp();
    plan.controller.attacks.addBossAttack("", { offset: "0:10", type: DamageType.Physical, name: "Hit" } as IBossAbility);
    const attack = plan.holders.bossAttacks.getAll()[0];
    const handler = jest.fn();

    plan.actions.handle({
      name: "itemTooltip",
      source: "boss",
      payload: { item: { id: attack.id, start: Utils.getDateFromOffset("0:15") }, handler },
    });

    expect(handler).toHaveBeenCalledWith("00:15");
  });
});

describe("what the user does on a view-only plan", () => {
  it("is taken when it would change the plan", () => {
    for (const name of ["doubleClickEmpty", "doubleClickItem", "timeChanged", "delete", "move", "keyMove", "hpBarClick", "undo", "redo", "useEnd"] as const) {
      expect(takenOnViewOnly({ name, source: "boss", payload: {} }), name).toBe(true);
    }
  });

  it("is answered no when an item asks to be moved", () => {
    const handler = jest.fn();
    expect(takenOnViewOnly({ name: "canMove", source: "player", payload: { item: {}, handler } })).toBe(true);
    expect(handler).toHaveBeenCalledWith(false);
  });

  it("goes on when it only shows something or arranges rows", () => {
    for (const name of [
      "selected", "clickGroup", "clickEmpty", "doubleClickGroup", "groupOrderSwap", "visibleFrameTemplate", "itemTooltip", "pullMarkClick",
    ] as const) {
      expect(takenOnViewOnly({ name, source: "player", payload: {} }), name).toBe(false);
    }
  });
});
