import { createHolders } from "../../../tests/testFunctions";
import { Holders } from "../../../core/Holders";
import { VisStorageService } from "../../../services/VisStorageService";
import { CalculationComponent, PlanSettingChange } from "./calculation.component";
import { PLAN_SETTINGS } from "./calculation.model";

describe("CalculationComponent", () => {
  let holders: Holders;
  let emitted: PlanSettingChange[];

  const create = () => {
    const component = new CalculationComponent({ holders } as unknown as VisStorageService);
    component.changed.subscribe((change) => emitted.push(change));
    return component;
  };
  const shields = PLAN_SETTINGS.find((o) => o.key === "shieldsCarryOver")!;

  beforeEach(() => {
    holders = createHolders();
    emitted = [];
  });

  it("offers every plan setting with a name and a line of its own", () => {
    const options = create().options;

    expect(options.map((o) => o.key)).toEqual(["shieldsCarryOver"]);
    expect(new Set(options.map((o) => o.labelKey)).size).toBe(options.length);
    expect(new Set(options.map((o) => o.hintKey)).size).toBe(options.length);
  });

  it("shows the setting as the plan has it", () => {
    const component = create();
    expect(component.isOn(shields)).toBe(false);

    // set by a command: from here, from someone else, or by an undo
    holders.shieldsCarryOver = true;
    expect(component.isOn(shields)).toBe(true);
  });

  // the page makes the change, as a command everyone gets and that can be undone
  it("asks the page for the other value, without changing the plan itself", () => {
    const component = create();

    component.toggle(shields);
    expect(emitted).toEqual([{ setting: "shieldsCarryOver", value: true }]);
    expect(holders.shieldsCarryOver).toBe(false);

    holders.shieldsCarryOver = true;
    component.toggle(shields);
    expect(emitted[1]).toEqual({ setting: "shieldsCarryOver", value: false });
  });
});
