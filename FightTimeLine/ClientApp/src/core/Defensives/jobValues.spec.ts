import { IJobStats, Role } from "../Models";
import { baseHeal } from "./jobValues";

const job = (name: string, role: Role) => ({ job: { name, role } });

const PLD: IJobStats = { attackMagicPotency: 2900, weaponDamage: 126, criticalHit: 430, determination: 1806, tenacity: 615 };
const WHM: IJobStats = { attackMagicPotency: 2945, weaponDamage: 126, criticalHit: 430, determination: 1620 };

// the values are worked out by hand with the formula of the game at level 100
describe("baseHeal", () => {
  it("counts a tank's tenacity", () => {
    expect(baseHeal(job("PLD", Role.Tank), PLD, 100)).toBe(1744);
  });

  it("counts the Maim and Mend trait of a healer", () => {
    expect(baseHeal(job("WHM", Role.Healer), WHM, 100)).toBe(2382);
  });

  it("leaves out the tenacity of a job that is not a tank", () => {
    const stats: IJobStats = { ...WHM, tenacity: 3000 };
    expect(baseHeal(job("WHM", Role.Healer), stats, 100)).toBe(2382);
  });

  it("gives a role slot the lowest attack modifier of the jobs it stands for", () => {
    const slot = (name: string, role: Role, ...jobs: string[]) => ({ job: { name, role, slot: { jobs } } });
    // Warrior's and Dark Knight's is 105, Paladin's and Gunbreaker's 100
    expect(baseHeal(slot("Tank", Role.Tank, "WAR", "PLD", "DRK", "GNB"), PLD, 100)).toBe(1744);
    expect(baseHeal(slot("Pure healer", Role.Healer, "WHM", "AST"), WHM, 100)).toBe(2382);
  });

  it("uses level 100 for a level it does not know", () => {
    expect(baseHeal(job("PLD", Role.Tank), PLD, 1000)).toBe(baseHeal(job("PLD", Role.Tank), PLD, 100));
  });

  it("is NaN without the stats it needs", () => {
    expect(baseHeal(job("WHM", Role.Healer), { hp: 1000 }, 100)).toBeNaN();
  });
});
