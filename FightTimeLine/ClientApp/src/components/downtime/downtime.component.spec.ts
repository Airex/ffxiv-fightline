import { Subject } from "rxjs";
import { DownTimeComponent } from "./downtime.component";
import { SidepanelParams } from "../sidepanel/ISidePanelComponent";

describe("DownTimeComponent", () => {
  let dispatch: jest.Mock;
  let refresh: Subject<void>;
  let phase: { id: string; comment: string; color: string; start: Date; end: Date };

  const create = () => {
    const data = { items: [phase], mode: "default", refresh } as unknown as SidepanelParams;
    return new DownTimeComponent({ dispatch } as never, data);
  };

  beforeEach(() => {
    dispatch = jest.fn();
    refresh = new Subject();
    const t0 = new Date(2000, 1, 1, 0, 0, 0).valueOf();
    phase = { id: "p", comment: "Adds", color: "rgba(0,128,0,.4)", start: new Date(t0 + 60_000), end: new Date(t0 + 95_000) };
  });

  it("says when and for how long", () => {
    const component = create();
    expect([component.from, component.to, component.length]).toEqual(["01:00", "01:35", "00:35"]);
  });

  it("keeps a comment being typed when the plan changes", () => {
    const component = create();
    component.onComment("Intermission");
    refresh.next();
    expect(component.comment).toBe("Intermission");
    expect(component.modified).toBe(true);
  });

  it("saves the comment trimmed, and puts it back on Cancel", () => {
    const component = create();
    component.onComment("  Intermission ");
    component.saveComment();
    expect(dispatch).toHaveBeenCalledWith("downtimeComment", { id: "p", comment: "Intermission" });

    component.onComment("x");
    component.revertComment();
    expect(component.comment).toBe("Adds");
  });

  it("knows a preset colour written another way", () => {
    const component = create();
    expect(component.isColor("rgba(0, 128, 0, 0.4)")).toBe(true);
    expect(component.isPreset).toBe(true);
  });
});
