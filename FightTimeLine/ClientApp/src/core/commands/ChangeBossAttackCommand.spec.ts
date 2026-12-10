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
    controller.addBossAttack("", attack("0:10", ["WHM"]));
    controller.addBossAttack("", attack("0:20"));
    const [first, second] = holders.bossAttacks.getByName("Raidwide").sort((a, b) => a.startAsNumber - b.startAsNumber);

    (controller as any).commandStorage.execute(
      new ChangeBossAttackCommand(first.id, { ...first.attack, description: "stack up" }, true)
    );

    expect(second.attack.description).toBe("stack up");
    expect(second.attack.notHealed).toBeUndefined();
    expect(first.attack.notHealed).toEqual(["WHM"]);
  });
});
