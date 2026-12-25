import { NgZone } from "@angular/core";
import { VisTimelineService } from "ngx-vis";
import { DataSet } from "vis-data";
import { defaultView } from "../../../core/Models";
import { startOffsetConst } from "../../../core/Utils";
import { VisStorageService } from "../../../services/VisStorageService";
import { Action, PlanAreaComponent } from "./planArea.component";

describe("PlanAreaComponent and View → Party at the top", () => {
  let vis: { setOptions: jest.Mock; on: jest.Mock };

  const create = () =>
    new PlanAreaComponent(
      vis as unknown as VisTimelineService,
      { playerContainer: {}, bossContainer: {} } as unknown as VisStorageService,
      {} as NgZone
    );

  beforeEach(() => {
    vis = { setOptions: jest.fn(), on: jest.fn() };
  });

  // with the option off the party timeline gets exactly the options it had before the option existed
  it("leaves the party timeline's options as they were while the option is off", () => {
    const area = create();

    area.partyAtTop = false;
    area.timelineInitialized();
    area.partyAtTop = false;

    expect(area.options.orientation).toBeUndefined();
    expect(vis.setOptions).not.toHaveBeenCalled();
  });

  it("gives a timeline created later the party at the top", () => {
    const area = create();

    area.partyAtTop = true;

    expect(area.options.orientation).toEqual({ axis: "bottom", item: "top" });
    expect(vis.setOptions).not.toHaveBeenCalled();
  });

  it("moves the party of a timeline already there, only when the option changes", () => {
    const area = create();
    area.timelineInitialized();

    area.partyAtTop = true;
    area.partyAtTop = true;

    expect(vis.setOptions).toHaveBeenCalledTimes(1);
    expect(vis.setOptions).toHaveBeenCalledWith("timeLineMain", { orientation: { axis: "bottom", item: "top" } });

    area.partyAtTop = false;

    expect(vis.setOptions).toHaveBeenCalledTimes(2);
    expect(vis.setOptions).toHaveBeenLastCalledWith("timeLineMain", { orientation: { axis: "bottom", item: "bottom" } });
  });

  it("leaves the boss timeline as it is", () => {
    const area = create();
    area.timelineInitialized();

    area.partyAtTop = true;

    expect(area.optionsBoss.orientation).toBe("none");
    expect(vis.setOptions.mock.calls.map(c => c[0])).toEqual(["timeLineMain"]);
  });
});

describe("PlanAreaComponent and a view-only plan", () => {
  const EDITABLE = { remove: true, updateTime: true, add: false };
  let vis: { setOptions: jest.Mock; on: jest.Mock };
  let items: DataSet<{ id: string }>;
  let bossItems: DataSet<{ id: string }>;

  const create = () =>
    new PlanAreaComponent(
      vis as unknown as VisTimelineService,
      { playerContainer: { items }, bossContainer: { items: bossItems } } as unknown as VisStorageService,
      {} as NgZone
    );

  beforeEach(() => {
    vis = { setOptions: jest.fn(), on: jest.fn() };
    items = new DataSet([{ id: "u1" }]);
    bossItems = new DataSet([{ id: "b1" }]);
  });

  afterEach(() => delete (window as { matchMedia?: unknown }).matchMedia);

  it("leaves the timelines' options as they were on any other plan", () => {
    const area = create();
    area.viewOnly = false;
    area.timelineInitialized();
    area.timelineBossInitialized();
    area.viewOnly = false;

    expect(area.options.editable).toEqual(EDITABLE);
    expect(area.optionsBoss.editable).toEqual(EDITABLE);
    expect(vis.setOptions).not.toHaveBeenCalled();
  });

  it("creates later timelines without dragging and removing, and lets rows be arranged", () => {
    const area = create();
    area.viewOnly = true;

    expect(area.options.editable).toBe(false);
    expect(area.optionsBoss.editable).toBe(false);
    expect(area.options.groupEditable).toEqual({ order: true });
    expect(vis.setOptions).not.toHaveBeenCalled();
  });

  it("switches timelines already there, and back", () => {
    const area = create();
    area.timelineInitialized();
    area.timelineBossInitialized();

    area.viewOnly = true;
    area.viewOnly = true;
    expect(vis.setOptions.mock.calls).toEqual([["timeLineMain", { editable: false }], ["timeLineBoss", { editable: false }]]);

    vis.setOptions.mockClear();
    area.viewOnly = false;
    expect(vis.setOptions.mock.calls).toEqual([["timeLineMain", { editable: EDITABLE }], ["timeLineBoss", { editable: EDITABLE }]]);
  });

  // vis-timeline works out what an item lets do when the item is given to it, not when the option changes
  it("gives the items again, so that those already drawn follow", () => {
    const area = create();
    area.timelineInitialized();
    area.timelineBossInitialized();
    const updated: unknown[] = [];
    items.on("update", (_, props) => updated.push(...props.items));
    bossItems.on("update", (_, props) => updated.push(...props.items));

    area.viewOnly = true;

    expect(updated).toEqual(["u1", "b1"]);
  });

  it("changes nothing on a phone, which only reads the plan already", () => {
    (window as { matchMedia?: unknown }).matchMedia = () => ({ matches: true });
    const area = create();
    area.timelineInitialized();

    area.viewOnly = true;
    area.viewOnly = false;

    expect(area.options.editable).toBe(false);
    expect(vis.setOptions).not.toHaveBeenCalled();
  });
});

describe("PlanAreaComponent and the commands of the keys", () => {
  const actionsOf = (...commands: Parameters<PlanAreaComponent["onCommand"]>[0][]) => {
    const vis = { getSelection: (timeline: string) => (timeline === "timeLineMain" ? ["u1"] : ["b1"]) };
    const area = new PlanAreaComponent(
      vis as unknown as VisTimelineService,
      { playerContainer: {}, bossContainer: {} } as unknown as VisStorageService,
      {} as NgZone
    );
    const actions: Action[] = [];
    area.action.subscribe((action) => actions.push(action));
    commands.forEach((command) => area.onCommand(command));
    return actions;
  };

  it("passes undo and redo on as the user's", () => {
    expect(actionsOf({ name: "undo" }, { name: "redo" })).toEqual([
      { name: "undo", source: "user" },
      { name: "redo", source: "user" },
    ]);
  });

  it("passes deleting and moving on with what is selected on both timelines", () => {
    expect(actionsOf({ name: "delete" }, { name: "keyMove", data: { delta: -10 } })).toEqual([
      { name: "delete", source: "user", payload: ["u1", "b1"] },
      { name: "keyMove", source: "user", payload: { delta: -10, selection: ["u1", "b1"] } },
    ]);
  });
});

describe("the time axis of a plan with a checkpoint", () => {
  const at = (seconds: number) => new Date(startOffsetConst + seconds * 1000);
  const label = (area: PlanAreaComponent, options: "options" | "optionsBoss", seconds: number) =>
    (area[options].format as { minorLabels: (date: Date, scale: string, step: number) => string } | undefined)?.minorLabels(at(seconds), "second", 10);

  it("starts again at the checkpoint, as the plan and the View option are at that moment", () => {
    const presenter = { view: defaultView(), checkpoints: (): readonly number[] => [] };
    const area = new PlanAreaComponent(
      { setOptions: jest.fn(), on: jest.fn() } as unknown as VisTimelineService,
      { playerContainer: {}, bossContainer: {}, presenter } as unknown as VisStorageService,
      {} as NgZone
    );
    expect(label(area, "options", 420)).toBe("7:00");

    presenter.checkpoints = () => [at(360).valueOf()];
    expect([350, 360, 370, 420].map((s) => label(area, "options", s))).toEqual(["50", "0:00", "10", "1:00"]);

    presenter.view = { ...defaultView(), checkpointClock: false };
    expect(label(area, "options", 420)).toBe("7:00");
  });
});
