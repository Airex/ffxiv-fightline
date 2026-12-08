import { defaultView, IView } from "../../../core/Models";
import { setViewOption, VIEW_GROUPS } from "./view.model";

describe("the options of the View panel", () => {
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
