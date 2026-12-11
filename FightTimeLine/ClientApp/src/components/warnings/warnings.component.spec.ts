import { Subject } from "rxjs";
import { WarningsComponent } from "./warnings.component";
import { SidepanelParams } from "../sidepanel/ISidePanelComponent";

describe("WarningsComponent", () => {
  it("lists the warnings by time, and selects what each is about", () => {
    const dispatch = jest.fn();
    const holders = {
      warnings: [
        { id: "1", message: "Death", source: "late" },
        { id: "2", message: "hp is not set", source: "job" },
        { id: "3", message: "Duplicate", source: "use" },
      ],
      bossAttacks: { get: (id: string) => (id === "late" ? { startAsNumber: 90, offset: "01:30", attack: { name: "Raidwide" } } : undefined) },
      itemUsages: { get: (id: string) => (id === "use" ? { startAsNumber: 30, offset: "00:30", ability: { translated: "Reprisal" } } : undefined) },
    };
    const data = { items: [], mode: "default", refresh: new Subject<void>() } as unknown as SidepanelParams;
    const settings = { load: () => ({ main: {} }), save: jest.fn() };
    const component = new WarningsComponent({ holders } as never, { dispatch } as never, data, settings as never);

    expect(component.warnings.map(w => [w.id, w.what])).toEqual([["3", "ability"], ["1", "attack"], ["2", undefined]]);

    component.open(component.warnings[0]);
    component.open(component.warnings[1]);
    component.open(component.warnings[2]);
    expect(dispatch.mock.calls).toEqual([["abilityClick", "use"], ["similarClick", "late"]]);
  });

  describe("plan health", () => {
    const setup = (showWasted = false) => {
      const dispatch = jest.fn();
      const holders = {
        warnings: [
          { id: "d", message: "Death", type: "death", source: "late" },
          { id: "c", message: "Close call", type: "closeCall", source: "late" },
          { id: "o", message: "No charge left", type: "warning", source: "use" },
        ],
        health: {
          deaths: 1,
          closeCalls: 1,
          wasted: 0,
          underHalf: 2,
          hardest: { attackId: "late", jobId: "WHM", name: "Healer", icon: "whm.png", share: -0.25 },
        },
        bossAttacks: { get: (id: string) => (id === "late" ? { startAsNumber: 90, offset: "01:30", attack: { name: "Raidwide" } } : undefined) },
        itemUsages: { get: (id: string) => (id === "use" ? { startAsNumber: 30, offset: "00:30", ability: { translated: "Reprisal" } } : undefined) },
      };
      const refresh = new Subject<void>();
      const data = { items: [], mode: "default", refresh } as unknown as SidepanelParams;
      const settings = { load: () => ({ main: { showWasted } }), save: jest.fn() };
      const component = new WarningsComponent({ holders } as never, { dispatch } as never, data, settings as never);
      return { component, dispatch, holders, refresh };
    };

    it("filters the list by a number, and lists all again on a second click", () => {
      const { component } = setup();

      component.toggleFilter("death");
      expect(component.warnings.map(w => w.id)).toEqual(["d"]);
      expect(component.filterLabelKey).toBe("component.warnings.health.deaths");

      component.toggleFilter("closeCall");
      expect(component.warnings.map(w => w.id)).toEqual(["c"]);

      component.toggleFilter("closeCall");
      expect(component.warnings.map(w => w.id).sort()).toEqual(["c", "d", "o"]);
    });

    it("shows the wasted-use number only with the hints on", () => {
      expect(setup(false).component.filters.map(f => f.filter)).toEqual(["death", "closeCall"]);
      expect(setup(true).component.filters.map(f => [f.filter, f.count])).toEqual([["death", 1], ["closeCall", 1], ["wasted", 0]]);
    });

    it("lets go of a filter whose warnings are gone", () => {
      const { component, holders, refresh } = setup();
      component.toggleFilter("death");

      holders.warnings = holders.warnings.filter(w => w.type !== "death");
      holders.health = { ...holders.health, deaths: 0 };
      refresh.next();

      expect(component.filter).toBeNull();
      expect(component.warnings.map(w => w.id).sort()).toEqual(["c", "o"]);
    });

    it("says the hardest hit, and selects its attack", () => {
      const { component, dispatch } = setup();

      expect(component.hardest).toEqual(
        expect.objectContaining({ attack: "Raidwide", time: "01:30", player: "Healer", percent: "25", death: true })
      );
      component.openHardest();
      expect(dispatch).toHaveBeenCalledWith("similarClick", "late");
    });

    it("opens the Cooldown use table from the under-half number", () => {
      const { component, dispatch } = setup();

      component.openCooldownUse();
      expect(dispatch).toHaveBeenCalledWith("openTable", "cooldownUse");
    });

    it("shows no summary before the warnings are worked out", () => {
      const { component, holders, refresh } = setup();
      holders.health = undefined;
      refresh.next();

      expect(component.health).toBeUndefined();
      expect(component.filters).toEqual([]);
      expect(component.hardest).toBeUndefined();
    });
  });
});
