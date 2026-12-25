import { ElementRef, NgZone } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { VisTimelineService } from "ngx-vis";
import { Subject } from "rxjs";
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
      {} as NgZone,
      {} as TranslateService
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
      {} as NgZone,
      {} as TranslateService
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
      {} as NgZone,
      {} as TranslateService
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
      {} as NgZone,
      {} as TranslateService
    );
    expect(label(area, "options", 420)).toBe("7:00");

    presenter.checkpoints = () => [at(360).valueOf()];
    expect([350, 360, 370, 420].map((s) => label(area, "options", s))).toEqual(["50", "0:00", "10", "1:00"]);

    presenter.view = { ...defaultView(), checkpointClock: false };
    expect(label(area, "options", 420)).toBe("7:00");
  });
});

describe("dragging the end of a use's effect on the plan area", () => {
  let root: HTMLElement;
  let timeline: HTMLElement;
  let handle: HTMLElement;
  let area: PlanAreaComponent;
  let actions: Action[];
  let heard: jest.Mock;

  // jsdom has no pointer capture; what the area uses of a pointer event is here
  const send = (type: string, target: EventTarget, clientX = 0, more: { button?: number; pointerId?: number } = {}) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, button: more.button ?? 0 });
    Object.defineProperty(event, "pointerId", { value: more.pointerId ?? 1 });
    target.dispatchEvent(event);
    return event;
  };
  const label = () => root.querySelector(".use-end-label")?.textContent;

  beforeEach(() => {
    root = document.createElement("div");
    root.innerHTML =
      `<div class="timeline"><div class="vis-item"><div class="frame">` +
      `<div class="use-end-handle" data-use="u1" style="left:15%"></div></div></div></div>`;
    document.body.appendChild(root);
    timeline = root.querySelector(".timeline");
    handle = root.querySelector(".use-end-handle");
    // the bar is the recast: 120 s on 480 px, 4 px a second
    root.querySelector(".vis-item").getBoundingClientRect = () => ({ left: 100, top: 20, width: 480 }) as DOMRect;
    heard = jest.fn();
    timeline.addEventListener("pointerdown", heard);

    const events = () => ({ on: jest.fn(), off: jest.fn() });
    const use = {
      id: "u1", startAsNumber: 0, endAsNumber: 120_000, calculatedDuration: 18, ability: { ability: { statuses: [{ duration: 18 }] } },
    };
    area = new PlanAreaComponent(
      {
        rangechange: new Subject(), select: new Subject(), timechanged: new Subject(), click: new Subject(),
        doubleClick: new Subject(), itemover: new Subject(), off: jest.fn(), destroy: jest.fn(), setOptions: jest.fn(),
      } as unknown as VisTimelineService,
      {
        playerContainer: { groups: events(), items: new DataSet([]) },
        bossContainer: { groups: events(), items: new DataSet([]) },
        holders: { itemUsages: { get: (id: string) => (id === "u1" ? use : undefined) } },
      } as unknown as VisStorageService,
      { run: (f: () => unknown) => f(), runOutsideAngular: (f: () => unknown) => f() } as unknown as NgZone,
      { instant: (_: string, params: { value: number }) => `${params.value} s` } as unknown as TranslateService
    );
    (area as unknown as { main: ElementRef }).main = new ElementRef(root);
    actions = [];
    area.action.subscribe((a) => actions.push(a));
    area.ngOnInit();
  });

  afterEach(() => {
    area.ngOnDestroy();
    root.remove();
  });

  it("asks once for the end where it was let go, and the timeline hears nothing of it", () => {
    const press = send("pointerdown", handle, 172);
    send("pointermove", window, 150);
    expect([label(), handle.style.left]).toEqual(["13 s", expect.stringMatching(/^10\.8/)]);
    send("pointermove", window, 120);
    expect(label()).toBe("5 s");
    expect(actions).toEqual([]);
    send("pointerup", window, 120);

    expect(actions).toEqual([{ name: "useEnd", source: "player", payload: { usageId: "u1", seconds: 5 } }]);
    expect(heard).not.toHaveBeenCalled();
    expect(press.defaultPrevented).toBe(true);
    expect(label()).toBeUndefined();

    // it is over: what the pointer does next is no drag
    send("pointermove", window, 300);
    send("pointerup", window, 300);
    expect(actions).toHaveLength(1);
  });

  it("asks for the full time at the end of it", () => {
    send("pointerdown", handle, 172);
    send("pointermove", window, 120);
    send("pointermove", window, 400);
    expect([label(), handle.style.left]).toEqual(["18 s", "15%"]);
    send("pointerup", window, 400);

    expect(actions).toEqual([{ name: "useEnd", source: "player", payload: { usageId: "u1", seconds: undefined } }]);
  });

  it("changes nothing for a press that hardly moves", () => {
    send("pointerdown", handle, 172);
    send("pointermove", window, 170);
    expect(label()).toBeUndefined();
    send("pointerup", window, 170);

    expect(actions).toEqual([]);
    expect(heard).not.toHaveBeenCalled();
  });

  it("puts the handle back on Escape and when the pointer is taken away", () => {
    const outside = jest.fn();
    document.body.addEventListener("keydown", outside);
    const cancels = [
      () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })),
      () => send("pointercancel", window),
    ];
    for (const cancel of cancels) {
      send("pointerdown", handle, 172);
      send("pointermove", window, 120);
      expect(handle.style.left).not.toBe("15%");
      cancel();
      expect([handle.style.left, label()]).toEqual(["15%", undefined]);
      send("pointerup", window, 120);
    }
    document.body.removeEventListener("keydown", outside);

    expect(actions).toEqual([]);
    // the side panel does not close with it
    expect(outside).not.toHaveBeenCalled();
  });

  it("leaves every other press to the timeline", () => {
    send("pointerdown", handle, 172, { button: 2 });
    send("pointerdown", root.querySelector(".frame"), 172);
    expect(heard).toHaveBeenCalledTimes(2);

    // on a view-only plan too, should a handle still be drawn
    area.viewOnly = true;
    send("pointerdown", handle, 172);
    expect(heard).toHaveBeenCalledTimes(3);
    area.viewOnly = false;

    area.ngOnDestroy();
    send("pointerdown", handle, 172);
    send("pointermove", window, 120);
    send("pointerup", window, 120);
    expect(heard).toHaveBeenCalledTimes(4);
    expect(actions).toEqual([]);
  });
});
