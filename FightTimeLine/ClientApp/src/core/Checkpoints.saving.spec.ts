import { LocalStorageService } from "../services/LocalStorageService";
import { addCheckpoint, aoe, boss, createController, createHolders, damage, hp, job, jobs, play } from "../tests/testFunctions";
import { checkpointsOf } from "./Checkpoints";
import { CHECKPOINT_MARK_PREFIX } from "./Plan/checkpointItems";
import { IBoss } from "./Models";
import { PresenterManager } from "./PresentationManager";
import { IFightSerializeData } from "./SerializeController";
import { ILocalOp } from "./UndoRedo";
import { Utils } from "./Utils";

// How the switch of a phase is changed, saved, loaded, restored and drawn. That a follower gets it
// is in Collab/Collaboration.spec.ts.

type Plan = ReturnType<typeof play>;
const times = (p: Pick<Plan, "holders">) => checkpointsOf(p.holders).map((c) => Utils.formatTime(new Date(c)));
const phasesOf = (data: string) => JSON.parse(data).downTimes as { checkpoint?: boolean }[];
const save = (p: Pick<Plan, "controller">) => p.controller.createSerializer().serializeFight();
const newPlan = () => {
  const holders = createHolders();
  const presenter = new PresenterManager(new LocalStorageService());
  return { holders, presenter, controller: createController(holders, { presenter }) };
};

afterEach(() => localStorage.clear());

describe("the switch of a phase", () => {
  it("is one step to undo and to make again, and is sent as a command of its own", () => {
    const p = play(boss("0:10", "Hit"));
    const sent: object[] = [];
    p.controller.history.commandExecuted.subscribe((op: ILocalOp) => sent.push(op.data));
    const id = addCheckpoint(p, "5:00", "6:00");

    expect(sent).toEqual([
      // a phase without it is sent as before
      expect.objectContaining({ name: "addDowntime", params: expect.not.objectContaining({ checkpoint: expect.anything() }) }),
      { name: "changeDowntimeCheckpoint", params: { id, checkpoint: true } },
    ]);
    expect(times(p)).toEqual(["06:00"]);

    p.controller.history.undo();
    expect(times(p)).toEqual([]);
    expect(p.holders.bossDownTime.getAll()).toHaveLength(1);
    p.controller.history.redo();
    expect(times(p)).toEqual(["06:00"]);
  });

  it("is saved with the plan, and a plan without one is saved as before", () => {
    const p = play(boss("0:10", "Hit"));
    p.controller.downtimes.addDownTime({ start: Utils.getDateFromOffset("1:00"), startId: "s", end: Utils.getDateFromOffset("2:00"), endId: "e" }, "#fff", "Adds");
    expect(Object.keys(phasesOf(p.controller.createSerializer().serializeBoss().data)[0])).toEqual(["id", "start", "end", "color", "comment"]);

    addCheckpoint(p, "5:00", "6:00");
    const fight = save(p);
    const opened = newPlan();
    opened.controller.loader.loadFight(fight, JSON.parse(fight.data));

    expect(times(opened)).toEqual(["06:00"]);
    expect(opened.holders.bossDownTime.getAll().map((d) => d.checkpoint)).toEqual([false, true]);
    expect(save(opened).data).toBe(fight.data);
  });

  it("goes with a boss template, which can be undone", () => {
    const p = play(boss("0:10", "Hit"));
    addCheckpoint(p, "5:00", "6:00");
    const template = p.controller.createSerializer().serializeBoss(true) as IBoss;
    expect(phasesOf(template.data)[0].checkpoint).toBe(true);

    const other = play(job("WAR"), jobs.WAR("5:30", "Rampart"));
    other.controller.loader.loadBoss(template);
    expect(times(other)).toEqual(["06:00"]);
    expect(Utils.formatTime(other.holders.itemUsages.getAll()[0].end)).toBe("06:00");

    other.controller.history.undo();
    expect(times(other)).toEqual([]);
    expect(Utils.formatTime(other.holders.itemUsages.getAll()[0].end)).toBe("07:00");
  });

  it("comes back with Restore version, and goes with it", () => {
    const p = play(boss("0:10", "Hit"));
    const id = addCheckpoint(p, "5:00", "6:00");
    const withIt = JSON.parse(save(p).data) as IFightSerializeData;
    p.controller.downtimes.setDownTimeCheckpoint(id, false);
    const without = JSON.parse(save(p).data) as IFightSerializeData;

    p.controller.restorer.restore(withIt);
    expect(times(p)).toEqual(["06:00"]);
    p.controller.restorer.restore(without);
    expect(times(p)).toEqual([]);
    p.controller.history.undo();
    expect(times(p)).toEqual(["06:00"]);
  });

  it("is read with care from another client", () => {
    const p = play(boss("0:10", "Hit"));
    const id = addCheckpoint(p, "5:00", "6:00");
    p.controller.history.applyRemote({ name: "changeDowntimeCheckpoint", params: { id, checkpoint: "yes" } });
    expect(times(p)).toEqual([]);
  });
});

describe("a checkpoint on the timeline", () => {
  const marks = (p: Plan) => {
    const { holders } = p;
    const items = [(holders.itemUsages as any).visItems, (holders.bossAttacks as any).visBossItems];
    return items.map((set) =>
      set
        .get()
        .filter((it: { id: string }) => String(it.id).startsWith(CHECKPOINT_MARK_PREFIX))
        .map((it: { start: Date; group?: string; content: string }) => [Utils.formatTime(it.start), it.group, /checkpoint\.label/.test(it.content)])
    );
  };

  it("is a line through every row of both timelines, with its label on the boss's", () => {
    const p = play(job("WAR"), boss("0:10", "Hit"));
    expect(marks(p)).toEqual([[], []]);
    const id = addCheckpoint(p, "5:00", "6:00");
    expect(marks(p)).toEqual([[["06:00", undefined, false]], [["06:00", undefined, true]]]);

    p.controller.downtimes.notifyTimeChanged("end6:00", Utils.getDateFromOffset("6:30"));
    expect(marks(p)).toEqual([[["06:30", undefined, false]], [["06:30", undefined, true]]]);

    p.controller.downtimes.removeDownTime(id);
    expect(marks(p)).toEqual([[], []]);
  });

  it("writes the times of the tooltips again, and again when the View option is switched", () => {
    const p = play(job("WAR", hp(100000)), jobs.WAR("5:50", "Rampart"), jobs.WAR("6:20", "Reprisal"), boss("6:30", "Hit", aoe, damage(1000)));
    const titles = () => [
      ...p.holders.itemUsages.getAll().map((u) => /<span>(.*?)<\/span>/.exec((u as any).item.title)[1]),
      (p.holders.bossAttacks.getAll()[0] as any).item.title,
    ];
    expect(titles()).toEqual(["05:50 - 07:20", "06:20 - 07:20", "6:30"]);

    addCheckpoint(p, "5:30", "6:00");
    // the first one ends at the checkpoint: told in the part it ends
    expect(titles()).toEqual(["05:50 - 06:00", "00:20 - 01:20", "00:30"]);

    const presenter = (p.controller as any).presenterManager as PresenterManager;
    p.controller.view.applyView(presenter.view);
    presenter.view = { ...presenter.view, checkpointClock: false };
    p.controller.view.applyView(presenter.view);
    expect(titles()).toEqual(["05:50 - 06:00", "06:20 - 07:20", "6:30"]);
  });

  it("is drawn once a plan with it is loaded, also when a command stored after the save took it away", () => {
    const p = play(job("WAR"), jobs.WAR("5:30", "Rampart"));
    const id = addCheckpoint(p, "5:00", "6:00");
    const fight = save(p);
    const open = (commands: { name: string; params: object }[]) => {
      const opened = newPlan();
      opened.controller.loader.loadFight(fight, JSON.parse(fight.data), commands);
      return { marks: marks(opened as never)[0].length, end: Utils.formatTime(opened.holders.itemUsages.getAll()[0].end) };
    };

    expect(open([])).toEqual({ marks: 1, end: "06:00" });
    expect(open([{ name: "changeDowntimeCheckpoint", params: { id, checkpoint: false } }])).toEqual({ marks: 0, end: "07:00" });
  });
});
