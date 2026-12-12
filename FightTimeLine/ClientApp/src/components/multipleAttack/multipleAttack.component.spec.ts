import { Subject } from "rxjs";
import { MultipleAttackComponent } from "./multipleAttack.component";
import { SidepanelParams } from "../sidepanel/ISidePanelComponent";

describe("MultipleAttackComponent", () => {
  let dispatch: jest.Mock;

  const attack = (id: string, ms: number, color?: string) => ({ id, startAsNumber: ms, offset: "", attack: { name: id, type: 1, color } });

  const create = (items: unknown[]) => {
    const data = { items, mode: "default", refresh: new Subject<void>() } as unknown as SidepanelParams;
    return new MultipleAttackComponent({ dispatch } as never, data);
  };

  beforeEach(() => {
    dispatch = jest.fn();
  });

  it("measures from the first attack to the last, and keeps the selection's order", () => {
    const items = [attack("c", 95_000), attack("a", 10_000), attack("b", 30_000)];
    const component = create(items);
    expect(component.span).toBe("01:25");
    expect(component.sorted.map(a => a.id)).toEqual(["a", "b", "c"]);
    expect(items.map(a => a.id)).toEqual(["c", "a", "b"]);
  });

  it("copies them in the order of the fight", () => {
    create([attack("c", 95_000), attack("a", 10_000)]).copy();
    expect(dispatch).toHaveBeenCalledWith("attackCopy", ["a", "c"]);
  });

  it("asks to repeat them, and to keep them as a sequence, in the order of the fight", () => {
    const component = create([attack("c", 95_000), attack("a", 10_000)]);

    component.repeat();
    component.saveSequence();

    expect(dispatch.mock.calls).toEqual([["attacksRepeat", ["a", "c"]], ["sequenceSave", ["a", "c"]]]);
  });

  it("shows the colour they share, and none when they differ", () => {
    expect(create([attack("a", 0, "red"), attack("b", 1, "red")]).color).toBe("red");
    expect(create([attack("a", 0), attack("b", 1)]).color).toBe("");
    expect(create([attack("a", 0, "red"), attack("b", 1)]).color).toBeUndefined();
  });

  it("colours them at once, and takes the colour away", () => {
    const component = create([attack("a", 0, "red"), attack("b", 1)]);
    component.setColor("blue");
    expect(dispatch).toHaveBeenLastCalledWith("attacksSetColor", { ids: ["a", "b"], color: "blue" });
    component.setColor("");
    expect(dispatch).toHaveBeenLastCalledWith("attacksSetColor", { ids: ["a", "b"], color: undefined });
  });
});
