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
});
