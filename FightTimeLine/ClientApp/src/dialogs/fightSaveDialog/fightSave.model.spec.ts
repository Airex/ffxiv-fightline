import { IFight } from "../../core/Models";
import {
  MAX_NAME_LENGTH, contentsOfPlan, failureOf, fightForSave, nameProblem, saveMode, suggestPlanName,
} from "./fightSave.model";

describe("saveMode", () => {
  it("is new for a plan never saved", () => {
    expect(saveMode({ id: "", userName: "" }, "me")).toBe("new");
  });

  it("is own for a plan of the user, whatever the case of the name", () => {
    expect(saveMode({ id: "f1", userName: "Me" }, "me ")).toBe("own");
  });

  it("is other for a plan of another user", () => {
    expect(saveMode({ id: "f1", userName: "someone" }, "me")).toBe("other");
  });

  it("leaves it to the server when the owner or the user is not known", () => {
    expect(saveMode({ id: "f1", userName: "" }, "me")).toBe("own");
    expect(saveMode({ id: "f1", userName: "someone" })).toBe("own");
  });
});

describe("nameProblem", () => {
  it("wants a name that is not only spaces", () => {
    expect(nameProblem("")).toBe("required");
    expect(nameProblem("  ")).toBe("required");
    expect(nameProblem(null)).toBe("required");
  });

  it("refuses names longer than the list shows", () => {
    expect(nameProblem("a".repeat(MAX_NAME_LENGTH))).toBeNull();
    expect(nameProblem("a".repeat(MAX_NAME_LENGTH + 1))).toBe("tooLong");
    expect(nameProblem(` ${"a".repeat(MAX_NAME_LENGTH)} `)).toBeNull();
  });
});

describe("contentsOfPlan", () => {
  it("counts the party, the boss attacks and the abilities used", () => {
    const data = JSON.stringify({
      boss: { name: " Ifrit ", data: JSON.stringify({ attacks: [{}, null, {}], downTimes: [] }) },
      jobs: [{}, {}],
      abilities: [{}, null],
    });

    expect(contentsOfPlan(data)).toEqual({ boss: "Ifrit", jobs: 2, attacks: 2, abilities: 1 });
  });

  it("counts data that cannot be read as empty", () => {
    const empty = { boss: null, jobs: 0, attacks: 0, abilities: 0 };
    expect(contentsOfPlan("not json")).toEqual(empty);
    expect(contentsOfPlan(null)).toEqual(empty);
    expect(contentsOfPlan(JSON.stringify({ boss: { name: "  ", data: "not json" }, jobs: "x" }))).toEqual(empty);
  });
});

describe("suggestPlanName", () => {
  const contents = { boss: "Ifrit", jobs: 0, attacks: 0, abilities: 0 };

  it("keeps the plan's own name", () => {
    expect(suggestPlanName({ name: " Prog " }, contents)).toBe("Prog");
  });

  it("takes the boss's name for a plan without one", () => {
    expect(suggestPlanName({ name: "" }, contents)).toBe("Ifrit");
    expect(suggestPlanName({ name: "" }, { ...contents, boss: null })).toBe("");
  });

  it("does not take the server's new for a name", () => {
    expect(suggestPlanName({ name: "new" }, contents)).toBe("Ifrit");
    expect(suggestPlanName({ name: "new" }, { ...contents, boss: null })).toBe("");
  });
});

describe("failureOf", () => {
  it("tells a refused save from the others", () => {
    expect(failureOf({ status: 403 })).toBe("notYours");
    expect(failureOf({ status: 500 })).toBe("failed");
    expect(failureOf(null)).toBe("failed");
    expect(failureOf(new Error("x"))).toBe("failed");
  });
});

describe("fightForSave", () => {
  it("takes the fight once what it waits for is done", async () => {
    const order: string[] = [];
    const take = fightForSave(
      () => {
        order.push("taken");
        return { id: "f1" } as IFight;
      },
      async () => {
        order.push("waited");
        return true;
      }
    );

    expect(await take()).toEqual({ id: "f1" });
    expect(order).toEqual(["waited", "taken"]);
  });

  it("does not take the fight when what it waits for did not happen in time", async () => {
    const dataFn = jest.fn(() => ({ id: "f1" }) as IFight);

    expect(await fightForSave(dataFn, async () => false)()).toBeNull();
    expect(dataFn).not.toHaveBeenCalled();
  });

  it("takes the fight at once when there is nothing to wait for", async () => {
    expect(await fightForSave(() => ({ id: "f1" }) as IFight)()).toEqual({ id: "f1" });
  });
});
