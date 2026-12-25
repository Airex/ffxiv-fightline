import { Subject } from "rxjs";
import { aoe, boss, damage, job, jobs, play } from "../../tests/testFunctions";
import { IAbilityFilter } from "../../core/Models";
import { JobComponent } from "./job.component";
import { SidepanelParams } from "../sidepanel/ISidePanelComponent";

describe("JobComponent", () => {
  let filter: IAbilityFilter;
  let dispatch: jest.Mock;

  const create = (mode: "default" | "table" = "default") => {
    const job = { id: "whm", isCompact: false, filter, stats: {}, job: { icon: "" }, translated: "White Mage", actorName: "" };
    const visStorage = {
      holders: {
        abilities: { getByParentId: () => [{ id: "a", hidden: true }, { id: "b", hidden: false }] },
        bossAttacks: { getAll: () => [] },
      },
    };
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

  it("asks the page to change the job", () => {
    create().changeJob();
    expect(dispatch).toHaveBeenCalledWith("changeJob", "whm");
  });

  it("asks the page to open the job's cheat sheet, on the plan and in a table", () => {
    create().openCheatSheet();
    expect(dispatch).toHaveBeenCalledWith("openCheatSheet", "whm");

    create("table").openCheatSheet();
    expect(dispatch).toHaveBeenCalledTimes(2);
  });
});

describe("JobComponent cooldown use", () => {
  afterEach(() => localStorage.clear());

  it("lists each ability's uses against the uses possible, and selects a drifted use", () => {
    // Rampart, 90 s: 0:00, 1:30, 3:00, 4:30 fit; used at 0:45 the wait costs the one at 4:30
    const p = play(job("WAR"), boss("4:30", "Raidwide", damage(10000), aoe), jobs.WAR("0:45", "Rampart"));
    const dispatch = jest.fn();
    const data = { items: [p.holders.jobs.get("WAR")], mode: "default", refresh: new Subject<void>() } as unknown as SidepanelParams;
    const component = new JobComponent({ dispatch } as never, { holders: p.holders } as never, data);
    const rampart = component.cooldowns.find((c) => c.name === "Rampart");
    expect(rampart).toEqual(expect.objectContaining({ used: 1, possible: 4 }));
    expect(rampart.drifted).toEqual([expect.objectContaining({ time: "00:45", lost: 1 })]);

    component.selectUse(rampart.drifted[0].usageId);
    expect(dispatch).toHaveBeenCalledWith("abilityClick", rampart.drifted[0].usageId);
  });

  it("lists nothing in a plan without boss attacks", () => {
    const p = play(job("WAR"), jobs.WAR("0:45", "Rampart"));
    const data = { items: [p.holders.jobs.get("WAR")], mode: "default", refresh: new Subject<void>() } as unknown as SidepanelParams;
    expect(new JobComponent({ dispatch: jest.fn() } as never, { holders: p.holders } as never, data).cooldowns).toEqual([]);
  });
});
