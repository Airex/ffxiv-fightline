import { formatPlanLength, summarizePlan } from "./PlanSummary";
import { startOffsetConst } from "./Utils";

const at = (seconds: number) => new Date(startOffsetConst + seconds * 1000);
const job = (name: string) => ({ job: { name } });

describe("summarizePlan", () => {
  it("tells the boss, its encounter, the party in order, the attacks and the length", () => {
    const summary = summarizePlan({
      boss: { name: "Futures Rewritten", ref: "1079" },
      jobs: [job("WAR"), job("PLD"), job("WHM")],
      attacks: [{ start: at(30) }, { start: at(754) }, { start: at(200) }],
    });

    expect(summary).toEqual({
      boss: "Futures Rewritten",
      encounter: 1079,
      jobs: ["WAR", "PLD", "WHM"],
      attacks: 3,
      length: 754,
    });
  });

  it("has no boss, encounter or length for a plan without a template and attacks", () => {
    const summary = summarizePlan({ boss: undefined, jobs: [job("SCH")], attacks: [] });

    expect(summary).toEqual({ jobs: ["SCH"], attacks: 0 });
  });

  it("has no encounter for a template made without one", () => {
    expect(summarizePlan({ boss: { name: "Custom", ref: "" }, jobs: [], attacks: [] }).encounter).toBeUndefined();
  });
});

describe("formatPlanLength", () => {
  it("writes minutes and seconds", () => {
    expect(formatPlanLength(754)).toBe("12:34");
    expect(formatPlanLength(5)).toBe("0:05");
  });
});
