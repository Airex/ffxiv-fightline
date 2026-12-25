import { createController, createHolders } from "../../tests/testFunctions";
import { AddJobCommand } from "../commands/AddJobCommand";
import { FightTimeLineController } from "../FightTimeLineController";
import { Holders } from "../Holders";
import { ILocalOp } from "../UndoRedo";

describe("PlanHistory on a plan that is view-only", () => {
  let holders: Holders;
  let controller: FightTimeLineController;
  let refused: number;
  let sent: ILocalOp[];

  const jobs = () => holders.jobs.getAll().map((j) => j.id).sort();
  const addJob = (id: string, job = "WAR") => new AddJobCommand(id, job, null, "boss", true, null, false);

  beforeEach(() => {
    localStorage.setItem("lang", "en");
    holders = createHolders();
    controller = createController(holders);
    // one step to undo and one to redo, made while the plan could be changed
    controller.party.addJob("war", "WAR");
    controller.party.addJob("whm", "WHM");
    controller.history.undo();
    expect(jobs()).toEqual(["war"]);

    refused = 0;
    sent = [];
    controller.history.refused.subscribe(() => refused++);
    controller.history.commandExecuted.subscribe((op: ILocalOp) => sent.push(op));
    controller.history.viewOnly = true;
  });

  afterEach(() => localStorage.clear());

  it.each<[string, () => void]>([
    ["execute", () => controller.history.execute(addJob("drk", "DRK"))],
    ["combineAndExecute", () => controller.history.combineAndExecute([addJob("drk", "DRK")])],
    ["push", () => controller.history.push(addJob("drk", "DRK"))],
    ["evaluate", () => controller.history.evaluate()],
    ["undo", () => controller.history.undo()],
    ["redo", () => controller.history.redo()],
  ])("changes nothing on %s, sends nothing and says it was refused, once", (_, act) => {
    act();

    expect(jobs()).toEqual(["war"]);
    expect(sent).toEqual([]);
    expect(refused).toBe(1);
  });

  it("keeps nothing it was given for a later evaluate", () => {
    controller.history.push(addJob("drk", "DRK"));
    controller.history.viewOnly = false;

    controller.history.evaluate();

    expect(jobs()).toEqual(["war"]);
  });

  it("drops what was kept before when it is evaluated while view-only", () => {
    controller.history.viewOnly = false;
    controller.history.push(addJob("drk", "DRK"));
    controller.history.viewOnly = true;
    controller.history.evaluate();
    controller.history.viewOnly = false;

    controller.history.evaluate();

    expect(jobs()).toEqual(["war"]);
  });

  it("offers nothing to undo or redo", () => {
    expect(controller.history.canUndo).toBe(false);
    expect(controller.history.canRedo).toBe(false);
  });

  it("takes the changes of others and the commands a plan is loaded with", () => {
    controller.history.applyRemote(addJob("drk", "DRK").serialize());
    controller.history.replay(addJob("pld", "PLD").serialize());

    expect(jobs()).toEqual(["drk", "pld", "war"]);
    expect(refused).toBe(0);
  });

  it("works again once the plan can be changed, with its steps to undo and redo", () => {
    controller.history.viewOnly = false;
    expect(controller.history.canUndo).toBe(true);
    expect(controller.history.canRedo).toBe(true);

    controller.history.redo();
    expect(jobs()).toEqual(["war", "whm"]);
    controller.history.execute(addJob("drk", "DRK"));

    expect(jobs()).toEqual(["drk", "war", "whm"]);
    expect(sent).toHaveLength(2);
    expect(refused).toBe(0);
  });
});
