import { Fight, Parse } from "../../core/FFLogs";
import { IJob } from "../../core/Models";
import {
  findJob, formatDuration, formatPercent, groupByZone, lastBossFight, percentileTier, toFightRows, toParseRows,
} from "./ffLogsImport.model";

const fight = (f: Partial<Fight>): Fight => ({
  id: 1, boss: 100, name: "Boss", zoneID: 1, zoneName: "Zone", start_time: 0, end_time: 60_000, ...f,
});

describe("toFightRows", () => {
  it("leaves out trash pulls and numbers the pulls of each boss in order", () => {
    const rows = toFightRows([
      fight({ id: 3, boss: 100, start_time: 3000 }),
      fight({ id: 1, boss: 100, start_time: 1000 }),
      fight({ id: 2, boss: 0, name: "Trash", start_time: 2000 }),
      fight({ id: 4, boss: 200, start_time: 4000 }),
    ]);

    expect(rows.map(r => [r.id, r.pull])).toEqual([[1, 1], [3, 2], [4, 1]]);
  });

  it("gives the boss HP left of a wipe in percent, and none for a kill", () => {
    const [wipe, kill] = toFightRows([
      fight({ id: 1, bossPercentage: 2345, start_time: 1 }),
      fight({ id: 2, bossPercentage: 0, kill: true, start_time: 2 }),
    ]);

    expect(wipe.kill).toBe(false);
    expect(wipe.bossHpLeft).toBe(23.45);
    expect(kill.kill).toBe(true);
    expect(kill.bossHpLeft).toBeNull();
  });

  it("gives no boss HP when FFLogs does not say", () => {
    expect(toFightRows([fight({})])[0].bossHpLeft).toBeNull();
  });

  it("gives the phase of a wipe only for bosses FFLogs splits into phases", () => {
    const rows = toFightRows(
      [
        fight({ id: 1, boss: 100, lastPhaseForPercentageDisplay: 3, start_time: 1 }),
        fight({ id: 2, boss: 200, lastPhaseForPercentageDisplay: 1, start_time: 2 }),
        fight({ id: 3, boss: 100, lastPhaseForPercentageDisplay: 5, kill: true, start_time: 3 }),
      ],
      [{ boss: 100, phases: ["P1", "P2", "P3", "P4", "P5"] }]);

    expect(rows.map(r => r.phase)).toEqual([3, null, null]);
  });

  it("measures the duration of each pull", () => {
    expect(toFightRows([fight({ start_time: 1000, end_time: 248_000 })])[0].durationMs).toBe(247_000);
  });

  it("copes with a report without fights", () => {
    expect(toFightRows(undefined)).toEqual([]);
    expect(toFightRows(null, null)).toEqual([]);
  });
});

describe("groupByZone", () => {
  const rows = toFightRows([
    fight({ id: 1, zoneName: "A", start_time: 1 }),
    fight({ id: 2, zoneName: "B", kill: true, start_time: 2 }),
    fight({ id: 3, zoneName: "A", kill: true, start_time: 3 }),
  ]);

  it("groups the pulls by zone in the order the zones first appear", () => {
    expect(groupByZone(rows, false).map(g => [g.zone, g.fights.map(f => f.id)]))
      .toEqual([["A", [1, 3]], ["B", [2]]]);
  });

  it("lists only kills when asked, leaving out zones without one", () => {
    expect(groupByZone(rows, true).map(g => [g.zone, g.fights.map(f => f.id)]))
      .toEqual([["B", [2]], ["A", [3]]]);
  });
});

describe("lastBossFight", () => {
  it("is the last boss pull, or null when there is none", () => {
    expect(lastBossFight(toFightRows([fight({ id: 7, start_time: 2 }), fight({ id: 9, boss: 0, start_time: 3 })])))
      .toBe(7);
    expect(lastBossFight([])).toBeNull();
  });
});

describe("formatDuration", () => {
  it("writes minutes and seconds, and hours from an hour on", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(7_000)).toBe("0:07");
    expect(formatDuration(247_400)).toBe("4:07");
    expect(formatDuration(3_727_000)).toBe("1:02:07");
  });

  it("treats a missing or negative duration as zero", () => {
    expect(formatDuration(undefined)).toBe("0:00");
    expect(formatDuration(-5)).toBe("0:00");
  });
});

describe("formatPercent", () => {
  it("keeps one decimal at most, rounding down as FFLogs does", () => {
    expect(formatPercent(23.45)).toBe("23.4");
    expect(formatPercent(5)).toBe("5");
    expect(formatPercent(0.09)).toBe("0");
  });
});

describe("percentileTier", () => {
  it("uses the FFLogs colour bands", () => {
    expect([0, 24, 25, 49, 50, 74, 75, 94, 95, 98, 99, 100].map(percentileTier)).toEqual([
      "grey", "grey", "green", "green", "blue", "blue", "purple", "purple", "orange", "orange", "pink", "gold",
    ]);
  });

  it("rounds down: 98.9 is not yet pink", () => {
    expect(percentileTier(98.9)).toBe("orange");
  });
});

describe("findJob and toParseRows", () => {
  const jobs = [
    { name: "WHM", fullName: "White Mage", icon: "whm.png" },
    { name: "DRK", fullName: "Dark Knight", icon: "drk.png" },
  ] as IJob[];

  const parse = (p: Partial<Parse>): Parse => ({
    encounterID: 1, encounterName: "Boss", spec: "White Mage", percentile: 50, startTime: 0, duration: 60_000,
    reportID: "aBcD1234eFgH5678", fightID: 1,
    ...p,
  } as Parse);

  it("finds a job written with or without spaces", () => {
    expect(findJob(jobs, "Dark Knight")?.icon).toBe("drk.png");
    expect(findJob(jobs, "DarkKnight")?.icon).toBe("drk.png");
  });

  it("finds no job for an unknown or missing name, without failing", () => {
    expect(findJob(jobs, "Beastmaster")).toBeUndefined();
    expect(findJob(jobs, undefined)).toBeUndefined();
  });

  it("lists the parses newest first, with the job and the colour of the percentile", () => {
    const rows = toParseRows(
      [parse({ fightID: 1, startTime: 100, percentile: 99.5 }), parse({ fightID: 2, startTime: 200, spec: "Unknown" })],
      jobs);

    expect(rows.map(r => r.fightID)).toEqual([2, 1]);
    expect(rows[0]).toEqual(expect.objectContaining({ jobName: "Unknown", jobIcon: null, tier: "blue" }));
    expect(rows[1]).toEqual(expect.objectContaining({ jobName: "White Mage", jobIcon: "whm.png", percentile: 99, tier: "pink" }));
  });
});
