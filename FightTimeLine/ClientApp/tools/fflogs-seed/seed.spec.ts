import { DamageType, IBossAbility } from "../../src/core/Models";
import {
  catalogOf,
  isBossSeed,
  lengthOf,
  longestFirst,
  median,
  RankedKill,
  RankingsPage,
  slowestKills,
  templateAttackOf,
  templateOf,
} from "./seed";

/** A ranking of `total` kills sorted by speed, 3 to a page; kill n takes n seconds. */
function ranking(total: number, perPage = 3) {
  const calls: number[] = [];
  const loadPage = async (page: number): Promise<RankingsPage> => {
    calls.push(page);
    const first = (page - 1) * perPage + 1;
    const kills: RankedKill[] = [];
    for (let n = first; n < first + perPage && n <= total; n++) {
      kills.push({ code: "report" + n, fightId: 1, duration: n * 1000 });
    }
    return { kills, hasMore: first + perPage <= total };
  };
  return { calls, loadPage };
}

describe("slowestKills", () => {
  it("has none for a boss without kills", async () => {
    const { loadPage, calls } = ranking(0);

    expect(await slowestKills(loadPage, 5)).toEqual([]);
    expect(calls).toEqual([1]);
  });

  it("reads one page when the ranking has one", async () => {
    const { loadPage, calls } = ranking(3);

    const kills = await slowestKills(loadPage, 5);

    expect(kills.map((k) => k.duration)).toEqual([3000, 2000, 1000]);
    expect(calls).toEqual([1]);
  });

  it("finds the last page of a long ranking in a few calls", async () => {
    // 110 pages, the last one full
    const { loadPage, calls } = ranking(330);

    const kills = await slowestKills(loadPage, 1);

    expect(kills[0].duration).toBe(330000);
    // 1, 2, 4 … 128, then halfway between 64 and 128
    expect(calls.length).toBeLessThanOrEqual(16);
    expect(new Set(calls).size).toBe(calls.length);
  });

  it.each([1, 2, 3, 4, 7, 8, 9, 31, 32, 33, 100, 257])("ends with the slowest kill of %i", async (total) => {
    const { loadPage } = ranking(total);

    const kills = await slowestKills(loadPage, 2);

    expect(kills[0].duration).toBe(total * 1000);
  });

  it("takes the page before the last one when the last holds too few kills", async () => {
    // 10 kills: the last page holds one
    const { loadPage } = ranking(10);

    const kills = await slowestKills(loadPage, 4);

    expect(kills.map((k) => k.duration)).toEqual([10000, 9000, 8000, 7000]);
  });

  it("reads pages back from the end until it has the kills asked for, and no further", async () => {
    const { loadPage, calls } = ranking(30);

    const kills = await slowestKills(loadPage, 7);

    // the last three pages of ten: 9 kills for the 7 asked for
    expect(kills.map((k) => k.duration / 1000)).toEqual([30, 29, 28, 27, 26, 25, 24, 23, 22]);
    expect(calls).not.toContain(7);
  });

  it("stops after six pages from the end, however many kills are asked for", async () => {
    const { loadPage } = ranking(60);

    const kills = await slowestKills(loadPage, 1000);

    expect(kills).toHaveLength(18);
    expect(kills[kills.length - 1].duration).toBe(43000);
  });
});

describe("longestFirst", () => {
  it("keeps one kill of each report, its longest", () => {
    const kills = longestFirst([
      { code: "a", fightId: 1, duration: 500 },
      { code: "b", fightId: 3, duration: 700 },
      { code: "a", fightId: 2, duration: 600 },
    ]);

    expect(kills).toEqual([
      { code: "b", fightId: 3, duration: 700 },
      { code: "a", fightId: 2, duration: 600 },
    ]);
  });
});

describe("median", () => {
  it("is the middle value, or halfway between the two in the middle", () => {
    expect(median([])).toBeUndefined();
    expect(median([5])).toBe(5);
    expect(median([9, 1, 5])).toBe(5);
    expect(median([1, 2, 4, 100])).toBe(3);
  });
});

const AOE = "AoE";
const TB = "Tank Buster";

/** A hit of the import: an attack from damage events, with what FFLogs recorded of a player. */
const hit = (name: string, offset: string, damage: number, tags: string[] = [AOE], type = DamageType.Magical) =>
  ({
    name,
    type,
    offset,
    tags,
    rawDamage: damage,
    fflogsAttackSource: "damage",
    fflogsData: { job1: { amount: damage, unmitigated: damage } },
  }) as IBossAbility;

/** A cast of the import: no damage, no players. */
const cast = (name: string, offset: string, type = DamageType.Magical) =>
  ({ name, type, offset, tags: [], rawDamage: 0, fflogsAttackSource: "cast", fflogsData: {} }) as IBossAbility;

describe("catalogOf", () => {
  it("lists an attack once, from its hits, and leaves its casts out", () => {
    const { attacks } = catalogOf([
      [cast("Killer Voice", "00:10"), hit("Killer Voice", "00:11", 1000), hit("Killer Voice", "02:11", 1000)],
    ]);

    expect(attacks).toEqual([
      { name: "Killer Voice", type: DamageType.Magical, tags: [AOE], hitPattern: "raidwide", rawDamage: 1000 },
    ]);
  });

  it("keeps a cast that no kill has a hit of", () => {
    const { attacks } = catalogOf([
      [cast("Limit Cut", "01:00"), hit("Blow", "01:05", 500)],
      [cast("Limit Cut", "01:00"), cast("Blow", "01:04")],
    ]);

    expect(attacks.map((a) => a.name)).toEqual(["Limit Cut", "Blow"]);
    expect(attacks[0].rawDamage).toBeUndefined();
  });

  it("takes the middle damage of all the hits of all the kills", () => {
    const { attacks } = catalogOf([
      [hit("Blow", "00:10", 100), hit("Blow", "01:10", 900)],
      [hit("Blow", "00:10", 300)],
      [hit("Blow", "00:10", 0)],
    ]);

    // of 100, 300 and 900: a hit without damage in the log does not count
    expect(attacks[0].rawDamage).toBe(300);
  });

  it("tells who is hit as most kills do", () => {
    // in the first kill the raidwide found two players alive and was taken for a tank buster
    const { attacks } = catalogOf([
      [hit("Blow", "00:10", 800, [TB])],
      [hit("Blow", "00:10", 400, [AOE])],
      [hit("Blow", "00:10", 500, [AOE])],
    ]);

    expect(attacks).toEqual([
      { name: "Blow", type: DamageType.Magical, tags: [AOE], hitPattern: "raidwide", rawDamage: 450 },
    ]);
  });

  it("keeps a tank buster as hitting the boss's target", () => {
    const { attacks } = catalogOf([[hit("Hardcore", "00:21", 4000, [TB])]]);

    expect(attacks[0]).toEqual(expect.objectContaining({ hitPattern: "targeted", hitTargets: ["@target"] }));
  });

  it("tells attacks of one name apart by their damage type", () => {
    const { attacks } = catalogOf([
      [hit("Finale", "05:00", 2000), hit("Finale", "10:05", 9000000, [AOE], DamageType.None)],
    ]);

    expect(attacks.map((a) => [a.name, a.type, a.rawDamage])).toEqual([
      ["Finale", DamageType.Magical, 2000],
      ["Finale", DamageType.None, 9000000],
    ]);
  });

  it("lists the attacks of the first kill in its order, then what only the other kills have", () => {
    const { attacks } = catalogOf([
      [hit("Second", "02:00", 1), hit("First", "01:00", 1)],
      [hit("Other", "00:30", 1), hit("First", "01:00", 1)],
    ]);

    expect(attacks.map((a) => a.name)).toEqual(["First", "Second", "Other"]);
  });

  it("keeps nothing of the players, of the time or of what FFLogs recorded", () => {
    const { attacks } = catalogOf([[{ ...hit("Blow", "00:10", 100, [TB]), hitTargets: ["job1", "@tanks"] }]]);

    expect(Object.keys(attacks[0]).sort()).toEqual(["hitPattern", "hitTargets", "name", "rawDamage", "tags", "type"]);
    expect(JSON.stringify(attacks)).not.toContain("job1");
  });

  it("leaves out attacks without a name and counts those past the limit", () => {
    const { attacks, dropped } = catalogOf([[hit(" ", "00:01", 1), hit("A", "00:02", 1), hit("B", "00:03", 1)]], 1);

    expect(attacks.map((a) => a.name)).toEqual(["A"]);
    expect(dropped).toBe(1);
  });
});

describe("templateOf", () => {
  it("keeps casts and hits at their times, in order, with ids of their own", () => {
    let n = 0;
    const template = templateOf(
      [hit("Blow", "00:11", 1000.6), cast("Blow", "00:10"), hit("", "00:05", 5)],
      () => "b" + ++n
    );

    expect(template).toEqual({
      attacks: [
        { id: "b1", ability: { name: "Blow", type: DamageType.Magical, tags: [], offset: "00:10", fflogsAttackSource: "cast" } },
        {
          id: "b2",
          ability: {
            name: "Blow",
            type: DamageType.Magical,
            tags: [AOE],
            offset: "00:11",
            rawDamage: 1001,
            fflogsAttackSource: "damage",
          },
        },
      ],
      downTimes: [],
    });
  });

  it("keeps nothing of what FFLogs recorded of the players", () => {
    expect(templateAttackOf(hit("Blow", "00:11", 1000))).not.toHaveProperty("fflogsData");
  });
});

describe("lengthOf", () => {
  it("is the time of the last attack", () => {
    expect(lengthOf([hit("A", "10:05", 1), hit("B", "02:00", 1)])).toBe("10:05");
    expect(lengthOf([])).toBe("00:00");
  });
});

describe("isBossSeed", () => {
  const seed = {
    version: 1,
    game: "ffxiv",
    ref: 101,
    boss: "Vamp Fatale",
    zone: { id: 73, name: "AAC Heavyweight" },
    difficulty: 101,
    collectedAt: "2026-12-12T13:00:00.000Z",
    kills: [],
    catalog: { attacks: [{ name: "Blow" }] },
    template: { length: "00:10", data: { attacks: [{ id: "b1", ability: { name: "Blow", offset: "00:10" } }], downTimes: [] } },
  };

  it("takes a boss's file", () => {
    expect(isBossSeed(seed)).toBe(true);
  });

  it.each([
    ["nothing", null],
    ["another version", { ...seed, version: 2 }],
    ["no boss", { ...seed, ref: 0 }],
    ["attacks that are not attacks", { ...seed, catalog: { attacks: ["Blow"] } }],
    ["no template", { ...seed, template: undefined }],
  ])("refuses %s", (_, value) => {
    expect(isBossSeed(value)).toBe(false);
  });
});
