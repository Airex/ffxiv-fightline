import { LocalStorageService } from "../services/LocalStorageService";
import { boss, createController, createHolders, play } from "../tests/testFunctions";
import { CommandFactory } from "./CommandFactory";
import { PLAN_NOTE_MAX, readPlanNote } from "./PlanNotes";
import { diffPlans } from "./PlanVersionDiff";
import { PresenterManager } from "./PresentationManager";
import { IFightSerializeData } from "./SerializeController";
import { ILocalOp } from "./UndoRedo";

// How the plan's notes are changed, saved, loaded, restored and compared. That a follower gets them,
// and their undo, is in Collab/Collaboration.spec.ts.

type Plan = Pick<ReturnType<typeof play>, "holders" | "controller">;
const newPlan = (): Plan => {
  const holders = createHolders();
  const presenter = new PresenterManager(new LocalStorageService());
  return { holders, controller: createController(holders, { presenter }) };
};
const save = (p: Plan) => p.controller.createSerializer().serializeFight();
const saved = (p: Plan) => JSON.parse(save(p).data) as IFightSerializeData;
const TEXT = "# Strategy\n\n- LB3 at **8:00**\n\n```\n/p stack\n```\n";

afterEach(() => localStorage.clear());

describe("the text of the notes", () => {
  it("is none for what is no text or has only spaces, and stays as typed otherwise", () => {
    for (const none of [undefined, null, 5, {}, [TEXT], "", "  \n\t "]) {
      expect(readPlanNote(none)).toBe("");
    }
    expect(readPlanNote("  " + TEXT)).toBe("  " + TEXT);
  });

  it("is cut at 10,000 characters, not in the middle of one", () => {
    expect(PLAN_NOTE_MAX).toBe(10000);
    expect(readPlanNote("a".repeat(10000))).toHaveLength(10000);
    expect(readPlanNote("a".repeat(10001))).toHaveLength(10000);
    expect(readPlanNote("a".repeat(9999) + "\u{1F600}")).toBe("a".repeat(9999));
  });
});

describe("the plan's notes", () => {
  it("are changed in one step to undo and to make again, sent as a command of their own", () => {
    const p = play(boss("0:10", "Hit"));
    const sent: object[] = [];
    p.controller.history.commandExecuted.subscribe((op: ILocalOp) => sent.push(op.data));

    p.controller.setPlanNote(TEXT);
    expect(p.holders.note).toBe(TEXT);
    expect(sent).toEqual([{ name: "setPlanNote", params: { prev: "", value: TEXT } }]);

    p.controller.setPlanNote("Short");
    p.controller.history.undo();
    expect(p.holders.note).toBe(TEXT);
    p.controller.history.undo();
    expect(p.holders.note).toBe("");
    p.controller.history.redo();
    expect(p.holders.note).toBe(TEXT);
  });

  it("are removed by an empty text, and an unchanged one is no step", () => {
    const p = play(boss("0:10", "Hit"));
    p.controller.setPlanNote(TEXT);
    const executed = jest.fn();
    p.controller.history.commandExecuted.subscribe(executed);

    p.controller.setPlanNote(TEXT);
    expect(executed).not.toHaveBeenCalled();
    p.controller.setPlanNote("  \n");
    expect(p.holders.note).toBe("");
    expect(executed).toHaveBeenCalledTimes(1);
  });

  it("are not changed on a view-only plan", () => {
    const p = play(boss("0:10", "Hit"));
    p.controller.history.viewOnly = true;
    p.controller.setPlanNote(TEXT);
    expect(p.holders.note).toBe("");
  });

  it("are cut when a longer text comes from somewhere else, and none for what is no text", () => {
    const p = newPlan();
    const long = "a".repeat(PLAN_NOTE_MAX + 5);

    p.controller.history.applyRemote({ name: "setPlanNote", params: { prev: "", value: long } });
    expect(p.holders.note).toHaveLength(PLAN_NOTE_MAX);
    p.controller.history.applyRemote({ name: "setPlanNote", params: { value: { html: "x" } } });
    expect(p.holders.note).toBe("");

    p.controller.loader.loadFight({ id: "f", data: "" } as never, { note: long } as IFightSerializeData);
    expect(p.holders.note).toHaveLength(PLAN_NOTE_MAX);
    expect(new CommandFactory().createFromData({ name: "setPlanNote", params: { value: long } }, null).serialize().params.value).toHaveLength(PLAN_NOTE_MAX);
  });

  it("are saved with the plan and opened with it, and nothing is written for none", () => {
    const p = play(boss("0:10", "Hit"));
    expect(saved(p)).not.toHaveProperty("note");
    expect(JSON.parse(JSON.stringify(p.controller.createSerializer().serializeForDownload()))).not.toHaveProperty("note");

    p.controller.setPlanNote(TEXT);
    const fight = save(p);
    const opened = newPlan();
    opened.controller.loader.loadFight(fight, JSON.parse(fight.data));

    expect(opened.holders.note).toBe(TEXT);
    expect(save(opened).data).toBe(fight.data);
    // Menu → Export
    expect(p.controller.createSerializer().serializeForDownload().note).toBe(TEXT);

    // the page opens a plan without notes after it
    const other = play(boss("0:10", "Hit"));
    opened.controller.loader.loadFight(save(other), saved(other));
    expect(opened.holders.note).toBe("");
  });

  it("are not in a boss template, and stay when one is loaded", () => {
    const p = play(boss("0:10", "Hit"));
    p.controller.setPlanNote(TEXT);
    const template = p.controller.createSerializer().serializeBoss(true);
    expect(JSON.stringify(template)).not.toContain("Strategy");

    p.controller.loader.loadBoss(template);
    expect(p.holders.note).toBe(TEXT);
  });

  it("come back with Restore version, and go with it", () => {
    const p = play(boss("0:10", "Hit"));
    const without = saved(p);
    p.controller.setPlanNote(TEXT);
    const withThem = saved(p);

    expect(p.controller.restorer.restore(withThem).changed).toBe(false);
    p.controller.restorer.restore(without);
    expect(p.holders.note).toBe("");
    p.controller.restorer.restore(withThem);
    expect(p.holders.note).toBe(TEXT);
    p.controller.history.undo();
    expect(p.holders.note).toBe("");
  });

  it("are one entry of the version differences: added, changed or removed", () => {
    const p = play(boss("0:10", "Hit"));
    const without = saved(p);
    p.controller.setPlanNote(TEXT);
    const first = saved(p);
    p.controller.setPlanNote("Other");
    const second = saved(p);

    const between = (a: IFightSerializeData, b: IFightSerializeData) => diffPlans(a, b);
    const entry = (kind: string) => [{ subject: "setting", kind, id: "notes", name: "notes" }];
    expect(between(without, first).changes).toEqual(entry("added"));
    expect(between(first, second).changes).toEqual(entry("changed"));
    expect(between(second, without).changes).toEqual(entry("removed"));
    expect(between(first, second).counts.other).toBe(1);
    expect(between(first, first).changes).toEqual([]);
    expect(between(without, { ...without, note: "  " }).changes).toEqual([]);
  });
});
