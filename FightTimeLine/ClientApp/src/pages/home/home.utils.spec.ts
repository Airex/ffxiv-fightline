import { ActivitySource, IRecentActivity } from "../../services/RecentActivitiesService";
import {
  activityBoss, activitySearchText, activityTitle, groupByRecency, matchesQuery, parseFFLogsInput, recencyOf, relativeTime,
  isWinterHoliday, startOfDay,
} from "./home.utils";

describe("parseFFLogsInput", () => {
  const code = "aBcD1234eFgH5678";

  it("reads a report URL with a fight in the hash", () => {
    expect(parseFFLogsInput(`https://www.fflogs.com/reports/${code}#fight=12&type=damage-done`))
      .toEqual({ code, fight: "12" });
  });

  it("reads a report URL with a fight in the query string", () => {
    expect(parseFFLogsInput(`https://www.fflogs.com/reports/${code}?fight=last`)).toEqual({ code, fight: "last" });
  });

  it("reads a report URL without a fight", () => {
    expect(parseFFLogsInput(`https://www.fflogs.com/reports/${code}`)).toEqual({ code, fight: null });
    expect(parseFFLogsInput(`https://fflogs.com/reports/${code}/`)).toEqual({ code, fight: null });
  });

  it("reads a report URL with other query parameters and no fight", () => {
    expect(parseFFLogsInput(`https://www.fflogs.com/reports/${code}?translate=true`)).toEqual({ code, fight: null });
  });

  it("reads a bare report code, trimming whitespace", () => {
    expect(parseFFLogsInput(`  ${code}\n`)).toEqual({ code, fight: null });
  });

  it("returns null for search text and empty input", () => {
    expect(parseFFLogsInput("p12s savage")).toBeNull();
    expect(parseFFLogsInput("")).toBeNull();
    expect(parseFFLogsInput(null)).toBeNull();
    expect(parseFFLogsInput(undefined)).toBeNull();
  });

  it("rejects report codes of the wrong length", () => {
    expect(parseFFLogsInput("https://www.fflogs.com/reports/short123")).toBeNull();
    expect(parseFFLogsInput(`https://www.fflogs.com/reports/${code}XYZ`)).toBeNull();
    expect(parseFFLogsInput(code + "X")).toBeNull();
  });
});

describe("parseFFLogsInput with a fight that is not valid URL encoding", () => {
  const code = "aBcD1234eFgH5678";

  it("reads no report instead of throwing", () => {
    expect(() => parseFFLogsInput(`https://www.fflogs.com/reports/${code}#fight=%`)).not.toThrow();
    expect(parseFFLogsInput(`https://www.fflogs.com/reports/${code}#fight=%`)).toBeNull();
    expect(parseFFLogsInput(`https://www.fflogs.com/reports/${code}?fight=%E0%A4%A`)).toBeNull();
  });

  it("still decodes a fight that is", () => {
    expect(parseFFLogsInput(`https://www.fflogs.com/reports/${code}#fight=%6C%61st`)).toEqual({ code, fight: "last" });
  });
});

describe("recencyOf", () => {
  const now = new Date(2026, 11, 8, 15, 0, 0); // 8 Dec 2026, 15:00 local

  it("buckets by calendar day, not by 24-hour windows", () => {
    expect(recencyOf(new Date(2026, 11, 8, 0, 5), now)).toBe("today");
    expect(recencyOf(new Date(2026, 11, 7, 23, 59), now)).toBe("yesterday");
    expect(recencyOf(new Date(2026, 11, 7, 0, 0), now)).toBe("yesterday");
    expect(recencyOf(new Date(2026, 11, 2, 0, 0), now)).toBe("week");
    expect(recencyOf(new Date(2026, 11, 1, 23, 59), now)).toBe("earlier");
  });

  it("counts back in calendar days, across months and years", () => {
    expect(startOfDay(new Date(2026, 2, 1, 15), 1)).toBe(new Date(2026, 1, 28).getTime());
    expect(startOfDay(new Date(2027, 0, 3, 15), 6)).toBe(new Date(2026, 11, 28).getTime());
  });

  // The time zone of the test run cannot be set from a spec: this runs where the local zone
  // changes its clocks, and is skipped where it does not (UTC).
  const changeDay = (() => {
    for (let day = 1; day <= 366; day++) {
      const start = new Date(2026, 0, day);
      const next = new Date(2026, 0, day + 1);
      if (next.getTime() - start.getTime() !== 24 * 60 * 60 * 1000) {
        return start;
      }
    }
    return null;
  })();
  (changeDay ? it : it.skip)("finds yesterday and the last 7 days where the clocks change", () => {
    const y = changeDay!.getFullYear();
    const m = changeDay!.getMonth();
    const d = changeDay!.getDate();
    // the day the clocks changed is yesterday
    const now = new Date(y, m, d + 1, 12);

    expect(recencyOf(new Date(y, m, d, 0, 30), now)).toBe("yesterday");
    expect(recencyOf(new Date(y, m, d - 1, 23, 30), now)).toBe("week");
    // and six days later it is the first of the last 7 days
    const later = new Date(y, m, d + 6, 12);
    expect(recencyOf(new Date(y, m, d, 0, 30), later)).toBe("week");
    expect(recencyOf(new Date(y, m, d - 1, 23, 30), later)).toBe("earlier");
  });

  it("accepts ISO strings as stored in local storage", () => {
    expect(recencyOf(new Date(2026, 11, 8, 9).toISOString(), now)).toBe("today");
  });

  it("puts missing or invalid timestamps in earlier", () => {
    expect(recencyOf(undefined, now)).toBe("earlier");
    expect(recencyOf("not a date", now)).toBe("earlier");
  });
});

describe("groupByRecency", () => {
  const now = new Date(2026, 11, 8, 15, 0, 0);
  const activity = (id: string, timestamp: Date): Partial<IRecentActivity> =>
    ({ id, name: id, url: "/" + id, source: ActivitySource.Timeline, timestamp, pinned: false });

  it("orders groups and items newest first and leaves out empty groups", () => {
    const groups = groupByRecency([
      activity("old", new Date(2026, 9, 1)),
      activity("morning", new Date(2026, 11, 8, 9)),
      activity("noon", new Date(2026, 11, 8, 12)),
      activity("monday", new Date(2026, 11, 4)),
    ], now);

    expect(groups.map(g => g.key)).toEqual(["today", "week", "earlier"]);
    expect(groups[0].items.map(i => i.id)).toEqual(["noon", "morning"]);
  });

  it("returns no groups for no items", () => {
    expect(groupByRecency([], now)).toEqual([]);
  });
});

describe("matchesQuery", () => {
  it("matches case-insensitively and treats blank queries as match-all", () => {
    expect(matchesQuery("P12S Savage Prog", "savage")).toBe(true);
    expect(matchesQuery("P12S Savage Prog", "  ")).toBe(true);
    expect(matchesQuery("P12S Savage Prog", "ultimate")).toBe(false);
    expect(matchesQuery(undefined, "x")).toBe(false);
  });
});

describe("relativeTime", () => {
  const now = new Date(2026, 11, 8, 15, 0, 0);

  it("formats past times in the UI language", () => {
    expect(relativeTime(new Date(2026, 11, 8, 12, 0, 0), now, "en")).toBe("3 hours ago");
    expect(relativeTime(new Date(2026, 11, 7, 15, 0, 0), now, "en")).toBe("yesterday");
    expect(relativeTime(new Date(2026, 11, 8, 12, 0, 0), now, "de")).toBe("vor 3 Stunden");
  });

  it("maps the app's cn language code to Chinese", () => {
    expect(relativeTime(new Date(2026, 11, 8, 12, 0, 0), now, "cn")).toBe("3小时前");
  });

  it("returns an empty string for missing timestamps", () => {
    expect(relativeTime(undefined, now, "en")).toBe("");
  });
});

describe("activityTitle", () => {
  const created = new Date(2026, 11, 9, 14, 5);

  it("is the name the plan was given", () => {
    expect(activityTitle({ name: "Prog plan", summary: { boss: "Boss" } })).toEqual({ from: "name", text: "Prog plan" });
  });

  it("is the boss for a plan nobody named, whatever case its new has", () => {
    expect(activityTitle({ name: "New", summary: { boss: "Boss" } })).toEqual({ from: "boss", text: "Boss" });
    expect(activityTitle({ name: "new", summary: { boss: "Boss" } })).toEqual({ from: "boss", text: "Boss" });
    expect(activityTitle({ name: "", summary: { boss: "Boss" } })).toEqual({ from: "boss", text: "Boss" });
  });

  it("is the party for a plan without a name and a boss", () => {
    expect(activityTitle({ name: "new", summary: { jobs: ["WAR", "WHM"] } })).toEqual({ from: "party", jobs: ["WAR", "WHM"] });
  });

  it("is when the entry was first listed for a plan with nothing else", () => {
    expect(activityTitle({ name: "new", created, timestamp: new Date() })).toEqual({ from: "date", date: created });
    expect(activityTitle({ name: "new", summary: { jobs: [] }, timestamp: created })).toEqual({ from: "date", date: created });
  });
});

describe("activityBoss", () => {
  it("is the boss when the title does not say it", () => {
    expect(activityBoss({ name: "Prog plan", summary: { boss: "Boss" } })).toBe("Boss");
    expect(activityBoss({ name: "New", summary: { boss: "Boss" } })).toBe("");
  });
});

describe("activitySearchText", () => {
  it("has the title, the boss and the jobs, so a search finds a plan by any of them", () => {
    const text = activitySearchText({ name: "Prog plan", summary: { boss: "Boss", jobs: ["WAR", "SCH"] } });

    expect(matchesQuery(text, "sch")).toBe(true);
    expect(matchesQuery(text, "boss")).toBe(true);
    expect(matchesQuery(text, "prog")).toBe(true);
  });
});

describe("isWinterHoliday", () => {
  it("is on from 15 December to 10 January and off around it", () => {
    expect(isWinterHoliday(new Date(2026, 11, 14, 23, 59))).toBe(false);
    expect(isWinterHoliday(new Date(2026, 11, 15, 0, 0))).toBe(true);
    expect(isWinterHoliday(new Date(2026, 11, 31))).toBe(true);
    expect(isWinterHoliday(new Date(2027, 0, 1))).toBe(true);
    expect(isWinterHoliday(new Date(2027, 0, 10, 23, 59))).toBe(true);
    expect(isWinterHoliday(new Date(2027, 0, 11))).toBe(false);
    expect(isWinterHoliday(new Date(2027, 6, 1))).toBe(false);
  });
});
