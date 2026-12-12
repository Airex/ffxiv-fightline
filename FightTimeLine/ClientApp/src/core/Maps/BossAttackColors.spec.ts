import { createController, createHolders } from "../../tests/testFunctions";
import { DamageType, IBossAbility } from "../Models";

afterEach(() => {
  localStorage.clear();
});

describe("View → Attack colors on the timeline", () => {
  const setUp = () => {
    const holders = createHolders();
    const controller = createController(holders);
    controller.attacks.addBossAttack("", { offset: "0:10", type: DamageType.Physical, name: "Buster", tags: ["Tank Buster"] } as IBossAbility);
    controller.attacks.addBossAttack("", { offset: "0:20", type: DamageType.Magical, name: "Stack", hitPattern: "stack", hitTargets: ["@dps"] } as IBossAbility);
    const presenter = (controller as any).presenterManager;
    controller.view.applyView(presenter.view);
    const classes = (name: string) =>
      String((holders.bossAttacks.getByName(name)[0] as any).item.className).split(" ").filter((c) => /^(Physical|Magical|colorBy-|hit-)/.test(c)).sort();
    const choose = (value: string) => {
      presenter.view = { ...presenter.view, attackColorBy: value };
      controller.view.applyView(presenter.view);
    };
    return { classes, choose, presenter };
  };

  it("shows the damage type by default, as before", () => {
    const { classes, presenter } = setUp();

    expect(presenter.view.attackColorBy).toBe("damageType");
    expect(classes("Buster")).toEqual(["Physical"]);
  });

  it("shows the hit pattern, then nothing, then the damage type again", () => {
    const { classes, choose } = setUp();

    choose("hitPattern");
    expect(classes("Buster")).toEqual(["Physical", "colorBy-hitPattern", "hit-targeted"]);
    expect(classes("Stack")).toEqual(["Magical", "colorBy-hitPattern", "hit-stack"]);

    choose("none");
    expect(classes("Stack")).toEqual(["Magical", "colorBy-none"]);

    // nothing of the other choices is left on the attack
    choose("damageType");
    expect(classes("Stack")).toEqual(["Magical"]);
  });
});
