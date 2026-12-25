import { addMinutes, startOffsetConst } from "../../../core/Utils";
import {
  COMPACT_QUERY,
  COMPACT_WINDOW_MINUTES,
  compactOptions,
  editOptions,
  initialWindowMinutes,
  isCompactScreen,
  partyOrientation,
  pullMarkUse,
  viewOnlyOptions,
} from "./planArea.model";

describe("a plan on a phone", () => {
  it("knows a phone by the media query a touch screen answers", () => {
    const asked: string[] = [];
    const win = (matches: boolean) => ({
      matchMedia: (q: string) => {
        asked.push(q);
        return { matches };
      },
    });

    expect(isCompactScreen(win(true))).toBe(true);
    expect(isCompactScreen(win(false))).toBe(false);
    expect(asked).toEqual([COMPACT_QUERY, COMPACT_QUERY]);
  });

  it("is not a phone where the window cannot answer media queries", () => {
    expect(isCompactScreen(undefined)).toBe(false);
    expect(isCompactScreen({})).toBe(false);
  });

  it("opens on the first minutes on a phone, however long the fight", () => {
    expect(initialWindowMinutes(12, true)).toBe(COMPACT_WINDOW_MINUTES);
    expect(initialWindowMinutes(1, true)).toBe(COMPACT_WINDOW_MINUTES);
  });

  it("opens on the whole fight elsewhere, and never on less than the narrowest zoom", () => {
    expect(initialWindowMinutes(12, false)).toBe(12);
    expect(initialWindowMinutes(1, false)).toBe(COMPACT_WINDOW_MINUTES);
  });

  it("turns off dragging, removing and reordering, and keeps the rest", () => {
    const onMove = () => undefined;
    const options = {
      editable: { remove: true, updateTime: true, add: false },
      groupEditable: { order: true },
      zoomable: true,
      moveable: true,
      start: startOffsetConst,
      end: addMinutes(startOffsetConst, 30),
      onMove,
    };

    const result = compactOptions(options);

    expect(result.editable).toBe(false);
    expect(result.groupEditable).toBe(false);
    expect(result.zoomable).toBe(true);
    expect(result.moveable).toBe(true);
    expect(result.onMove).toBe(onMove);
    expect(result.start).toBe(startOffsetConst);
    expect(result.end).toEqual(addMinutes(startOffsetConst, COMPACT_WINDOW_MINUTES));
    expect(options.editable).toEqual({ remove: true, updateTime: true, add: false });
  });
});

describe("a click on a pull mark", () => {
  it("is for the planned use the mark carries", () => {
    const mark = document.createElement("div");
    mark.setAttribute("data-pull-use", "u1");
    const inner = document.createElement("span");
    mark.appendChild(inner);

    expect(pullMarkUse({ srcEvent: { target: inner } })).toBe("u1");
    expect(pullMarkUse({ target: mark })).toBe("u1");
  });

  it("is none anywhere else, or on a mark of a use not in the plan", () => {
    expect(pullMarkUse({ target: document.createElement("div") })).toBeUndefined();
    expect(pullMarkUse(undefined)).toBeUndefined();
  });
});

describe("where the party's rows sit (View → Party at the top)", () => {
  it("keeps them by the time axis while the option is off, as vis-timeline does by default", () => {
    expect(partyOrientation(false)).toEqual({ axis: "bottom", item: "bottom" });
  });

  it("starts them at the top while it is on, with the axis still at the bottom", () => {
    expect(partyOrientation(true)).toEqual({ axis: "bottom", item: "top" });
  });
});

describe("the items of a plan", () => {
  it("are dragged and removed while the plan can be changed", () => {
    expect(editOptions()).toEqual({ editable: { remove: true, updateTime: true, add: false } });
  });

  it("are neither on a view-only plan, whose rows can still be arranged", () => {
    expect(viewOnlyOptions()).toEqual({ editable: false });
  });
});
