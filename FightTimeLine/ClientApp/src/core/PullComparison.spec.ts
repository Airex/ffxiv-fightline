import { aoe, boss, damage, job, jobs, play } from "../tests/testFunctions";
import { startOffsetConst } from "./Utils";
import {
  comparePull,
  countStatuses,
  matchPlayers,
  onTimeWindowMs,
  pairUses,
  parsePullParam,
  PullData,
  pullMarkItems,
  pullParam,
  statusOf,
  statusText,
} from "./PullComparison";

afterEach(() => {
  localStorage.clear();
});

const at = (seconds: number) => startOffsetConst + seconds * 1000;
const t = (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key);

describe("matching the players of a pull", () => {
  it("matches the same job and name first, whatever the case", () => {
    const m = matchPlayers(
      [
        { id: "a", job: "WAR", name: "Mira Tank" },
        { id: "b", job: "WAR", name: "Other Tank" },
      ],
      [
        { name: "other tank", job: "WAR" },
        { name: "Mira Tank", job: "WAR" },
      ]
    );
    expect([...m]).toEqual([
      ["a", "Mira Tank"],
      ["b", "other tank"],
    ]);
  });

  it("matches a job left once on both sides, whatever the name", () => {
    const m = matchPlayers([{ id: "a", job: "WHM" }, { id: "b", job: "SCH", name: "Plan Name" }], [
      { name: "Healer One", job: "WHM" },
      { name: "Healer Two", job: "SCH" },
    ]);
    expect([...m]).toEqual([
      ["a", "Healer One"],
      ["b", "Healer Two"],
    ]);
  });

  it("does not guess between two players of the same job", () => {
    const m = matchPlayers([{ id: "a", job: "DRG" }, { id: "b", job: "DRG" }], [
      { name: "One", job: "DRG" },
      { name: "Two", job: "DRG" },
    ]);
    expect(m.size).toBe(0);
  });
});

describe("pairing planned uses with the pull's", () => {
  it("pairs the closest first, within the gap, and leaves the rest missed or extra", () => {
    // planned 60 and 180; the pull used it at 70, 130 and 400
    const r = pairUses([at(60), at(180)], [at(70), at(130), at(400)], 60000);
    expect(r.pairs).toEqual([
      [0, 0],
      [1, 1],
    ]);
    expect(r.missed).toEqual([]);
    expect(r.extra).toEqual([2]);
  });

  it("leaves a use further away than the gap unpaired", () => {
    const r = pairUses([at(60)], [at(200)], 45000);
    expect(r.pairs).toEqual([]);
    expect(r.missed).toEqual([0]);
    expect(r.extra).toEqual([0]);
  });
});

describe("the status of a use", () => {
  it("is on time within the window either way, late after it and early before it", () => {
    expect(statusOf(3000, 3000)).toBe("onTime");
    expect(statusOf(-3000, 3000)).toBe("onTime");
    expect(statusOf(3001, 3000)).toBe("late");
    expect(statusOf(-6000, 3000)).toBe("early");
  });

  it("says by how many whole seconds", () => {
    expect(statusText("late", 6400, t)).toBe('pullComparison.status.late {"seconds":6}');
    expect(statusText("early", -4000, t)).toBe('pullComparison.status.early {"seconds":4}');
  });

  it("has a window of 3 s at first, kept to 0..30 s", () => {
    expect(onTimeWindowMs(undefined)).toBe(3000);
    expect(onTimeWindowMs(5)).toBe(5000);
    expect(onTimeWindowMs(-2)).toBe(0);
    expect(onTimeWindowMs(90)).toBe(30000);
    expect(onTimeWindowMs(Number.NaN)).toBe(3000);
  });
});

describe("the pull of a table's link", () => {
  it("is the report's code and the fight", () => {
    expect(pullParam({ code: "aBcD1234", fight: 7 })).toBe("aBcD1234:7");
    expect(parsePullParam("aBcD1234:7")).toEqual({ code: "aBcD1234", fight: 7 });
  });

  it("is none for a broken link", () => {
    expect(parsePullParam(null)).toBeUndefined();
    expect(parsePullParam("aBcD1234")).toBeUndefined();
    expect(parsePullParam("a/b:7")).toBeUndefined();
  });
});

describe("comparing a pull with the plan", () => {
  const plan = () =>
    play(
      job("WAR"),
      job("WHM"),
      boss("5:00", "Raidwide", damage(10000), aoe),
      jobs.WAR("1:00", "Reprisal"),
      jobs.WAR("2:00", "Rampart"),
      jobs.WAR("4:00", "Rampart"),
      jobs.WHM("1:30", "Temperance")
    );
  const pull = (casts: PullData["casts"], players = [{ name: "Tank", job: "WAR" }, { name: "Healer", job: "WHM" }]): PullData => ({
    code: "abc",
    fight: 3,
    name: "Fight",
    players,
    casts,
  });

  it("finds each planned use on time, late, early or missed, and the uses not in the plan", () => {
    const p = plan();
    const result = comparePull(
      p.holders,
      pull([
        { player: "Tank", job: "WAR", ability: "Reprisal", at: at(62) },
        { player: "Tank", job: "WAR", ability: "Rampart", at: at(128) },
        { player: "Healer", job: "WHM", ability: "Temperance", at: at(84) },
        { player: "Healer", job: "WHM", ability: "Temperance", at: at(250) },
      ]),
      3000
    );
    const name = (id: string) => p.holders.abilities.get(id).ability.name;

    expect(result.planned.map((r) => [name(r.abilityId), r.status, r.delta / 1000])).toEqual([
      ["Reprisal", "onTime", 2],
      ["Temperance", "early", -6],
      ["Rampart", "late", 8],
      ["Rampart", "missed", 0],
    ]);
    expect(result.extra.map((e) => [name(e.abilityId), e.at])).toEqual([["Temperance", at(250)]]);
    expect(countStatuses(result)).toEqual({ onTime: 1, early: 1, late: 1, missed: 1, extra: 1 });
  });

  it("leaves out the jobs and players it cannot match, and says which", () => {
    const p = plan();
    const result = comparePull(
      p.holders,
      pull([{ player: "Someone", job: "SCH", ability: "Expedient", at: at(10) }], [
        { name: "Tank", job: "WAR" },
        { name: "Someone", job: "SCH" },
      ]),
      3000
    );
    expect(result.unmatchedJobs).toEqual(["WHM"]);
    expect(result.unmatchedPlayers).toEqual(["Someone"]);
    expect(result.planned.every((r) => r.jobId === "WAR")).toBe(true);
    expect(result.planned.every((r) => r.status === "missed")).toBe(true);
    expect(result.extra).toEqual([]);
  });

  it("does not change the plan", () => {
    const p = plan();
    const before = p.holders.itemUsages.getAll().map((u) => [u.id, u.startAsNumber]);
    comparePull(p.holders, pull([{ player: "Tank", job: "WAR", ability: "Reprisal", at: at(70) }]), 3000);
    expect(p.holders.itemUsages.getAll().map((u) => [u.id, u.startAsNumber])).toEqual(before);
  });
});

describe("the marks of a comparison", () => {
  it("marks each planned use at the pull's time, a missed one at the plan's, and the extra uses", () => {
    const p = play(job("WAR"), boss("5:00", "Raidwide", damage(10000), aoe), jobs.WAR("1:00", "Reprisal"), jobs.WAR("3:00", "Rampart"));
    const result = comparePull(
      p.holders,
      {
        code: "abc",
        fight: 3,
        name: "Fight",
        players: [{ name: "Tank", job: "WAR" }],
        casts: [
          { player: "Tank", job: "WAR", ability: "Reprisal", at: at(66) },
          { player: "Tank", job: "WAR", ability: "Provoke", at: at(20) },
        ],
      },
      3000
    );
    const items = pullMarkItems(p.holders, result, t);
    const reprisal = p.holders.itemUsages.getAll().find((u) => u.ability.ability.name === "Reprisal");

    expect(items.map((i) => [i.className, new Date(i.start).valueOf()])).toEqual([
      ["pullMark late", at(66)],
      ["pullMark missed", at(180)],
      ["pullMark extra", at(20)],
    ]);
    expect(items.every((i) => i.type === "background" && String(i.id).startsWith("pullmark_"))).toBe(true);
    expect(items[0].group).toBe(reprisal.ability.id);
    expect(items[0].content).toContain(`data-pull-use="${reprisal.id}"`);
    expect(items[0].content).toContain("pullComparison.status.late");
    // an extra use has no planned use to select
    expect(items[2].content).not.toContain("data-pull-use");
  });

  it("escapes what it writes into the mark", () => {
    const p = play(job("WAR"), boss("5:00", "Raidwide", damage(10000), aoe), jobs.WAR("1:00", "Reprisal"));
    const result = comparePull(
      p.holders,
      { code: "abc", fight: 3, name: "x", players: [{ name: "Tank", job: "WAR" }], casts: [] },
      3000
    );
    const [item] = pullMarkItems(p.holders, result, () => '"><img src=x onerror=alert(1)>');
    expect(item.content).not.toContain("<img");
  });
});

describe("View → Pull comparison on the timeline", () => {
  const setup = () => {
    const p = play(job("WAR"), boss("5:00", "Raidwide", damage(10000), aoe), jobs.WAR("1:00", "Reprisal"));
    const controller = p.controller;
    const presenter = (controller as unknown as { presenterManager: import("./PresentationManager").PresenterManager }).presenterManager;
    controller.view.applyView(presenter.view);
    const pull: PullData = {
      code: "abc",
      fight: 3,
      name: "Fight",
      players: [{ name: "Tank", job: "WAR" }],
      casts: [{ player: "Tank", job: "WAR", ability: "Reprisal", at: at(65) }],
    };
    const marks = () => p.holders.pullMarks.count;
    const setView = (on: boolean) => {
      presenter.view = { ...presenter.view, pullComparison: on };
      controller.view.applyView(presenter.view);
    };
    return { controller, presenter, pull, marks, setView };
  };

  // off draws what the timeline drew before the option existed
  it("draws nothing with the option off, even with a pull compared", () => {
    const { controller, pull, marks } = setup();
    controller.overlays.setPullComparison({ pull, onTimeMs: 3000, translate: t });
    expect(controller.overlays.pullResult?.planned).toHaveLength(1);
    expect(marks()).toBe(0);
  });

  it("draws the marks with the option on, and none once the comparison is closed", () => {
    const { controller, pull, marks, setView } = setup();
    controller.overlays.setPullComparison({ pull, onTimeMs: 3000, translate: t });
    setView(true);
    expect(marks()).toBe(1);

    setView(false);
    expect(marks()).toBe(0);

    setView(true);
    controller.overlays.setPullComparison(undefined);
    expect(marks()).toBe(0);
    expect(controller.overlays.comparedPull).toBeUndefined();
  });

  it("draws nothing with the option on and no pull", () => {
    const { marks, setView } = setup();
    setView(true);
    expect(marks()).toBe(0);
  });
});
