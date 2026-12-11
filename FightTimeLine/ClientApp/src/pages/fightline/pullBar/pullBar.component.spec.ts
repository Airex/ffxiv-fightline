import { PullBarComponent, parseWindow, pullCounts } from "./pullBar.component";
import { PullComparison } from "../../../core/PullComparison";

describe("the pull comparison bar", () => {
  const result: PullComparison = {
    planned: [
      { usageId: "a", jobId: "WAR", abilityId: "r", planned: 0, pullAt: 1000, status: "onTime", delta: 1000 },
      { usageId: "b", jobId: "WAR", abilityId: "r", planned: 0, pullAt: 9000, status: "late", delta: 9000 },
      { usageId: "c", jobId: "WAR", abilityId: "r", planned: 0, status: "missed", delta: 0 },
    ],
    extra: [{ jobId: "WAR", abilityId: "p", at: 0 }],
    unmatchedJobs: [],
    unmatchedPlayers: [],
  };

  it("counts the planned uses by how they went, then the uses not in the plan", () => {
    expect(pullCounts(result).map((c) => [c.status, c.count])).toEqual([
      ["onTime", 1],
      ["late", 1],
      ["early", 0],
      ["missed", 1],
      ["extra", 1],
    ]);
    expect(pullCounts(undefined)).toEqual([]);
  });

  it("takes a window of whole seconds, 0..30", () => {
    expect(parseWindow("5")).toBe(5);
    expect(parseWindow("2,6")).toBe(3);
    expect(parseWindow("-1")).toBe(0);
    expect(parseWindow("99")).toBe(30);
    expect(parseWindow("")).toBeUndefined();
    expect(parseWindow("x")).toBeUndefined();
  });

  it("asks for a new window only when it changes", () => {
    const bar = new PullBarComponent();
    const changes: number[] = [];
    bar.windowChange.subscribe((s) => changes.push(s));
    bar.seconds = 3;

    bar.setWindow("3");
    bar.setWindow("abc");
    bar.setWindow("6");
    expect(changes).toEqual([6]);
  });
});
