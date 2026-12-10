import { FixSuggestionsComponent } from "./fixSuggestions.component";
import { FixSuggestion } from "../../core/Survival/FixSuggestions";

describe("FixSuggestionsComponent", () => {
  const reprisal = { id: "war-reprisal", translated: "Reprisal", ability: { name: "Reprisal", icon: "reprisal.png" } };
  const flash = { id: "war-flash", translated: "Nascent Flash", ability: { name: "Nascent Flash", icon: "flash.png" } };
  const holders = {
    abilities: { get: (id: string) => [reprisal, flash].find((a) => a.id === id) },
    jobs: { get: (id: string) => (id === "WHM" ? { translated: "White Mage", job: { name: "WHM", icon: "whm.png" } } : undefined) },
  };
  const at = new Date(2000, 1, 1, 0, 0, 20);

  function create(fixes: FixSuggestion[]) {
    const dispatch = jest.fn();
    const component = new FixSuggestionsComponent({ holders } as never, { dispatch } as never);
    component.attackId = "attack";
    component.fixes = fixes;
    return { component, dispatch };
  }

  it("shows each suggestion with the HP it would leave, and whom it is used on", () => {
    const { component } = create([
      { abilityId: "war-reprisal", at, hpLeft: 200, maxHp: 60000 },
      { abilityId: "war-flash", at, target: "WHM", hpLeft: 2400, maxHp: 60000 },
      { abilityId: "gone", at, hpLeft: 5000, maxHp: 60000 },
    ]);
    expect(
      component.rows.map((r) => [r.name, r.icon, r.percent, r.leftKey, r.targetName ?? null, r.targetIcon ?? null])
    ).toEqual([
      ["Reprisal", "reprisal.png", "<1", "component.fixSuggestions.leftUnder1", null, null],
      ["Nascent Flash", "flash.png", "4", "component.fixSuggestions.left", "White Mage", "whm.png"],
    ]);
  });

  it("places the use for the attack, on the player for an ability used on someone else", () => {
    const { component, dispatch } = create([
      { abilityId: "war-reprisal", at, hpLeft: 200, maxHp: 60000 },
      { abilityId: "war-flash", at, target: "WHM", hpLeft: 2400, maxHp: 60000 },
    ]);
    component.add(component.rows[0]);
    component.add(component.rows[1]);
    expect(dispatch.mock.calls).toEqual([
      ["availAbilityClick", { abilityMap: reprisal, attackId: "attack", target: undefined }],
      ["availAbilityClick", { abilityMap: flash, attackId: "attack", target: "WHM" }],
    ]);
  });

  it("shows nothing without suggestions", () => {
    expect(create(undefined).component.rows).toEqual([]);
  });
});
