import { aoe, boss, damage, job, jobs, play, slots } from "../tests/testFunctions";
import { startOffsetConst } from "./Utils";
import { DamageType, IBossAbility } from "./Models";
import { packBossCasts } from "./PullAlignment";
import { Parser, reportStatsFilter } from "./Parser";
import { ReportFightsResponse } from "./FFLogs";
import { FFLOGS_JOBS } from "./FFLogsJobs";
import { ICollectorContext, PullUsesCollector } from "./FflogsCollectors/FFLogsCollectors";
import { IdGenerator } from "./Generators";
import { FFXIVJobRegistryService } from "../services/jobregistry-ffxiv.service";
import {
  DEATH_GROUP_GAP_MS,
  DEATH_MARK_PREFIX,
  deathGroups,
  parseReportStatsParams,
  PullDeath,
  PullSummary,
  reachedUse,
  readPullSummary,
  REPORT_STATS_MARK_PREFIX,
  reportStats,
  reportStatsMarkItems,
  reportStatsParams,
  signedSeconds,
  useStatsLevel,
} from "./ReportStats";

afterEach(() => {
  localStorage.clear();
});

const at = (seconds: number) => startOffsetConst + seconds * 1000;
const t = (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key);

const plan = () =>
  play(
    job("WAR"),
    job("WHM"),
    boss("9:00", "Raidwide", damage(10000), aoe),
    jobs.WAR("1:00", "Reprisal"),
    jobs.WAR("2:00", "Rampart"),
    jobs.WAR("6:00", "Holmgang"),
    jobs.WHM("1:30", "Temperance")
  );

const players = [
  { name: "Tank", job: "WAR" },
  { name: "Healer", job: "WHM" },
];

/** A pull of `seconds` with these casts and deaths. */
const pull = (
  fight: number,
  seconds: number,
  casts: PullSummary["casts"],
  deaths: PullDeath[] = [],
  who = players,
  kill = false
): PullSummary => ({ code: "abc", fight, name: "Boss", players: who, casts, kill, durationMs: seconds * 1000, deaths });

const cast = (player: string, ability: string, seconds: number) => ({
  player,
  job: player === "Tank" ? "WAR" : "WHM",
  ability,
  at: at(seconds),
});

describe("a pull reaching a planned use", () => {
  it("is one that lasted until the use and its on-time window", () => {
    expect(reachedUse({ durationMs: 63000 }, at(60), 3000)).toBe(true);
    expect(reachedUse({ durationMs: 62999 }, at(60), 3000)).toBe(false);
    expect(reachedUse({ durationMs: 180000 }, at(360), 3000)).toBe(false);
  });
});

describe("the statistics of the planned uses", () => {
  const nameOf = (p: ReturnType<typeof plan>, abilityId: string) => p.holders.abilities.get(abilityId).ability.name;

  it("leaves out the uses of a role slot, and says which slots there are", () => {
    const p = play(job("WAR"), job("Tank"), jobs.WAR("1:00", "Reprisal"), slots.Tank("2:00", "Reprisal"), slots.Tank("3:00", "Major cooldown"));
    const stats = reportStats(p.holders, [pull(1, 300, [cast("Tank", "Reprisal", 60)])], 3000);
    expect(stats.uses.map((u) => u.jobId)).toEqual(["WAR"]);
    expect(stats.slots).toEqual(["Tank"]);
    expect("slots" in reportStats(plan().holders, [pull(1, 300, [])], 3000)).toBe(false);
  });

  it("counts a use only in the pulls that reached it: a wipe before it says nothing of it", () => {
    const p = plan();
    // Holmgang is planned at 6:00: the pull that wiped at 3:00 never got there
    const stats = reportStats(
      p.holders,
      [pull(1, 180, [cast("Tank", "Reprisal", 60)]), pull(2, 420, [cast("Tank", "Reprisal", 60), cast("Tank", "Holmgang", 361)])],
      3000
    );
    const holmgang = stats.uses.find((u) => nameOf(p, u.abilityId) === "Holmgang");
    const reprisal = stats.uses.find((u) => nameOf(p, u.abilityId) === "Reprisal");

    expect([holmgang.reached, holmgang.onTime, holmgang.missed]).toEqual([1, 1, 0]);
    expect([reprisal.reached, reprisal.onTime]).toEqual([2, 2]);
    expect([stats.pulls, stats.kills]).toEqual([2, 0]);
  });

  it("counts a use a pull made just before its end: it got to it", () => {
    const p = plan();
    // Reprisal is planned at 1:00: the window after it ends at 1:03, after both pulls
    const stats = reportStats(p.holders, [pull(1, 62, [cast("Tank", "Reprisal", 61)]), pull(2, 62, [])], 3000);
    const reprisal = stats.uses.find((u) => nameOf(p, u.abilityId) === "Reprisal");

    expect([reprisal.reached, reprisal.onTime, reprisal.missed]).toEqual([1, 1, 0]);
  });

  it("finds the same use late in 2 of the 3 pulls that reached it, with the average offset", () => {
    const p = plan();
    const stats = reportStats(
      p.holders,
      [
        pull(1, 300, [cast("Tank", "Rampart", 126)]),
        pull(2, 300, [cast("Tank", "Rampart", 130)]),
        pull(3, 300, [cast("Tank", "Rampart", 121)], [], players, true),
        // wiped before 2:00
        pull(4, 100, []),
      ],
      3000
    );
    const rampart = stats.uses.find((u) => nameOf(p, u.abilityId) === "Rampart");

    expect([rampart.reached, rampart.late, rampart.onTime, rampart.early, rampart.missed]).toEqual([3, 2, 1, 0, 0]);
    expect(rampart.avgLateMs).toBe(8000);
    expect(rampart.avgOffsetMs).toBe(8000);
    expect(rampart.avgEarlyMs).toBeUndefined();
    expect(useStatsLevel(rampart)).toBe("most");
    expect(stats.kills).toBe(1);
  });

  it("averages the late and the early ones apart and together, signed", () => {
    const p = plan();
    const stats = reportStats(
      p.holders,
      [
        pull(1, 300, [cast("Tank", "Rampart", 130)]),
        pull(2, 300, [cast("Tank", "Rampart", 116)]),
        pull(3, 300, []),
        pull(4, 300, [cast("Tank", "Rampart", 120)]),
        pull(5, 300, [cast("Tank", "Rampart", 121)]),
      ],
      3000
    );
    const rampart = stats.uses.find((u) => nameOf(p, u.abilityId) === "Rampart");

    expect([rampart.late, rampart.early, rampart.missed, rampart.onTime]).toEqual([1, 1, 1, 2]);
    expect([rampart.avgLateMs, rampart.avgEarlyMs, rampart.avgOffsetMs]).toEqual([10000, -4000, 3000]);
    // 3 of 5 not on time: more than half
    expect(useStatsLevel(rampart)).toBe("most");
    expect(useStatsLevel({ reached: 4, late: 2, early: 0, missed: 0 })).toBe("some");
  });

  it("does not count a pull without a player of the use's job", () => {
    const p = plan();
    const stats = reportStats(
      p.holders,
      [
        pull(1, 300, [cast("Healer", "Temperance", 90)]),
        // no white mage this time: the healer is a scholar
        pull(2, 300, [], [], [{ name: "Tank", job: "WAR" }, { name: "Other", job: "SCH" }]),
      ],
      3000
    );
    const temperance = stats.uses.find((u) => nameOf(p, u.abilityId) === "Temperance");

    expect([temperance.reached, temperance.onTime, temperance.missed]).toEqual([1, 1, 0]);
    expect(useStatsLevel(temperance)).toBe("none");
  });

  it("does not change the plan", () => {
    const p = plan();
    const before = p.holders.itemUsages.getAll().map((u) => [u.id, u.startAsNumber]);
    reportStats(p.holders, [pull(1, 300, [cast("Tank", "Rampart", 140)])], 3000);
    expect(p.holders.itemUsages.getAll().map((u) => [u.id, u.startAsNumber])).toEqual(before);
  });
});

describe("the statistics of pulls that follow the boss's timeline", () => {
  /** The boss's casts of the plan, one every 20 s to 6:40. */
  const bossSeconds = Array.from({ length: 20 }, (_, i) => 20 + i * 20);
  const withCasts = () => {
    const p = plan();
    for (const s of bossSeconds) {
      const offset = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
      p.controller.attacks.addBossAttack("", { name: "Cast " + s, offset, type: DamageType.Magical, fflogsAttackSource: "cast" } as IBossAbility);
    }
    return p;
  };
  /** The pull with everything of it from 1:50 on, the boss's casts too, moved by `shift` seconds. */
  const shifted = (p: PullSummary, shift: number): PullSummary => {
    const move = (time: number) => (time < at(110) ? time : time + shift * 1000);
    return {
      ...p,
      casts: p.casts.map((c) => ({ ...c, at: move(c.at) })),
      deaths: p.deaths.map((d) => ({ ...d, at: move(d.at) })),
      durationMs: move(startOffsetConst + p.durationMs) - startOffsetConst,
      bossCasts: packBossCasts(
        bossSeconds
          .filter((s) => s * 1000 < p.durationMs)
          .map((s) => ({ name: "Cast " + s, ms: move(at(s)) - startOffsetConst }))
      ),
    };
  };
  const pulls = [
    pull(1, 300, [cast("Tank", "Reprisal", 60), cast("Tank", "Rampart", 126)], [{ player: "Healer", job: "WHM", at: at(250), ability: "Flare" }]),
    pull(2, 420, [cast("Tank", "Reprisal", 61), cast("Tank", "Rampart", 121), cast("Tank", "Holmgang", 355)], [
      { player: "Tank", job: "WAR", at: at(252), ability: "Flare" },
    ]),
  ];
  const moved = [shifted(pulls[0], -15), shifted(pulls[1], 12)];

  it("are the same for shifted pulls as for the same pulls unshifted", () => {
    const p = withCasts();
    const stats = reportStats(p.holders, moved, 3000);

    expect(stats).toEqual(reportStats(p.holders, pulls.map((x) => shifted(x, 0)), 3000));
    expect(stats.aligned).toBe(2);
    const rampart = stats.uses.find((u) => p.holders.abilities.get(u.abilityId).ability.name === "Rampart");
    expect([rampart.reached, rampart.late, rampart.onTime, rampart.avgLateMs]).toEqual([2, 1, 1, 6000]);
  });

  it("group the deaths to one attack at the plan's time", () => {
    const p = withCasts();
    expect(reportStats(p.holders, moved, 3000).deaths.map((g) => [g.ability, g.at, g.spreadMs, g.deaths, g.pulls])).toEqual([
      ["Flare", at(250), 2000, 2, 2],
    ]);
    // by the clock they are 29 s apart; the deaths read from the log are not changed
    expect(reportStats(p.holders, moved, 3000, false).deaths.map((g) => g.at)).toEqual([at(235), at(264)]);
    expect(moved.map((x) => x.deaths[0].at)).toEqual([at(235), at(264)]);
  });

  it("take the first death of a pull by the log, also where the pull falls behind", () => {
    const p = withCasts();
    // the pull falls 20 s behind at 2:00 of it: 1:52 stays, 2:05 is 1:45 on the plan's timeline
    const behind = shifted(pull(1, 300, []), 20);
    behind.deaths = [
      { player: "Tank", job: "WAR", at: at(112), ability: "Holy" },
      { player: "Healer", job: "WHM", at: at(125), ability: "Flare" },
    ];
    const { deaths } = reportStats(p.holders, [behind], 3000);
    expect(deaths.map((g) => [g.ability, g.at, g.firstDeaths])).toEqual([
      ["Flare", at(105), 0],
      ["Holy", at(112), 1],
    ]);
  });

  it("do not count a pull for a use it skipped", () => {
    const p = withCasts();
    // from 1:20 the pull runs 30 s ahead: Temperance at 1:30 has no counterpart in it
    const skipping: PullSummary = {
      ...pull(1, 300, []),
      bossCasts: packBossCasts(
        bossSeconds.filter((s) => s <= 60 || s >= 100).map((s) => ({ name: "Cast " + s, ms: (s <= 60 ? s : s - 30) * 1000 }))
      ),
    };
    const temperance = (align: boolean) =>
      reportStats(p.holders, [skipping, pulls[1]], 3000, align).uses.find(
        (u) => p.holders.abilities.get(u.abilityId).ability.name === "Temperance"
      );
    expect([temperance(true).reached, temperance(true).missed]).toEqual([1, 1]);
    expect([temperance(false).reached, temperance(false).missed]).toEqual([2, 2]);
  });

  it("count the pulls that were aligned, and compare the others by the clock", () => {
    const p = withCasts();
    const stats = reportStats(p.holders, [moved[0], pulls[1]], 3000);
    expect([stats.pulls, stats.aligned]).toEqual([2, 1]);
  });

  it("go by the clock with aligning off, whatever was read of the boss", () => {
    const p = withCasts();
    const without = moved.map(({ bossCasts: _, ...rest }) => rest);
    const stats = reportStats(p.holders, moved, 3000, false);
    expect(stats).toEqual(reportStats(p.holders, without, 3000, false));
    expect(stats.aligned).toBeUndefined();
  });
});

describe("the deaths of the pulls", () => {
  const death = (player: string, job: string, seconds: number, ability?: string): PullDeath => ({
    player,
    job,
    at: at(seconds),
    ...(ability ? { ability } : {}),
  });

  it("groups the deaths to the same attack at about the same time across pulls, most deaths first", () => {
    const groups = deathGroups([
      { deaths: [death("Healer", "WHM", 252, "Flare"), death("Mage", "BLM", 253, "Flare")] },
      { deaths: [death("Healer", "WHM", 254, "Flare"), death("Tank", "PLD", 100, "Buster")] },
      { deaths: [death("Dancer", "DNC", 250, "Flare")] },
    ]);

    expect(groups.map((g) => [g.ability, g.at, g.spreadMs, g.deaths, g.pulls])).toEqual([
      ["Flare", at(250), 4000, 4, 3],
      ["Buster", at(100), 0, 1, 1],
    ]);
    expect(groups[0].jobs).toEqual([
      { job: "WHM", count: 2 },
      { job: "BLM", count: 1 },
      { job: "DNC", count: 1 },
    ]);
    expect(groups[0].players[0]).toEqual({ name: "Healer", job: "WHM", count: 2 });
  });

  it("starts a new group when a death is more than 5 s after the one before it", () => {
    const groups = deathGroups([
      { deaths: [death("A", "WHM", 100, "Flare"), death("B", "BLM", 100 + DEATH_GROUP_GAP_MS / 1000, "Flare")] },
      { deaths: [death("C", "DNC", 111, "Flare")] },
    ]);

    // 100 and 105 are one group (5 s apart), 111 is 6 s after 105
    expect(groups.map((g) => [g.at, g.deaths])).toEqual([
      [at(100), 2],
      [at(111), 1],
    ]);
  });

  it("keeps the deaths of another attack at the same time apart", () => {
    const groups = deathGroups([{ deaths: [death("A", "WHM", 100, "Flare"), death("B", "BLM", 101, "Holy")] }]);
    expect(groups.map((g) => g.ability)).toEqual(["Flare", "Holy"]);
  });

  it("groups the deaths FFLogs names no attack for by time as well", () => {
    const groups = deathGroups([
      { deaths: [death("A", "WHM", 100), death("B", "BLM", 300)] },
      { deaths: [death("C", "DNC", 102)] },
    ]);

    expect(groups.map((g) => [g.ability, g.at, g.deaths])).toEqual([
      [undefined, at(100), 2],
      [undefined, at(300), 1],
    ]);
  });

  it("counts the first death of each pull, every one of them when several die at once", () => {
    const groups = deathGroups([
      { deaths: [death("A", "WHM", 100, "Flare"), death("B", "BLM", 200, "Holy")] },
      { deaths: [death("C", "DNC", 199, "Holy"), death("D", "SCH", 199, "Holy")] },
    ]);
    const holy = groups.find((g) => g.ability === "Holy");
    const flare = groups.find((g) => g.ability === "Flare");

    expect([holy.deaths, holy.firstDeaths]).toEqual([3, 2]);
    expect(flare.firstDeaths).toBe(1);
  });

  it("is empty without deaths", () => {
    expect(deathGroups([{ deaths: [] }])).toEqual([]);
  });
});

describe("the marks of the statistics", () => {
  it("marks each use some pull reached by how often it was not on time, and each death group on the boss row", () => {
    const p = plan();
    const stats = reportStats(
      p.holders,
      [
        pull(1, 300, [cast("Tank", "Reprisal", 60), cast("Tank", "Rampart", 140)], [{ player: "Healer", job: "WHM", at: at(250), ability: "Flare" }]),
        pull(2, 300, [cast("Tank", "Reprisal", 61), cast("Tank", "Rampart", 120)]),
      ],
      3000
    );
    const { uses, deaths } = reportStatsMarkItems(p.holders, stats, t);
    const usage = (name: string) => p.holders.itemUsages.getAll().find((u) => u.ability.ability.name === name);

    // Holmgang (6:00) no pull reached: no mark; Temperance's healer is matched, on time in neither
    expect(uses.map((i) => [i.id, i.className, new Date(i.start).valueOf()])).toEqual([
      [REPORT_STATS_MARK_PREFIX + usage("Reprisal").id, "statsMark none", at(60)],
      [REPORT_STATS_MARK_PREFIX + usage("Temperance").id, "statsMark most", at(90)],
      [REPORT_STATS_MARK_PREFIX + usage("Rampart").id, "statsMark some", at(120)],
    ]);
    expect(uses.every((i) => i.type === "background")).toBe(true);
    expect(uses[2].group).toBe(usage("Rampart").ability.id);
    expect(uses[2].content).toContain(`data-pull-use="${usage("Rampart").id}"`);
    expect(uses[2].content).toContain("reportStats.mark.late");
    expect(uses[2].content).toContain("&quot;offset&quot;:&quot;+20&quot;");

    expect(deaths.map((i) => [i.id, i.group, i.type, new Date(i.start).valueOf()])).toEqual([
      [DEATH_MARK_PREFIX + 0, "boss", "background", at(250)],
    ]);
    expect(deaths[0].content).toContain("Flare");
    expect(deaths[0].content).toContain("WHM");
  });

  it("escapes what it writes into the marks", () => {
    const p = plan();
    const stats = reportStats(
      p.holders,
      [pull(1, 300, [cast("Tank", "Reprisal", 60)], [{ player: "x", job: "WHM", at: at(20), ability: '"><img src=x onerror=alert(1)>' }])],
      3000
    );
    const { uses, deaths } = reportStatsMarkItems(p.holders, stats, () => '"><img src=x onerror=alert(1)>');
    expect([...uses, ...deaths].every((i) => !String(i.content).includes("<img"))).toBe(true);
  });
});

describe("View → Report statistics on the timeline", () => {
  const setup = () => {
    const p = plan();
    const controller = p.controller;
    const presenter = (controller as unknown as { presenterManager: import("./PresentationManager").PresenterManager }).presenterManager;
    controller.view.applyView(presenter.view);
    const input = {
      code: "abc",
      pulls: [pull(1, 300, [cast("Tank", "Reprisal", 65)], [{ player: "Healer", job: "WHM", at: at(250), ability: "Flare" }])],
      onTimeMs: 3000,
      translate: t,
    };
    const marks = () => [p.holders.reportStatsMarks.count, p.holders.deathMarks.count];
    const setView = (on: boolean) => {
      presenter.view = { ...presenter.view, reportStats: on };
      controller.view.applyView(presenter.view);
    };
    return { p, controller, input, marks, setView };
  };

  // off draws what the timeline drew before the option existed
  it("draws nothing with the option off, even with statistics open", () => {
    const { controller, input, marks } = setup();
    controller.overlays.setReportStats(input);
    expect(controller.overlays.reportStatsResult?.uses.length).toBeGreaterThan(0);
    expect(marks()).toEqual([0, 0]);
  });

  it("draws the marks with the option on, and none once the statistics are closed or the plan is reset", () => {
    const { controller, input, marks, setView } = setup();
    controller.overlays.setReportStats(input);
    setView(true);
    // Reprisal, Rampart, Temperance reached; one death group
    expect(marks()).toEqual([3, 1]);

    setView(false);
    expect(marks()).toEqual([0, 0]);

    setView(true);
    controller.overlays.setReportStats(undefined);
    expect(marks()).toEqual([0, 0]);
    expect(controller.overlays.statsReport).toBeUndefined();

    controller.overlays.setReportStats(input);
    controller.overlays.reset();
    expect(marks()).toEqual([0, 0]);
    expect(controller.overlays.statsReport).toBeUndefined();
  });

  it("works the statistics out again after a change of the plan", () => {
    const { p, controller, input, marks, setView } = setup();
    controller.overlays.setReportStats(input);
    setView(true);
    const reprisal = p.holders.itemUsages.getAll().find((u) => u.ability.ability.name === "Reprisal");
    p.holders.itemUsages.remove([reprisal.id]);

    controller.overlays.computeReportStats();
    expect(controller.overlays.reportStatsResult.uses.some((u) => u.usageId === reprisal.id)).toBe(false);
    expect(marks()).toEqual([2, 1]);
  });

  it("draws nothing with the option on and no statistics", () => {
    const { marks, setView } = setup();
    setView(true);
    expect(marks()).toEqual([0, 0]);
  });
});

describe("the pulls of a table's link", () => {
  it("are the report and the pulls", () => {
    expect(reportStatsParams({ code: "aBcD1234", fights: [3, 4, 6] })).toEqual({ report: "aBcD1234", pulls: "3,4,6" });
    expect(parseReportStatsParams("aBcD1234", "3,4,6")).toEqual({ code: "aBcD1234", fights: [3, 4, 6] });
    expect(parseReportStatsParams("aBcD1234", "3,3,0")).toEqual({ code: "aBcD1234", fights: [3] });
  });

  it("are none for a broken link", () => {
    expect(parseReportStatsParams(null, "3")).toBeUndefined();
    expect(parseReportStatsParams("aBcD1234", "")).toBeUndefined();
    expect(parseReportStatsParams("a/b", "3")).toBeUndefined();
    expect(parseReportStatsParams("aBcD1234", "3,x")).toBeUndefined();
    expect(parseReportStatsParams("aBcD1234", "0")).toBeUndefined();
  });

  it("writes an offset in whole seconds with its sign", () => {
    expect([signedSeconds(4400), signedSeconds(-3000), signedSeconds(200)]).toEqual(["+4", "\u22123", "0"]);
  });
});

describe("reading a pull for the statistics", () => {
  const report = {
    fights: [
      { id: 1, start_time: 1000, end_time: 61000, kill: false },
      { id: 2, start_time: 70000, end_time: 100000, kill: true },
    ],
    friendlies: [
      { id: 10, guid: 100, name: "Tank Player", type: "Warrior", fights: [{ id: 1 }, { id: 2 }] },
      { id: 11, guid: 101, name: "Heal Player", type: "WhiteMage", fights: [{ id: 1 }] },
      { id: 12, guid: 102, name: "Other Healer", type: "Scholar", fights: [{ id: 2 }] },
    ],
    friendlyPets: [{ id: 20, guid: 200, petOwner: 12 }],
    enemies: [
      { id: 50, guid: 500, fights: [{ id: 1 }, { id: 2 }] },
      { id: 51, guid: 501, fights: [{ id: 2 }] },
      { id: 52, guid: 502, fights: [{ id: 3 }] },
    ],
  } as unknown as ReportFightsResponse;
  const registry = new FFXIVJobRegistryService();

  it("reads the casts, how long the pull lasted and who died to what", () => {
    const parser = new Parser(1, report);
    parser.setEvents([
      { type: "cast", timestamp: 11000, sourceID: 10, targetID: 10, sourceIsFriendly: true, ability: { guid: 7531, name: "Rampart" } },
      { type: "death", timestamp: 41000, sourceID: -1, targetID: 11, killingAbility: { guid: 900, name: "Flare" } },
      { type: "death", timestamp: 42000, sourceID: -1, targetID: 10 },
      // an enemy dying is no player's death
      { type: "death", timestamp: 43000, sourceID: -1, targetID: 50 },
      { type: "cast", timestamp: 21234, sourceID: 50, targetID: 10, sourceIsFriendly: false, ability: { guid: 900, name: "Flare", type: 1024 } },
    ] as any);

    const summary = readPullSummary(parser, registry, {} as any, "abc", 1);

    expect([summary.fight, summary.kill, summary.durationMs, summary.code]).toEqual([1, false, 60000, "abc"]);
    expect(summary.casts).toEqual([{ player: "Tank Player", job: "WAR", ability: "Rampart", at: at(10) }]);
    expect(summary.bossCasts).toEqual({ names: ["Flare"], casts: [[0, 20000]] });
    expect(summary.deaths).toEqual([
      { player: "Heal Player", job: "WHM", at: at(40), ability: "Flare" },
      { player: "Tank Player", job: "WAR", at: at(41) },
    ]);
  });

  it("asks for the party's casts and statuses of every pull chosen, the enemies' casts, and the deaths, but not the enemies' hits", () => {
    const filter = reportStatsFilter(registry, report, [1, 2]);
    const single = new Parser(1, report).createFilter(registry, false);

    // the players and pets of both pulls
    expect(filter).toContain("source.id in (100,101,102,200)");
    // Rampart (WAR), Temperance (WHM), Expedient (SCH)
    expect(filter).toMatch(/ability\.id in \([^)]*\b7531\b/);
    expect(filter).toMatch(/ability\.id in \([^)]*\b16536\b/);
    expect(filter).toMatch(/ability\.id in \([^)]*\b25868\b/);
    expect(filter).toContain("type in ('applybuff','removebuff')");
    expect(filter).toContain("type in ('death')");
    // the enemies of the two pulls, not the one of another pull of the report
    expect(filter).toContain("type in ('cast') and source.id in (500,501)");
    expect(filter).not.toMatch(/'damage'\) and source\.id in \(500/);
    // the import's filter is as it was: with the enemies' casts and hits
    expect(single).toContain("type in ('cast', 'damage') and source.id in (500,501,502)");
  });

  /*
   * The statistics leave out the enemies' hits, which the import's filter asks for. No ability of
   * any job is found by the enemies' events: the casts found are the same with them and without.
   */
  it("finds the same uses without the enemies' events as with them, for every job", () => {
    for (const [type, { jobName }] of Object.entries(FFLOGS_JOBS)) {
      const job = registry.getJob(jobName);
      const one = {
        fights: [{ id: 1, start_time: 0, end_time: 600000 }],
        friendlies: [{ id: 10, guid: 100, name: "Player", type, fights: [{ id: 1 }] }],
        friendlyPets: [{ id: 20, guid: 200, petOwner: 10 }],
        enemies: [{ id: 50, guid: 500 }],
      } as unknown as ReportFightsResponse;
      const party: any[] = [];
      const enemies: any[] = [];
      let time = 0;
      for (const ability of Object.values(job.abilities)) {
        const deps = ability.detectStrategy.deps;
        const as = (sourceID: number, friendly: boolean, type: string, guid: number) => ({
          type,
          timestamp: (time += 1000),
          sourceID,
          targetID: sourceID,
          sourceIsFriendly: friendly,
          ability: { guid: +guid, name: ability.name },
        });
        for (const id of deps.abilities) {
          party.push(as(10, true, "cast", id));
          // the same ability cast by an enemy, and an enemy hit with it
          enemies.push(as(50, false, "cast", id), as(50, false, "damage", id));
        }
        for (const id of deps.buffs) {
          party.push(as(10, true, "applybuff", id), as(10, true, "removebuff", id));
        }
      }
      const casts = (events: any[]) => {
        const parser = new Parser(1, one);
        parser.setEvents([...events].sort((a, b) => a.timestamp - b.timestamp));
        const context: ICollectorContext = { parser, jobRegistry: registry, commands: [], settings: {} as any, idgen: new IdGenerator() };
        const collector = new PullUsesCollector(context);
        parser.processCollectors([collector]);
        return collector.casts;
      };

      const slim = casts(party);
      expect({ job: jobName, casts: casts([...party, ...enemies]) }).toEqual({ job: jobName, casts: slim });
      expect({ job: jobName, found: slim.length > 0 }).toEqual({ job: jobName, found: true });
    }
  });
});
