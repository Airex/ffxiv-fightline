import { NgZone } from "@angular/core";
import { VisTimelineService } from "ngx-vis";
import { VisStorageService } from "../../../services/VisStorageService";
import { PlanAreaComponent } from "./planArea.component";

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
