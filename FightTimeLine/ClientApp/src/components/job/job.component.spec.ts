import { Subject } from "rxjs";
import { IAbilityFilter } from "../../core/Models";
import { JobComponent } from "./job.component";
import { SidepanelParams } from "../sidepanel/ISidePanelComponent";

describe("JobComponent", () => {
  let filter: IAbilityFilter;
  let dispatch: jest.Mock;

  const create = (mode: "default" | "table" = "default") => {
    const job = { id: "whm", isCompact: false, filter, stats: {}, job: { icon: "" }, translated: "White Mage", actorName: "" };
    const visStorage = { holders: { abilities: { getByParentId: () => [{ id: "a", hidden: true }, { id: "b", hidden: false }] } } };
    const data = { items: [job], mode, refresh: new Subject<void>() } as unknown as SidepanelParams;
    return new JobComponent({ dispatch } as never, visStorage as never, data);
  };

  beforeEach(() => {
    filter = { healing: false };
    dispatch = jest.fn();
  });

  it("offers every ability type, Party Healing and Party Healing Buff too", () => {
    const keys = create().groups.flatMap(g => g.options.map(o => o.key));
    expect(keys).toEqual(expect.arrayContaining(["partyHealing", "partyHealingBuff", "unused"]));
  });

  it("decides a type for the job, or leaves it to the plan's filter", () => {
    const component = create();
    expect(component.state("healing")).toBe("hide");
    expect(component.overrides).toBe(1);

    component.setState("partyHealing", "show");
    expect(filter).toEqual({ healing: false, partyHealing: true });
    expect(component.overrides).toBe(2);
    expect(dispatch).toHaveBeenCalledWith("updateFilter");

    component.setState("healing", "plan");
    expect(component.state("healing")).toBe("plan");
  });

  it("gives every type back to the plan's filter on Reset", () => {
    filter.unused = true;
    const component = create();
    component.resetFilter();
    expect(filter).toEqual({});
    expect(component.overrides).toBe(0);
  });

  it("lists the hidden rows", () => {
    expect(create().hiddenAbilities.map(a => a.id)).toEqual(["a"]);
  });

  it("asks the page to edit the stats", () => {
    create().editStats();
    expect(dispatch).toHaveBeenCalledWith("editJobStats", "whm");
  });
});
