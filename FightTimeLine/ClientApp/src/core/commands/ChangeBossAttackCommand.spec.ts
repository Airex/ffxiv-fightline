import { createController, createHolders } from "../../tests/testFunctions";
import { DamageType, DefaultTags, IBossAbility } from "../Models";
import { ChangeBossAttackCommand } from "./ChangeBossAttackCommand";

afterEach(() => {
  localStorage.clear();
});

describe("ChangeBossAttackCommand to all attacks with the same name", () => {
  it("keeps who is not healed before each attack", () => {
    const holders = createHolders();
    const controller = createController(holders);
    const attack = (offset: string, notHealed?: string[]) =>
      ({ offset, type: DamageType.All, name: "Raidwide", tags: [DefaultTags[1]], notHealed }) as IBossAbility;
    controller.attacks.addBossAttack("", attack("0:10", ["WHM"]));
    controller.attacks.addBossAttack("", attack("0:20"));
    const [first, second] = holders.bossAttacks.getByName("Raidwide").sort((a, b) => a.startAsNumber - b.startAsNumber);

    controller.history.execute(
      new ChangeBossAttackCommand(first.id, { ...first.attack, description: "stack up" }, true)
    );

    expect(second.attack.description).toBe("stack up");
    expect(second.attack.notHealed).toBeUndefined();
    expect(first.attack.notHealed).toEqual(["WHM"]);
  });
});

describe("ChangeBossAttackCommand and who an attack hits", () => {
  const setUp = () => {
    const holders = createHolders();
    const controller = createController(holders);
    controller.attacks.addBossAttack("", {
      offset: "0:10", type: DamageType.All, name: "Stack", tags: ["Share Damage"],
      hitPattern: "stack", hitTargets: ["a", "b", "c"],
    } as IBossAbility);
    return { holders, controller, attack: holders.bossAttacks.getByName("Stack")[0] };
  };

  it("replaces the picks as a whole when merged, as the dialog saves them", () => {
    const { controller, attack } = setUp();

    controller.history.execute(new ChangeBossAttackCommand(attack.id, { ...attack.attack, hitTargets: ["c"] }, false));
    expect(attack.attack.hitTargets).toEqual(["c"]);

    controller.history.execute(new ChangeBossAttackCommand(attack.id, { ...attack.attack, hitPattern: "raidwide", hitTargets: null }, false));
    expect(attack.attack.hitTargets).toBeNull();
    expect(attack.hit).toEqual({ pattern: "raidwide", targets: [] });
  });

  it("is set from the side panel as one step to undo, with its tags", () => {
    const { controller, attack } = setUp();

    controller.attacks.setAttackHit(attack.id, { pattern: "targeted", targets: ["@target"] });
    expect(attack.hit).toEqual({ pattern: "targeted", targets: ["@target"] });
    expect(attack.attack.tags).toEqual(["Tank Buster"]);
    expect(attack.isTankBuster).toBe(true);

    controller.history.undo();
    expect(attack.hit).toEqual({ pattern: "stack", targets: ["a", "b", "c"] });
    expect(attack.attack.tags).toEqual(["Share Damage"]);
  });

  it("adds no step for a hit that does not change", () => {
    const { controller, attack } = setUp();
    controller.history.clear();

    controller.attacks.setAttackHit(attack.id, { pattern: "stack", targets: ["c", "b", "a"] });
    expect(controller.history.canUndo).toBe(false);

    // a hit that does change is a step, so the check above can fail
    controller.attacks.setAttackHit(attack.id, { pattern: "stack", targets: ["a", "b"] });
    expect(controller.history.canUndo).toBe(true);
  });
});
