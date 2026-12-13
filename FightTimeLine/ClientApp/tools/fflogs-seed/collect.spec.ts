import * as FF from "../../src/core/FFLogs";
import { V2Event, V2EventsPage, V2Report } from "../../src/core/FFLogsV2";
import { DamageType } from "../../src/core/Models";
import { collectBoss, readKill, SeedBossRef, selectBosses } from "./collect";
import { FFLogsAnswerError, FFLogsError, FFLogsSource, SeedZone } from "./fflogs";
import { RankedKill, RankingsPage } from "./seed";

const brackets = { min: 7, max: 7.4, bucket: 0.1, type: "Patch" };
const savage = [
  { id: 101, name: "Savage", sizes: [8] },
  { id: 100, name: "Normal", sizes: [8] },
];

const zones: SeedZone[] = [
  { id: 73, name: "AAC Heavyweight", frozen: false, brackets, difficulties: savage, encounters: [{ id: 101, name: "Vamp Fatale" }, { id: 102, name: "Red Hot and Deep Blue" }] },
  { id: 57, name: "Dungeons (Endgame)", frozen: false, brackets, difficulties: [{ id: 10, name: "Normal", sizes: [4] }], encounters: [{ id: 4539, name: "Alexandria" }] },
  { id: 54, name: "Anabaseios", frozen: true, brackets, difficulties: savage, encounters: [{ id: 88, name: "Kokytos" }] },
  { id: 55, name: "Anabaseios (Story)", frozen: true, brackets, difficulties: [], encounters: [{ id: 188, name: "Kokytos" }] },
];

describe("selectBosses", () => {
  it("takes the bosses of the current zones the app lists, at the highest difficulty", () => {
    expect(selectBosses(zones, { current: true })).toEqual([
      { id: 101, name: "Vamp Fatale", zone: { id: 73, name: "AAC Heavyweight" }, difficulty: 101, difficulties: [101, 100] },
      { id: 102, name: "Red Hot and Deep Blue", zone: { id: 73, name: "AAC Heavyweight" }, difficulty: 101, difficulties: [101, 100] },
    ]);
  });

  it("takes every boss the app lists with --all: no dungeons, no story versions", () => {
    expect(selectBosses(zones, { all: true }).map((b) => b.id)).toEqual([101, 102, 88]);
  });

  it("takes a zone or a boss named by its id from anywhere", () => {
    expect(selectBosses(zones, { zones: [57], encounters: [88, 101] }).map((b) => [b.id, b.difficulty])).toEqual([
      [101, 101],
      [4539, 10],
      [88, 101],
    ]);
  });

  it("reads the difficulty named, and no other", () => {
    expect(selectBosses(zones, { encounters: [101], difficulty: 100 })[0]).toEqual(
      expect.objectContaining({ difficulty: 100, difficulties: [100] })
    );
  });

  it("asks at no difficulty of its own for a zone that names none", () => {
    expect(selectBosses(zones, { encounters: [188] })[0]).toEqual(expect.objectContaining({ difficulty: 0, difficulties: [0] }));
  });

  it("has none for nothing picked", () => {
    expect(selectBosses(zones, {})).toEqual([]);
  });
});

const boss: SeedBossRef = {
  id: 101,
  name: "Vamp Fatale",
  zone: { id: 73, name: "AAC Heavyweight" },
  difficulty: 101,
  difficulties: [101, 100],
};

const BLOW = 900;
const BUSTER = 901;

/** A public report with one kill of the boss, a minute long, from 1000 on. */
function report(change: Partial<V2Report> = {}, fight: Partial<NonNullable<V2Report["fights"]>[number]> = {}): V2Report {
  return {
    code: "mVCt9aDdzq2Q8BLJ",
    title: "",
    startTime: 0,
    endTime: 0,
    visibility: "public",
    zone: { id: 73, name: "AAC Heavyweight" },
    archiveStatus: { isArchived: false, isAccessible: true },
    fights: [
      {
        id: 3,
        encounterID: 101,
        name: "Vamp Fatale",
        difficulty: 101,
        size: 8,
        kill: true,
        startTime: 1000,
        endTime: 61000,
        friendlyPlayers: [1, 2, 3, 4],
        enemyNPCs: [{ id: 10, gameID: 5000 }],
        ...fight,
      },
    ],
    masterData: {
      lang: "en",
      abilities: [
        { gameID: BLOW, name: "Blow", icon: "", type: String(FF.AbilityType.MAGICAL_DIRECT) },
        { gameID: BUSTER, name: "Buster", icon: "", type: String(FF.AbilityType.PHYSICAL_DIRECT) },
      ],
      actors: [
        ...[1, 2, 3, 4].map((id) => ({ id, gameID: 0, name: "", type: "Player", subType: "Warrior" })),
        { id: 10, gameID: 5000, name: "", type: "NPC", subType: "Boss" },
        { id: 11, gameID: 5001, name: "", type: "NPC", subType: "NPC" },
      ],
    },
    ...change,
  };
}

const damage = (at: number, target: number, ability: number, amount: number, maxHp = 100000): V2Event => ({
  timestamp: at,
  type: "damage",
  sourceID: 10,
  targetID: target,
  abilityGameID: ability,
  amount,
  unmitigatedAmount: amount,
  targetResources: { hitPoints: maxHp, maxHitPoints: maxHp },
});

const castOf = (at: number, ability: number): V2Event => ({ timestamp: at, type: "cast", sourceID: 10, abilityGameID: ability });

/** A raidwide at 0:10 (cast at 0:09) and a tank buster at 0:30. */
const pull: V2Event[] = [
  castOf(10000, BLOW),
  ...[1, 2, 3, 4].map((target) => damage(11000, target, BLOW, 20000 + target)),
  damage(31000, 1, BUSTER, 90000),
];

interface Fake extends FFLogsSource {
  asked: {
    rankings: number[];
    difficulties: number[];
    reports: string[];
    events: { start: number; end: number; filter: string }[];
  };
}

function source(options: {
  reports?: Record<string, V2Report | null | Error>;
  pages?: V2EventsPage[];
  ranking?: RankedKill[];
  /** The only difficulty FFLogs ranks kills at; any, when left out. */
  rankedAt?: number;
}): Fake {
  const asked: Fake["asked"] = { rankings: [], difficulties: [], reports: [], events: [] };
  const pages = options.pages ? [...options.pages] : undefined;
  return {
    asked,
    zones: async () => zones,
    rankings: async (_encounter, difficulty, page): Promise<RankingsPage> => {
      asked.rankings.push(page);
      asked.difficulties.push(difficulty);
      const ranked = options.rankedAt === undefined || options.rankedAt === difficulty;
      return { kills: page === 1 && ranked ? options.ranking || [] : [], hasMore: false };
    },
    report: async (code) => {
      asked.reports.push(code);
      const found = options.reports ? options.reports[code] : report();
      if (found instanceof Error) {
        throw found;
      }
      return found === undefined ? null : found;
    },
    events: async (_code, _fight, start, end, filter) => {
      asked.events.push({ start, end, filter });
      return pages ? pages.shift() || { data: [], nextPageTimestamp: null } : { data: pull, nextPageTimestamp: null };
    },
  };
}

const kill: RankedKill = { code: "mVCt9aDdzq2Q8BLJ", fightId: 3, duration: 60000 };

describe("readKill", () => {
  it("reads the boss attacks of the kill as the app's import does, without the players", async () => {
    const fake = source({});

    const result = await readKill(fake, boss, kill);

    expect(result).toEqual({
      seconds: 60,
      difficulty: 101,
      attacks: [
        { name: "Blow", type: DamageType.Magical, offset: "00:09", tags: [], rawDamage: 0, fflogsAttackSource: "cast", fflogsData: {} },
        { name: "Blow", type: DamageType.Magical, offset: "00:10", tags: ["AoE"], rawDamage: 20004, fflogsAttackSource: "damage", fflogsData: {} },
        { name: "Buster", type: DamageType.Physical, offset: "00:30", tags: ["Tank Buster"], rawDamage: 90000, fflogsAttackSource: "damage", fflogsData: {} },
      ],
    });
  });

  it("asks for what the enemies cast and hit with, during the fight, without auto-attacks", async () => {
    const fake = source({});

    await readKill(fake, boss, kill);

    expect(fake.asked.events).toHaveLength(1);
    expect(fake.asked.events[0]).toEqual(expect.objectContaining({ start: 1000, end: 61000 }));
    expect(fake.asked.events[0].filter).toContain("source.id in (5000,5001)");
    expect(fake.asked.events[0].filter).toContain("ability.id not in (1478,");
  });

  it("follows the pages of events to the last", async () => {
    const fake = source({
      pages: [
        { data: pull.slice(0, 5), nextPageTimestamp: 20000 },
        { data: [], nextPageTimestamp: 30000 },
        { data: pull.slice(5), nextPageTimestamp: null },
      ],
    });

    const result = await readKill(fake, boss, kill);

    expect(fake.asked.events.map((e) => e.start)).toEqual([1000, 20000, 30000]);
    expect("attacks" in result && result.attacks.map((a) => a.name)).toEqual(["Blow", "Blow", "Buster"]);
  });

  it.each([
    ["a report FFLogs does not show", null, "the report is not found or not public"],
    ["a report that is not public", report({ visibility: "unlisted" }), "the report is not public"],
    ["an archived report", report({ archiveStatus: { isArchived: true, isAccessible: false } }), "the report is archived"],
    ["a fight that is not in the report", report({ fights: [] }), "the report has no such fight"],
    ["a wipe", report({}, { kill: false }), "the fight is not a kill"],
    ["another boss", report({}, { encounterID: 102 }), "the fight is of another boss"],
    ["another difficulty", report({}, { difficulty: 100 }), "the fight is of another difficulty"],
  ])("leaves out %s and reads no events of it", async (_, found, reason) => {
    const fake = source({ reports: { [kill.code]: found } });

    expect(await readKill(fake, boss, kill)).toEqual({ skipped: reason });
    expect(fake.asked.events).toEqual([]);
  });

  it("reads a kill named by hand at the difficulty it is of", async () => {
    const fake = source({ reports: { [kill.code]: report({}, { difficulty: 100 }) } });

    expect(await readKill(fake, boss, kill, true)).toEqual(expect.objectContaining({ seconds: 60, difficulty: 100 }));
  });

  it("leaves out a kill without boss attacks", async () => {
    const fake = source({ pages: [{ data: [], nextPageTimestamp: null }] });

    expect(await readKill(fake, boss, kill)).toEqual({ skipped: "no boss attacks were found" });
  });

  it("leaves out a report FFLogs answers an error for, and stops for a failure of FFLogs itself", async () => {
    const answered = source({ reports: { [kill.code]: new FFLogsAnswerError("This report does not exist.") } });
    expect(await readKill(answered, boss, kill)).toEqual({ skipped: "This report does not exist." });

    const down = source({ reports: { [kill.code]: new FFLogsError("FFLogs answered 500") } });
    await expect(readKill(down, boss, kill)).rejects.toThrow("FFLogs answered 500");
  });
});

describe("collectBoss", () => {
  const options = () => {
    let n = 0;
    const logged: string[] = [];
    return {
      logged,
      game: "ffxiv",
      kills: 2,
      log: (text: string) => void logged.push(text),
      now: () => new Date("2026-12-12T13:00:00Z"),
      nextId: () => "b" + ++n,
    };
  };

  it("makes a catalog of the kills read and a boss template of the longest", async () => {
    const fake = source({
      ranking: [
        { code: "fastfastfast", fightId: 1, duration: 40000 },
        { code: "slowslowslow", fightId: 3, duration: 60000 },
        { code: "midmidmidmid", fightId: 3, duration: 50000 },
      ],
      reports: {
        slowslowslow: report({ code: "slowslowslow" }),
        midmidmidmid: report({ code: "midmidmidmid" }, { endTime: 51000 }),
      },
    });

    const seed = await collectBoss(fake, boss, options());

    // the two slowest of the ranking, and not the fastest
    expect(fake.asked.reports).toEqual(["slowslowslow", "midmidmidmid"]);
    expect(seed).toEqual({
      version: 1,
      game: "ffxiv",
      ref: 101,
      boss: "Vamp Fatale",
      zone: { id: 73, name: "AAC Heavyweight" },
      difficulty: 101,
      collectedAt: "2026-12-12T13:00:00.000Z",
      kills: [
        { report: "slowslowslow", fight: 3, seconds: 60, attacks: 3 },
        { report: "midmidmidmid", fight: 3, seconds: 50, attacks: 3 },
      ],
      catalog: {
        attacks: [
          { name: "Blow", type: DamageType.Magical, tags: ["AoE"], hitPattern: "raidwide", rawDamage: 20004 },
          { name: "Buster", type: DamageType.Physical, tags: ["Tank Buster"], hitPattern: "targeted", hitTargets: ["@target"], rawDamage: 90000 },
        ],
      },
      template: {
        length: "00:30",
        data: {
          attacks: [
            { id: "b1", ability: { name: "Blow", type: DamageType.Magical, tags: [], offset: "00:09", fflogsAttackSource: "cast" } },
            { id: "b2", ability: { name: "Blow", type: DamageType.Magical, tags: ["AoE"], offset: "00:10", rawDamage: 20004, fflogsAttackSource: "damage" } },
            { id: "b3", ability: { name: "Buster", type: DamageType.Physical, tags: ["Tank Buster"], offset: "00:30", rawDamage: 90000, fflogsAttackSource: "damage" } },
          ],
          downTimes: [],
        },
      },
    });
  });

  it("goes on to the next kill of the ranking when one cannot be read, and says why", async () => {
    const fake = source({
      ranking: [
        { code: "goodgoodgood", fightId: 3, duration: 40000 },
        { code: "archivedarch", fightId: 3, duration: 60000 },
        { code: "wipewipewipe", fightId: 3, duration: 50000 },
      ],
      reports: {
        archivedarch: report({ archiveStatus: { isArchived: true, isAccessible: false } }),
        wipewipewipe: report({}, { kill: false }),
        goodgoodgood: report({ code: "goodgoodgood" }),
      },
    });
    const given = options();

    const seed = await collectBoss(fake, boss, given);

    expect(seed.kills.map((k) => k.report)).toEqual(["goodgoodgood"]);
    expect(given.logged).toEqual([
      "  left out archivedarch#3: the report is archived",
      "  left out wipewipewipe#3: the fight is not a kill",
    ]);
  });

  it("tries many kills of the ranking before it gives up on having enough", async () => {
    const archived = Array.from({ length: 15 }, (_, i) => ({ code: "archived" + String(i).padStart(4, "0"), fightId: 3, duration: 90000 - i }));
    const good = [
      { code: "goodgoodgoo1", fightId: 3, duration: 50000 },
      { code: "goodgoodgoo2", fightId: 3, duration: 40000 },
    ];
    const reports: Record<string, V2Report> = {};
    archived.forEach((k) => (reports[k.code] = report({ archiveStatus: { isArchived: true, isAccessible: false } })));
    good.forEach((k) => (reports[k.code] = report({ code: k.code })));
    const fake = source({ ranking: [...archived, ...good], reports });

    const seed = await collectBoss(fake, boss, options());

    expect(seed.kills.map((k) => k.report)).toEqual(["goodgoodgoo1", "goodgoodgoo2"]);
    expect(fake.asked.reports).toHaveLength(17);
  });

  it("gives up after forty kills that cannot be read", async () => {
    const archived = Array.from({ length: 60 }, (_, i) => ({ code: "archived" + String(i).padStart(4, "0"), fightId: 3, duration: 90000 - i }));
    const reports: Record<string, V2Report> = {};
    archived.forEach((k) => (reports[k.code] = report({ archiveStatus: { isArchived: true, isAccessible: false } })));
    const fake = source({ ranking: archived, reports });

    expect(await collectBoss(fake, boss, options())).toBeNull();
    expect(fake.asked.reports).toHaveLength(40);
  });

  it("reads the next difficulty of the zone when FFLogs ranks no kill at the highest", async () => {
    const fake = source({
      rankedAt: 100,
      ranking: [kill],
      reports: { [kill.code]: report({}, { difficulty: 100 }) },
    });
    const given = options();

    const seed = await collectBoss(fake, boss, given);

    expect(fake.asked.difficulties).toEqual([101, 100]);
    expect(seed.difficulty).toBe(100);
    expect(seed.kills).toHaveLength(1);
    expect(given.logged).toEqual(["  no kills in FFLogs' rankings at difficulty 101: read at 100"]);
  });

  it("does not go to another difficulty for a boss whose kills are there and cannot be read", async () => {
    const fake = source({
      ranking: [kill],
      reports: { [kill.code]: report({ archiveStatus: { isArchived: true, isAccessible: false } }) },
    });

    expect(await collectBoss(fake, boss, options())).toBeNull();
    expect(fake.asked.difficulties).toEqual([101]);
  });

  it("reads a kill named by hand whatever its difficulty, and says which it is", async () => {
    const fake = source({ reports: { [kill.code]: report({}, { difficulty: 100 }) } });

    const seed = await collectBoss(fake, boss, { ...options(), reports: [kill] });

    expect(seed.difficulty).toBe(100);
    expect(fake.asked.rankings).toEqual([]);
  });

  it("has nothing for a boss without a kill to read", async () => {
    expect(await collectBoss(source({ ranking: [] }), boss, options())).toBeNull();
    expect(await collectBoss(source({ ranking: [kill], reports: {} }), boss, options())).toBeNull();
  });

  it("reads the kills named by hand and not the ranking", async () => {
    const fake = source({});

    const seed = await collectBoss(fake, boss, { ...options(), reports: [kill] });

    expect(fake.asked.rankings).toEqual([]);
    expect(seed.kills).toEqual([{ report: kill.code, fight: 3, seconds: 60, attacks: 3 }]);
  });
});
