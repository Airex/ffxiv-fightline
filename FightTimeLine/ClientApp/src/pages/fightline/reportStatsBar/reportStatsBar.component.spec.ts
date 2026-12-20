import { ReportStatsBarComponent, statsSummary } from "./reportStatsBar.component";
import { ReportStats, UseStats } from "../../../core/ReportStats";

describe("the report statistics bar", () => {
  const use = (reached: number, late: number, missed = 0): UseStats => ({
    usageId: "u" + reached + late + missed,
    jobId: "WAR",
    abilityId: "r",
    planned: 0,
    reached,
    onTime: reached - late - missed,
    early: 0,
    late,
    missed,
  });
  const stats: ReportStats = {
    uses: [use(10, 7), use(10, 1, 1), use(4, 0), use(0, 0)],
    deaths: [{ at: 0, spreadMs: 0, deaths: 2, pulls: 2, firstDeaths: 1, players: [], jobs: [] }],
    pulls: 10,
    kills: 2,
  };

  it("counts the uses not on time in most pulls, in some, and the death groups", () => {
    expect(statsSummary(stats)).toEqual({ pulls: 10, kills: 2, mostlyOff: 1, sometimesOff: 1, deathGroups: 1 });
    expect(statsSummary(undefined)).toBeUndefined();
  });

  it("asks for a new window only when it changes", () => {
    const bar = new ReportStatsBarComponent();
    const changes: number[] = [];
    bar.windowChange.subscribe((s) => changes.push(s));
    bar.seconds = 3;

    bar.setWindow("3");
    bar.setWindow("abc");
    bar.setWindow("5");
    expect(changes).toEqual([5]);
  });
});
