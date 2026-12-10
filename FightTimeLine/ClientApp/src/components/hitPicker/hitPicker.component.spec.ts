import { AttackHit } from "../../core/HitPattern";
import { HitPickerComponent } from "./hitPicker.component";

describe("HitPickerComponent", () => {
  const picker = (hit: AttackHit, editable = true) => {
    const p = new HitPickerComponent();
    p.hit = hit;
    p.players = [{ id: "j1", name: "Paladin", icon: "" }];
    p.editable = editable;
    const changes: AttackHit[] = [];
    p.hitChange.subscribe((h) => changes.push(h));
    return { p, changes };
  };

  it("picks and unpicks players and groups", () => {
    const { p, changes } = picker({ pattern: "targeted", targets: ["@target"] });

    p.toggle("j1");
    p.toggle("@target");

    expect(changes).toEqual([
      { pattern: "targeted", targets: ["@target", "j1"] },
      { pattern: "targeted", targets: ["j1"] },
    ]);
  });

  it("keeps the picks through a raidwide, to find them again", () => {
    const { p, changes } = picker({ pattern: "stack", targets: ["j1"] });

    p.setPattern("raidwide");
    expect(p.picksShown).toBe(false);
    p.setPattern("stack");

    expect(changes[1]).toEqual({ pattern: "stack", targets: ["j1"] });
  });

  it("says when nobody is picked, also when the players picked are gone", () => {
    expect(picker({ pattern: "stack", targets: [] }).p.hintKey).toBe("hitPicker.nobody");
    expect(picker({ pattern: "stack", targets: ["gone"] }).p.nobody).toBe(true);
    expect(picker({ pattern: "stack", targets: ["@dps"] }).p.hintKey).toBe("hitPicker.hint.stack");
    expect(picker({ pattern: "raidwide", targets: [] }).p.nobody).toBe(false);
  });

  it("changes nothing where the plan cannot be changed", () => {
    const { p, changes } = picker({ pattern: "stack", targets: ["j1"] }, false);

    p.toggle("j1");
    p.setPattern("raidwide");

    expect(changes).toEqual([]);
  });
});
