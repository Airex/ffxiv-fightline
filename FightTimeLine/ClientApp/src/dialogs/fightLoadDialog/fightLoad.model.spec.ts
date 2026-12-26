import { IFight } from "../../core/Models";
import { IRecentActivity } from "../../services/RecentActivitiesService";
import { deviceGroups, filterPlans, firstOf, isPlainClick, lastChange, planRows } from "./fightLoad.model";

const fight = (id: string, name: string, created?: string, modified?: string) =>
  ({ id, name, dateCreated: created, dateModified: modified }) as unknown as IFight;

describe("planRows", () => {
  it("lists the last changed plan first", () => {
    const rows = planRows([
      fight("a", "Old", "2026-01-01T10:00:00Z"),
      fight("b", "Changed", "2025-01-01T10:00:00Z", "2026-06-01T10:00:00Z"),
      fight("c", "New", "2026-03-01T10:00:00Z"),
    ]);

    expect(rows.map((r) => r.id)).toEqual(["b", "c", "a"]);
  });

  it("orders plans saved at the same time by name", () => {
    const rows = planRows([fight("a", "Zeta"), fight("b", "Alpha")]);

    expect(rows.map((r) => r.name)).toEqual(["Alpha", "Zeta"]);
  });

  it("counts a save within a minute of making the plan as the making of it", () => {
    const [same, later] = planRows([
      fight("a", "A", "2026-01-01T10:00:00Z", "2026-01-01T10:00:30Z"),
      fight("b", "B", "2026-01-01T10:00:00Z", "2026-01-01T10:05:00Z"),
    ]).sort((x, y) => x.id.localeCompare(y.id));

    expect(same.updated).toBeNull();
    expect(later.updated).toEqual(new Date("2026-01-01T10:05:00Z"));
  });

  it("takes dates that cannot be read as missing, and leaves out plans without an id", () => {
    const rows = planRows([fight("a", " Plan ", "nonsense"), fight("", "Lost"), null]);

    expect(rows).toEqual([{ id: "a", name: "Plan", created: null, updated: null, owner: null }]);
    expect(lastChange(rows[0])).toBe(0);
  });

  it("names the owner of a plan shared with the user, and nobody for the user's own", () => {
    const rows = planRows([
      { ...fight("a", "Mine"), owner: null },
      { ...fight("b", "Shared"), owner: "Alice" },
      fight("c", "Mine too"),
    ]);

    expect(rows.map((r) => [r.id, r.owner])).toEqual([["a", null], ["c", null], ["b", "Alice"]]);
  });

  it("lists nothing without plans", () => {
    expect(planRows(null)).toEqual([]);
  });
});

describe("filterPlans", () => {
  const rows = planRows([fight("a", "Ifrit Extreme prog"), fight("b", "Titan Savage"), fight("c", "ifrit clean")]);

  it("keeps the plans with every word, ignoring case and order", () => {
    expect(filterPlans(rows, "IFRIT").map((r) => r.id).sort()).toEqual(["a", "c"]);
    expect(filterPlans(rows, "prog ifrit").map((r) => r.id)).toEqual(["a"]);
  });

  it("finds the plans of an owner too, with words of the name beside", () => {
    const shared = planRows([fight("a", "Ifrit"), { ...fight("b", "Ifrit week 2"), owner: "Alice" }, { ...fight("c", "Titan"), owner: "Alice" }]);
    expect(filterPlans(shared, "alice").map((r) => r.id).sort()).toEqual(["b", "c"]);
    expect(filterPlans(shared, "ifrit alice").map((r) => r.id)).toEqual(["b"]);
  });

  it("keeps every plan without a query", () => {
    expect(filterPlans(rows, "  ")).toBe(rows);
  });
});

describe("isPlainClick", () => {
  const click = { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };

  it("is a left click without keys", () => {
    expect(isPlainClick(click)).toBe(true);
  });

  it("leaves clicks for a new tab or window to the browser", () => {
    expect(isPlainClick({ ...click, button: 1 })).toBe(false);
    expect(isPlainClick({ ...click, ctrlKey: true })).toBe(false);
    expect(isPlainClick({ ...click, metaKey: true })).toBe(false);
    expect(isPlainClick({ ...click, shiftKey: true })).toBe(false);
  });
});

describe("deviceGroups", () => {
  const now = new Date(2026, 5, 20, 12);
  const daysAgo = (days: number, hour = 9) => new Date(2026, 5, 20 - days, hour);
  const activity = (id: string, timestamp: Date, more: Partial<IRecentActivity> = {}): Partial<IRecentActivity> =>
    ({ id, name: "Plan " + id, url: "/" + id, timestamp, pinned: false, ...more });
  const keys = (activities: Partial<IRecentActivity>[], query = "") =>
    deviceGroups(activities, query, now).map((g) => [g.key, g.items.map((i) => i.id)]);

  it("lists the pinned plans first, then the others by when they were opened, the newest first", () => {
    expect(keys([
      activity("old", daysAgo(30)),
      activity("pinnedOld", daysAgo(40), { pinned: true }),
      activity("week", daysAgo(3)),
      activity("early", daysAgo(0, 8)),
      activity("late", daysAgo(0, 11)),
      activity("yesterday", daysAgo(1)),
      activity("pinnedNew", daysAgo(2), { pinned: true }),
    ])).toEqual([
      ["pinned", ["pinnedNew", "pinnedOld"]],
      ["today", ["late", "early"]],
      ["yesterday", ["yesterday"]],
      ["week", ["week"]],
      ["earlier", ["old"]],
    ]);
  });

  it("finds a plan by its name, its boss and a job of its party, and leaves out the groups with none", () => {
    const activities = [
      activity("a", daysAgo(0), { name: "Clean prog", pinned: true }),
      activity("b", daysAgo(0), { name: "new", summary: { boss: "Sugar Riot", attacks: 1 } }),
      activity("c", daysAgo(1), { summary: { jobs: ["WAR", "SGE"], attacks: 1 } }),
    ];

    expect(keys(activities, " PROG ")).toEqual([["pinned", ["a"]]]);
    expect(keys(activities, "sugar")).toEqual([["today", ["b"]]]);
    expect(keys(activities, "sge")).toEqual([["yesterday", ["c"]]]);
    expect(keys(activities, "nothing")).toEqual([]);
  });

  it("takes the words of the search in any order, as the saved plans' list does", () => {
    const activities = [
      activity("a", daysAgo(0), { name: "Ifrit prog", summary: { jobs: ["WAR"], attacks: 1 } }),
      activity("b", daysAgo(0), { name: "Ifrit clear" }),
    ];

    expect(keys(activities, "prog ifrit")).toEqual([["today", ["a"]]]);
    expect(keys(activities, "war ifrit")).toEqual([["today", ["a"]]]);
    expect(keys(activities, "ifrit titan")).toEqual([]);
  });

  it("has a first plan, for Enter: a pinned one before a newer one", () => {
    const groups = deviceGroups([activity("new", daysAgo(0)), activity("pinned", daysAgo(9), { pinned: true })], "", now);

    expect(firstOf(groups).id).toBe("pinned");
    expect(firstOf([])).toBeNull();
  });
});
