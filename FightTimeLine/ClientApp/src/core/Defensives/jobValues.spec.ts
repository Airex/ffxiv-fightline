import { IJobStats, Role } from "../Models";
import { DefaultRoleStats } from "../../Jobs/FFXIV/defaults";
import { baseHeal } from "./jobValues";

const job = (name: string, role: Role) => ({ job: { name, role } });

// the values are worked out by hand with the formula of the game at level 100
describe("baseHeal", () => {
  it("counts a tank's tenacity", () => {
    expect(baseHeal(job("PLD", Role.Tank), DefaultRoleStats[Role.Tank], 100)).toBe(1744);
  });

  it("counts the Maim and Mend trait of a healer", () => {
    expect(baseHeal(job("WHM", Role.Healer), DefaultRoleStats[Role.Healer], 100)).toBe(2382);
  });

  it("leaves out the tenacity of a job that is not a tank", () => {
    const stats: IJobStats = { ...DefaultRoleStats[Role.Healer], tenacity: 3000 };
    expect(baseHeal(job("WHM", Role.Healer), stats, 100)).toBe(2382);
  });

  it("uses level 100 for a level it does not know", () => {
    const stats = DefaultRoleStats[Role.Tank];
    expect(baseHeal(job("PLD", Role.Tank), stats, 1000)).toBe(baseHeal(job("PLD", Role.Tank), stats, 100));
  });

  it("is NaN without the stats it needs", () => {
    expect(baseHeal(job("WHM", Role.Healer), { hp: 1000 }, 100)).toBeNaN();
  });
});
