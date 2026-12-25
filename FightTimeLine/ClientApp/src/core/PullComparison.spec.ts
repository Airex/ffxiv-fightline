import { addCheckpoint, aoe, boss, damage, job, jobs, placeUse, play, slots } from "../tests/testFunctions";
import { startOffsetConst, Utils } from "./Utils";
import { DamageType, IBossAbility } from "./Models";
import { packBossCasts } from "./PullAlignment";
import { reportStats } from "./ReportStats";
import fixture from "./PullAlignment.fixture.json";
import { BossAttackEvents } from "./BossAttackImport";
import { Parser } from "./Parser";
import { ReportFightsResponse } from "./FFLogs";
import { FFXIVJobRegistryService } from "../services/jobregistry-ffxiv.service";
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
  readPull,
  shiftText,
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
    expect(countStatuses(result)).toEqual({ onTime: 1, early: 1, late: 1, missed: 1, notReached: 0, extra: 1 });
  });

  it("does not compare a role slot, and says which there are", () => {
    const p = play(job("WAR"), job("Tank"), slots.Tank("1:00", "Reprisal"), slots.Tank("2:00", "Major cooldown"), jobs.WAR("1:00", "Rampart"));
    const casts = [
      { player: "Tank", job: "WAR", ability: "Rampart", at: at(60) },
      { player: "Second", job: "PLD", ability: "Reprisal", at: at(60) },
      { player: "Second", job: "PLD", ability: "Guardian", at: at(120) },
    ];
    // a player of no job of the plan, and even one whose job were called as the slot
    const result = comparePull(p.holders, pull(casts, [{ name: "Tank", job: "WAR" }, { name: "Second", job: "PLD" }, { name: "Odd", job: "Tank" }]), 3000);

    expect(result.slots).toEqual(["Tank"]);
    expect(result.unmatchedJobs).toEqual([]);
    expect(result.planned.map((r) => [r.jobId, r.status])).toEqual([["WAR", "onTime"]]);
    expect(result.extra).toEqual([]);
    expect(result.unmatchedPlayers).toEqual(["Second", "Odd"]);
    expect(comparePull(plan().holders, pull([]), 3000).slots).toEqual([]);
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

/** The plan's boss casts of the tests below: one every 20 s from 0:20 to 4:00, each of its own name. */
const BOSS_SECONDS = Array.from({ length: 12 }, (_, i) => 20 + i * 20);

/** A plan with those casts, timed by casts from FFLogs, and these uses. */
const alignedPlan = (...uses: Parameters<typeof play>) => {
  const p = play(job("WAR"), ...uses);
  for (const s of BOSS_SECONDS) {
    const offset = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
    p.controller.attacks.addBossAttack("", { name: "Cast " + s, offset, type: DamageType.Magical, fflogsAttackSource: "cast" } as IBossAbility);
  }
  return p;
};

/** A pull of that plan's boss: its casts at the times `move` gives them, undefined for one that never came. */
const alignedPull = (
  casts: [string, number][],
  move: (seconds: number) => number | undefined,
  durationSeconds: number | undefined = 300
): PullData => ({
  code: "abc",
  fight: 3,
  name: "Fight",
  players: [{ name: "Tank", job: "WAR" }],
  casts: casts.map(([ability, s]) => ({ player: "Tank", job: "WAR", ability, at: at(s) })),
  bossCasts: packBossCasts(
    BOSS_SECONDS.map((s) => ({ name: "Cast " + s, at: move(s) }))
      .filter((c) => c.at !== undefined)
      .map((c) => ({ name: c.name, ms: c.at * 1000 }))
  ),
  ...(durationSeconds === undefined ? {} : { durationMs: durationSeconds * 1000 }),
});

/** From 2:00 of the plan on, the boss comes 12 s earlier in the pull: the cut is at 1:44 of it. */
const pushed = (s: number) => (s < 120 ? s : s - 12);

describe("comparing a pull that follows the boss's timeline", () => {
  const nameOf = (p: ReturnType<typeof play>, id: string) => p.holders.abilities.get(id).ability.name;

  it("finds a use pressed with the boss on time, which by the clock alone is early", () => {
    const p = alignedPlan(jobs.WAR("1:00", "Reprisal"), jobs.WAR("2:30", "Rampart"));
    const pull = alignedPull([["Reprisal", 61], ["Rampart", 139]], pushed);

    const aligned = comparePull(p.holders, pull, 3000);
    expect(aligned.planned.map((r) => [nameOf(p, r.abilityId), r.status, r.delta, r.pullAt, r.alignedAt, r.shift])).toEqual([
      ["Reprisal", "onTime", 1000, at(61), at(61), 0],
      ["Rampart", "onTime", 1000, at(139), at(151), -12000],
    ]);
    expect(aligned.alignment).toEqual(expect.objectContaining({ aligned: true, matched: 12, planAnchors: 12 }));
    expect(aligned.alignment.stretches.map((s) => [s.begins, s.shift, s.anchors])).toEqual([
      [at(20), 0, 5],
      [at(108), -12000, 7],
    ]);

    const clock = comparePull(p.holders, pull, 3000, false);
    expect(clock.planned.map((r) => [r.status, r.delta, r.pullAt, r.alignedAt, r.shift])).toEqual([
      ["onTime", 1000, at(61), undefined, undefined],
      ["early", -11000, at(139), undefined, undefined],
    ]);
    expect(clock.alignment).toBeUndefined();
  });

  it("finds a use late by the clock on time where the pull is behind the plan, and one pressed late there late", () => {
    const p = alignedPlan(jobs.WAR("2:30", "Rampart"), jobs.WAR("2:30", "Reprisal"));
    const pull = alignedPull([["Rampart", 158], ["Reprisal", 164]], (s) => (s < 120 ? s : s + 8));

    expect(comparePull(p.holders, pull, 3000).planned.map((r) => [nameOf(p, r.abilityId), r.status, r.delta]).sort()).toEqual([
      ["Rampart", "onTime", 0],
      ["Reprisal", "late", 6000],
    ]);
    expect(comparePull(p.holders, pull, 3000, false).planned.map((r) => r.status)).toEqual(["late", "late"]);
  });

  describe("where the pull skipped 5:07 to 5:26 of the plan", () => {
    const cast = (s: number) => ({ name: "Cast " + s, at: s });
    const before = [240, 260, 280, 300].map(cast);
    const after = [333, 353, 373, 393].map(cast);
    /** The uses planned, against a pull that is 19 s ahead from 5:07 of it on. */
    const compare = (planned: Parameters<typeof play>, casts: [string, number][]) => {
      const p = play(job("WAR"), ...planned);
      for (const { name, at: s } of [...before, ...after]) {
        const offset = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
        p.controller.attacks.addBossAttack("", { name, offset, type: DamageType.Magical, fflogsAttackSource: "cast" } as IBossAbility);
      }
      const pull: PullData = {
        ...alignedPull(casts, () => undefined, 600),
        bossCasts: packBossCasts([...before, ...after.map((c) => ({ ...c, at: c.at - 19 }))].map((c) => ({ name: c.name, ms: c.at * 1000 }))),
      };
      const result = comparePull(p.holders, pull, 3000);
      expect(result.alignment.skipped).toEqual([{ from: at(307), to: at(326) }]);
      return {
        uses: result.planned.map((r) => [r.status, r.delta / 1000]),
        extra: result.extra.length,
        marks: pullMarkItems(p.holders, result, t).map((i) => (new Date(i.start).valueOf() - startOffsetConst) / 1000),
      };
    };

    it("judges a use planned there by the moment of the jump, and marks it as far from the plan as it says", () => {
      // 5:05 of the pull is 5:05 of the plan, 5:09 of it is 5:28
      expect(compare([jobs.WAR("5:10", "Reprisal")], [["Reprisal", 305]])).toEqual({ uses: [["onTime", -2]], extra: 0, marks: [308] });
      expect(compare([jobs.WAR("5:10", "Reprisal")], [["Reprisal", 309]])).toEqual({ uses: [["onTime", 2]], extra: 0, marks: [312] });
      expect(compare([jobs.WAR("5:25", "Reprisal")], [["Reprisal", 300]])).toEqual({ uses: [["early", -7]], extra: 0, marks: [318] });
    });

    it("finds a use planned there not reached only when the pull has none for it", () => {
      expect(compare([jobs.WAR("5:10", "Reprisal")], [])).toEqual({ uses: [["notReached", 0]], extra: 0, marks: [310] });
      // too far away to be the planned one
      expect(compare([jobs.WAR("5:10", "Reprisal")], [["Reprisal", 100]])).toEqual({ uses: [["notReached", 0]], extra: 1, marks: [310, 100] });
      // on either side of it, it was missed
      expect(compare([jobs.WAR("5:07", "Reprisal"), jobs.WAR("5:26", "Rampart")], []).uses).toEqual([["missed", 0], ["missed", 0]]);
    });

    it("judges a use planned after it as before, and one pressed before the jump without the skipped time", () => {
      expect(compare([jobs.WAR("5:30", "Reprisal")], [["Reprisal", 312]])).toEqual({ uses: [["onTime", 1]], extra: 0, marks: [331] });
      expect(compare([jobs.WAR("5:27", "Reprisal")], [["Reprisal", 305]])).toEqual({ uses: [["onTime", -3]], extra: 0, marks: [324] });
    });
  });

  it("does not count a use planned after the pull's end as missed, aligned or not", () => {
    const p = alignedPlan(jobs.WAR("1:00", "Reprisal"), jobs.WAR("2:52", "Rampart"), jobs.WAR("3:30", "Holmgang"));
    // wiped at 2:50 of the pull, which is 3:02 of the plan
    const pull = alignedPull([], (s) => (pushed(s) <= 170 ? pushed(s) : undefined), 170);

    expect(comparePull(p.holders, pull, 3000).planned.map((r) => r.status)).toEqual(["missed", "missed", "notReached"]);
    // by the clock the pull ended before 2:52
    expect(comparePull(p.holders, pull, 3000, false).planned.map((r) => r.status)).toEqual(["missed", "notReached", "notReached"]);
  });

  it("keeps the result of a use the pull made, also when it is planned at the pull's very end or after it", () => {
    const p = alignedPlan(jobs.WAR("2:23", "Reprisal"), jobs.WAR("2:30", "Rampart"));
    const pull = alignedPull([["Reprisal", 143], ["Rampart", 140]], (s) => (s <= 145 ? s : undefined), 145);

    for (const align of [true, false]) {
      const result = comparePull(p.holders, pull, 3000, align);
      expect(result.planned.map((r) => [r.status, r.delta, r.pullAt])).toEqual([["onTime", 0, at(143)], ["early", -10000, at(140)]]);
      expect(result.extra).toEqual([]);
    }
  });

  // the times of the plan, of the party's casts and of the boss's are all cut to whole seconds
  it("finds no shift and no delta in a pull against the plan imported from it", () => {
    const start = 5000;
    // the log has parts of a second, another for each event
    const stamp = (seconds: number, i: number) => start + seconds * 1000 + ((i * 137) % 1000);
    const bossEvents = fixture.kills[0].attacks
      .filter(([, kind]) => kind === 0)
      .map(([name, , s], i) => ({
        type: "cast",
        timestamp: stamp(s, i),
        sourceID: 50,
        targetID: 10,
        sourceIsFriendly: false,
        ability: { guid: 9000 + name, name: fixture.names[name], type: 1024 },
      }))
      .sort((x, y) => x.timestamp - y.timestamp);
    const rampart = Array.from({ length: 11 }, (_, i) => ({
      type: "cast",
      timestamp: stamp(12 + i * 95, i + 3),
      sourceID: 10,
      targetID: 10,
      sourceIsFriendly: true,
      ability: { guid: 7531, name: "Rampart", type: 1 },
    }));
    const parser = new Parser(1, {
      fights: [{ id: 1, name: "Boss", start_time: start, end_time: start + fixture.kills[0].seconds * 1000 }],
      friendlies: [{ id: 10, guid: 100, name: "Tank", type: "Warrior", fights: [{ id: 1 }] }],
      friendlyPets: [],
      enemies: [],
    } as unknown as ReportFightsResponse);
    parser.setEvents([...bossEvents, ...rampart] as any);
    const pull = readPull(parser, new FFXIVJobRegistryService(), {}, "abc", 1);

    const imported = new BossAttackEvents();
    bossEvents.forEach((e) => imported.add(e as any));
    const p = play(
      job("WAR"),
      ...rampart.map((e) => jobs.WAR(Utils.formatTime(Utils.getDateFromOffset((e.timestamp - start) / 1000)), "Rampart"))
    );
    imported.attacks(start).forEach((attack) => p.controller.attacks.addBossAttack("", attack));

    const { planned, extra, alignment } = comparePull(p.holders, pull, 0);
    expect(alignment.stretches.map((s) => s.shift)).toEqual([0]);
    expect([alignment.matched, alignment.stretches[0].anchors]).toEqual([alignment.planAnchors, alignment.planAnchors]);
    expect(alignment.planAnchors).toBeGreaterThan(200);
    expect(planned.map((r) => [r.status, r.delta])).toEqual(rampart.map(() => ["onTime", 0]));
    expect(extra).toEqual([]);
  });

  it("compares a pull without the boss's casts and its length by the clock, as before", () => {
    const p = alignedPlan(jobs.WAR("1:00", "Reprisal"), jobs.WAR("2:30", "Rampart"), jobs.WAR("9:00", "Holmgang"));
    const old = alignedPull([["Reprisal", 61], ["Rampart", 139]], pushed);
    delete old.bossCasts;
    delete old.durationMs;

    const { planned, extra, alignment } = comparePull(p.holders, old, 3000);
    const clock = comparePull(p.holders, old, 3000, false);
    expect([planned, extra]).toEqual([clock.planned, clock.extra]);
    expect(planned.map((r) => r.status)).toEqual(["onTime", "early", "missed"]);
    expect(planned.every((r) => !("alignedAt" in r) && !("shift" in r))).toBe(true);
    expect([alignment.aligned, alignment.reason]).toEqual([false, "noPullCasts"]);
  });

  it("does not align the pull again after a change of the plan that leaves the boss's casts as they were", () => {
    const p = alignedPlan(jobs.WAR("1:00", "Reprisal"), jobs.WAR("2:30", "Rampart"));
    const pull = alignedPull([], pushed);
    const { alignment } = comparePull(p.holders, pull, 3000);

    p.holders.itemUsages.remove([p.holders.itemUsages.getAll()[0].id]);
    expect(comparePull(p.holders, pull, 5000).alignment).toBe(alignment);
    p.holders.bossAttacks.remove([p.holders.bossAttacks.getAll()[0].id]);
    expect(comparePull(p.holders, pull, 5000).alignment.planAnchors).toBe(alignment.planAnchors - 1);
  });

  it("is not aligned by attacks timed by damage or added by hand", () => {
    const p = play(job("WAR"), boss("1:00", "Cast 20", damage(1000), aoe), jobs.WAR("2:30", "Rampart"));
    p.controller.attacks.addBossAttack("", { name: "Cast 40", offset: "1:20", type: DamageType.Magical, fflogsAttackSource: "damage" } as IBossAbility);

    const { alignment } = comparePull(p.holders, alignedPull([], pushed), 3000);
    expect([alignment.reason, alignment.planAnchors]).toEqual(["noPlanCasts", 0]);
  });

  it("is aligned by the casts the Filter hides too", () => {
    const p = alignedPlan(jobs.WAR("2:30", "Rampart"));
    p.holders.bossAttacks.getAll().forEach((a) => (a.visible = false));

    expect(comparePull(p.holders, alignedPull([["Rampart", 138]], pushed), 3000).planned[0].status).toBe("onTime");
  });

  it("marks a use where it is on the plan's timeline, and says the shift and the log's time", () => {
    const p = alignedPlan(
      jobs.WAR("1:00", "Reprisal"),
      jobs.WAR("1:50", "Shake It Off"),
      jobs.WAR("2:30", "Rampart")
    );
    const result = comparePull(p.holders, alignedPull([["Reprisal", 61], ["Rampart", 139], ["Provoke", 200]], pushed), 3000);
    const items = pullMarkItems(p.holders, result, t);

    expect(countStatuses(result)).toEqual({ onTime: 2, early: 0, late: 0, missed: 0, notReached: 1, extra: 1 });
    expect(items.map((i) => [i.className, new Date(i.start).valueOf()])).toEqual([
      ["pullMark onTime", at(61)],
      ["pullMark notReached", at(110)],
      ["pullMark onTime", at(151)],
      ["pullMark extra", at(212)],
    ]);
    const told = items.map((i) => String(i.content).includes("pullComparison.shift.tooltipAhead {&quot;seconds&quot;:12}"));
    expect(told).toEqual([false, false, true, true]);
    expect(items[2].content).toContain("pullComparison.pull {&quot;time&quot;:&quot;02:19&quot;}");
    expect(items[1].content).toContain("pullComparison.status.notReached");
  });

  it("says a shift as so many seconds ahead or behind", () => {
    expect(shiftText(-11200, t)).toBe('pullComparison.shift.ahead {"seconds":11}');
    expect(shiftText(8000, t)).toBe('pullComparison.shift.behind {"seconds":8}');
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

  it("follows the boss's timeline unless the comparison says not to", () => {
    const { controller, pull } = setup();
    controller.overlays.setPullComparison({ pull, onTimeMs: 3000, translate: t });
    expect(controller.overlays.pullResult.alignment).toBeDefined();
    controller.overlays.setPullComparison({ pull, onTimeMs: 3000, align: false, translate: t });
    expect(controller.overlays.pullResult.alignment).toBeUndefined();
  });

  it("draws nothing with the option on and no pull", () => {
    const { marks, setView } = setup();
    setView(true);
    expect(marks()).toBe(0);
  });
});

describe("comparing a pull with a plan that has a checkpoint", () => {
  // the boss casts every 20 s from 0:20 to 4:00; the checkpoint is at 2:10
  const checkpointPlan = (...uses: Parameters<typeof play>) => {
    const p = alignedPlan(...uses);
    addCheckpoint(p, "1:30", "2:10");
    return p;
  };
  const of = (p: ReturnType<typeof play>, r: ReturnType<typeof comparePull>) =>
    r.planned.map((u) => [p.holders.abilities.get(u.abilityId).ability.name, (u.planned - startOffsetConst) / 1000, u.status, u.delta / 1000]);
  /** The pull begins at the checkpoint: only the casts after it, from its own 0:00. */
  const restarted = (s: number) => (s < 130 ? undefined : s - 130);

  it("has the part before it not reached for a pull that begins there, and the rest as by its clock", () => {
    const p = checkpointPlan(jobs.WAR("1:00", "Reprisal"), jobs.WAR("2:05", "Rampart"));
    placeUse(p, "WAR", "Rampart", "2:30");
    placeUse(p, "WAR", "Reprisal", "3:00");
    const pull = alignedPull([["Rampart", 21], ["Reprisal", 58]], restarted, 120);

    const result = comparePull(p.holders, pull, 3000);
    expect(of(p, result)).toEqual([
      ["Reprisal", 60, "notReached", 0],
      ["Rampart", 125, "notReached", 0],
      ["Rampart", 150, "onTime", 1],
      ["Reprisal", 180, "late", 8],
    ]);
    expect(result.extra).toEqual([]);
    // it runs with the plan from there on: no shift to tell
    expect(result.planned[2]).toMatchObject({ pullAt: at(21), alignedAt: at(151), shift: 0 });
    expect(pullMarkItems(p.holders, result, t).map((i) => (new Date(i.start).valueOf() - startOffsetConst) / 1000)).toEqual([60, 125, 151, 188]);
  });

  it("pairs a use pressed right after the pull's start with the plan after the checkpoint, though it is aligned to before it", () => {
    const p = checkpointPlan(jobs.WAR("2:08", "Rampart"));
    placeUse(p, "WAR", "Rampart", "2:12");
    // the pull is 4 s behind: its 0:01 is 2:07 of the plan
    const pull = alignedPull([["Rampart", 1]], (s) => (s < 130 ? undefined : s - 126), 120);
    expect(of(p, comparePull(p.holders, pull, 3000))).toEqual([
      ["Rampart", 128, "notReached", 0],
      ["Rampart", 132, "early", -5],
    ]);
  });

  it("never pairs a use with one on the other side of it, though they are close", () => {
    const whole = alignedPull([["Rampart", 133]], (s) => s);
    const without = alignedPlan(jobs.WAR("2:08", "Rampart"));
    expect(of(without, comparePull(without.holders, whole, 3000))).toEqual([["Rampart", 128, "late", 5]]);

    const p = checkpointPlan(jobs.WAR("2:08", "Rampart"));
    const result = comparePull(p.holders, whole, 3000);
    expect(of(p, result)).toEqual([["Rampart", 128, "missed", 0]]);
    expect(result.extra.map((e) => e.at)).toEqual([at(133)]);
    // by the clock too, without following the boss
    expect(of(p, comparePull(p.holders, whole, 3000, false))).toEqual([["Rampart", 128, "missed", 0]]);
  });

  it("counts a use just before it for a pull that ended at it: its window ends there", () => {
    const uses = [jobs.WAR("2:08", "Rampart")] as const;
    const ended = alignedPull([], (s) => (s <= 130 ? s : undefined), 130);
    expect(of(alignedPlan(...uses), comparePull(alignedPlan(...uses).holders, ended, 3000)).map((u) => u[2])).toEqual(["notReached"]);
    const p = checkpointPlan(...uses);
    expect(of(p, comparePull(p.holders, ended, 3000))).toEqual([["Rampart", 128, "missed", 0]]);
  });

  it("does not count such a pull for the uses before it in the report statistics", () => {
    const p = checkpointPlan(jobs.WAR("1:00", "Reprisal"));
    placeUse(p, "WAR", "Rampart", "2:30");
    const summary = (cast: number, move: (s: number) => number | undefined, duration: number) => ({
      ...alignedPull([["Rampart", cast]], move, duration), durationMs: duration * 1000, kill: false,
      deaths: [{ player: "Tank", job: "WAR", ability: "Flare", at: at(cast + 10) }],
    });
    const stats = reportStats(p.holders, [summary(150, (s) => s, 300), summary(20, restarted, 120)], 3000);
    expect(stats.uses.map((u) => [u.reached, u.onTime, u.missed])).toEqual([[1, 0, 1], [2, 2, 0]]);
    // both died at 2:40 of the plan
    expect(stats.deaths.map((d) => [d.at, d.deaths, d.pulls])).toEqual([[at(160), 2, 2]]);
  });
});
