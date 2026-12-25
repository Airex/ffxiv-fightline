import { defaultView, IView } from "../../../core/Models";
import { setViewOption, VIEW_GROUPS } from "./view.model";

// jest runs the specs in node; the project has no node typings, so its globals are declared here
declare const require: (id: string) => any;
declare const __dirname: string;

describe("the options of the View panel", () => {
  // the panel shows each on/off option with a picture of what it draws: an option without
  // one gets an empty box
  it("has a picture for every option that is on or off", () => {
    const template: string = require("fs").readFileSync(require("path").join(__dirname, "view.component.html"), "utf8");
    const pictured = Array.from(template.matchAll(/@case \('(\w+)'\)/g)).map(m => m[1]);
    const switches = VIEW_GROUPS.flatMap(g => g.options).filter(o => !o.choices).map(o => o.key as string);

    expect([...pictured].sort()).toEqual([...switches].sort());
  });

  // an option added to the view has to get a place in the panel
  it("has every view option once", () => {
    const keys = VIEW_GROUPS.flatMap(g => g.options.map(o => o.key));

    expect([...keys].sort()).toEqual(Object.keys(defaultView()).sort());
  });

  it("has a name and a hint of its own for each option", () => {
    const options = VIEW_GROUPS.flatMap(g => g.options);

    expect(new Set(options.map(o => o.labelKey)).size).toBe(options.length);
    expect(new Set(options.map(o => o.hintKey)).size).toBe(options.length);
  });

  // a plan looks as it did until the user turns it on
  it("offers Party at the top among the layout options, after Compact View, off at first", () => {
    const layout = VIEW_GROUPS.find(g => g.id === "layout")!.options.map(o => o.key);

    expect(layout.indexOf("partyAtTop")).toBe(layout.indexOf("compactView") + 1);
    expect(defaultView().partyAtTop).toBe(false);
    expect(setViewOption({ buffmap: true } as IView, "buffmap", true).partyAtTop).toBe(false);
  });

  it("offers Clock restarts at a checkpoint among the layout options, on at first, for older views too", () => {
    const layout = VIEW_GROUPS.find(g => g.id === "layout")!.options.map(o => o.key);

    expect(layout).toContain("checkpointClock");
    expect(defaultView().checkpointClock).toBe(true);
    expect(setViewOption({ buffmap: true } as IView, "buffmap", true).checkpointClock).toBe(true);
  });

  it("offers the mark of uses ended by hand among the ability bars, on at first, for older views too", () => {
    const bars = VIEW_GROUPS.find(g => g.id === "bars")!.options.map(o => o.key);

    expect(bars.indexOf("endedByHandMark")).toBe(bars.indexOf("statusesAsRows") + 1);
    expect(defaultView().endedByHandMark).toBe(true);
    expect(setViewOption({ buffmap: true } as IView, "buffmap", true).endedByHandMark).toBe(true);
  });

  it("sets one option and keeps the others", () => {
    const view = { ...defaultView(), buffmap: true };

    const changed = setViewOption(view, "compactView", true);

    expect(changed).toEqual({ ...defaultView(), buffmap: true, compactView: true });
    expect(view.compactView).toBe(false);
  });

  it("gives a view kept by an older version the options it lacks", () => {
    const old = { buffmap: true } as IView;

    expect(setViewOption(old, "buffmap", false)).toEqual(defaultView());
    expect(setViewOption(undefined, "statusesAsRows", true).statusesAsRows).toBe(true);
  });
});
