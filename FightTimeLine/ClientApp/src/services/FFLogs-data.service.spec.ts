import { HttpErrorResponse } from "@angular/common/http";
import { firstValueFrom, Observable, of, throwError } from "rxjs";
import { FFLogsNotConnectedError, FFLogsService, toZone } from "./FFLogs-data.service";
import { FFLogsAuthService } from "./FFLogsAuthService";
import { LocalStorageService } from "./LocalStorageService";
import { SettingsService } from "./SettingsService";
import { FFXIVJobRegistryService } from "./jobregistry-ffxiv.service";
import { startOffsetConst } from "../core/Utils";
import fixture from "../core/PullAlignment.fixture.json";
import { PackedPullSummary, unpackPullSummary } from "../core/PullSummaryPack";
import { LONG_PULL_SECONDS, longPullBossCasts, longPullBossNames, longPullPlayers, longPullUses } from "../tests/longPull";

describe("FFLogsService.getCached", () => {
  const cacheKey = "test_cache";
  let service: FFLogsService;
  let calls: number;
  const load = (value: unknown = { fights: [1, 2, 3] }) => async () => {
    calls++;
    return value;
  };
  const stored = () => JSON.parse(localStorage.getItem(cacheKey)) as { key: string; timestamp: unknown }[];

  beforeEach(() => {
    localStorage.clear();
    calls = 0;
    // only the storage is used by the cache
    service = new FFLogsService(null, null, null, new LocalStorageService(), null);
  });

  it("loads an item once and then serves it from the cache", async () => {
    const first = await service.getCached(cacheKey, "report", 10, 10, load());
    const second = await service.getCached(cacheKey, "report", 10, 10, load());

    expect(calls).toBe(1);
    expect(second).toEqual(first);
  });

  it("loads again an item that is older than the cache allows", async () => {
    await service.getCached(cacheKey, "report", 10, 10, load());
    const cache = stored();
    cache[0].timestamp = Date.now() - 11 * 24 * 60 * 60 * 1000;
    localStorage.setItem(cacheKey, JSON.stringify(cache));

    await service.getCached(cacheKey, "report", 10, 10, load());

    expect(calls).toBe(2);
  });

  // reading an item used to restamp it, so an item read often enough never expired:
  // a report being logged live kept its old fight list
  it("expires an item by when it was loaded, however often it is read", async () => {
    const minute = 60 * 1000;
    const start = Date.now();
    const now = jest.spyOn(Date, "now");
    const fiveMinutes = 5 / (24 * 60);

    now.mockReturnValue(start);
    await service.getCached(cacheKey, "report", 10, fiveMinutes, load("first"));
    now.mockReturnValue(start + 4 * minute);
    expect(await service.getCached(cacheKey, "report", 10, fiveMinutes, load("second"))).toBe("first");
    now.mockReturnValue(start + 6 * minute);
    expect(await service.getCached(cacheKey, "report", 10, fiveMinutes, load("third"))).toBe("third");

    expect(calls).toBe(2);
    now.mockRestore();
  });

  it("drops the least recently read item first when the cache is full", async () => {
    await service.getCached(cacheKey, "a", 2, 10, load());
    await service.getCached(cacheKey, "b", 2, 10, load());
    await service.getCached(cacheKey, "a", 2, 10, load());
    await service.getCached(cacheKey, "c", 2, 10, load());

    expect(stored().map((i) => i.key)).toEqual(["a", "c"]);
  });

  it("understands the date strings written by older versions", async () => {
    localStorage.setItem(
      cacheKey,
      JSON.stringify([
        { key: "fresh", data: "cached", timestamp: new Date().toJSON() },
        { key: "old", data: "cached", timestamp: new Date(2020, 0, 1).toJSON() },
      ])
    );

    expect(await service.getCached(cacheKey, "fresh", 10, 10, load("loaded"))).toBe("cached");
    expect(await service.getCached(cacheKey, "old", 10, 10, load("loaded"))).toBe("loaded");
    expect(calls).toBe(1);
  });

  // a report FFLogs is still processing must not be kept: Try again has to ask FFLogs again
  it("does not cache an item the caller does not want kept", async () => {
    const keep = (data: { processing?: boolean }) => !data.processing;

    const first = await service.getCached(cacheKey, "report", 10, 10, load({ processing: true }), keep);
    const second = await service.getCached(cacheKey, "report", 10, 10, load({ fights: [] }), keep);
    const third = await service.getCached(cacheKey, "report", 10, 10, load({ processing: true }), keep);

    expect(first).toEqual({ processing: true });
    expect(second).toEqual({ fights: [] });
    expect(third).toEqual({ fights: [] });
    expect(calls).toBe(2);
  });

  it("keeps the other items that are still fresh", async () => {
    await service.getCached(cacheKey, "a", 10, 10, load());
    await service.getCached(cacheKey, "b", 10, 10, load());

    expect(stored().map((i) => i.key)).toEqual(["a", "b"]);
  });

  it("keeps no more items than asked", async () => {
    await service.getCached(cacheKey, "a", 2, 10, load());
    await service.getCached(cacheKey, "b", 2, 10, load());
    await service.getCached(cacheKey, "c", 2, 10, load());

    expect(stored().map((i) => i.key)).toEqual(["b", "c"]);
  });

  it("drops the oldest items when the cache would take too much of the storage", async () => {
    const big = "x".repeat(900 * 1000);
    await service.getCached(cacheKey, "a", 10, 10, load(big));
    await service.getCached(cacheKey, "b", 10, 10, load(big));
    await service.getCached(cacheKey, "c", 10, 10, load(big));

    expect(stored().map((i) => i.key)).toEqual(["b", "c"]);
  });

  it("returns an item too large to cache without storing it", async () => {
    const huge = "x".repeat(2100 * 1000);

    expect(await service.getCached(cacheKey, "a", 10, 10, load(huge))).toBe(huge);
    expect(stored()).toEqual([]);
  });
});

describe("FFLogsService.getEvents", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  // older versions cached boss-only and untranslated events under the bare code and
  // instance too, so such an entry may hold other events than a full translated import needs
  it("does not take the events older versions cached under the bare report and fight", async () => {
    localStorage.setItem(
      "events_cache",
      JSON.stringify([{ key: "abc1", data: [{ type: "boss only" }], timestamp: new Date().toJSON() }])
    );
    const settings = { load: () => ({ fflogsImport: { translate: true } }) } as unknown as SettingsService;
    const service = new FFLogsService(null, null, settings, new LocalStorageService(), null);
    // a report without the fight: nothing is loaded from FFLogs
    jest.spyOn(service as any, "getReport").mockResolvedValue({ fights: [], friendlies: [], friendlyPets: [], abilities: [], friendlyIds: [] });

    const parser = await service.getEvents("abc", 1, {}, () => {});

    expect(parser.events).toBeNull();
  });
});

/** An HttpClient that answers each url with what `answers` gives for it, and notes the calls. */
function fakeHttp(answers: (method: string, url: string, body?: unknown) => Observable<unknown>) {
  const calls: { method: string; url: string; body?: unknown; headers?: unknown }[] = [];
  const http = {
    get: (url: string, options?: { headers?: unknown }) => {
      calls.push({ method: "GET", url, headers: options?.headers });
      return answers("GET", url);
    },
    post: (url: string, body: unknown, options?: { headers?: unknown }) => {
      calls.push({ method: "POST", url, body, headers: options?.headers });
      return answers("POST", url, body);
    },
  };
  return { http: http as any, calls };
}

const unauthorized = () => throwError(() => new HttpErrorResponse({ status: 401 }));

// a made-up report: two players, a boss, one fight
const report = {
  code: "AbCdEfGh12345678",
  title: "Test",
  startTime: 1000,
  endTime: 900000,
  zone: { id: 1, name: "Zone" },
  fights: [{ id: 1, encounterID: 10, name: "Boss", startTime: 1000, endTime: 61000, kill: true, friendlyPlayers: [1, 2], enemyNPCs: [{ id: 3, gameID: 900 }] }],
  masterData: {
    lang: "en",
    abilities: [{ gameID: 100, name: "Attack", icon: "a.png", type: "128" }],
    actors: [
      { id: 1, gameID: 0, name: "Player A", type: "Player", subType: "WhiteMage" },
      { id: 2, gameID: 0, name: "Player B", type: "Player", subType: "Paladin" },
      { id: 3, gameID: 900, name: "Boss", type: "NPC", subType: "Boss" },
    ],
  },
};
const settingsWith = (translate = true) =>
  ({ load: () => ({ fflogsImport: { translate } }) }) as unknown as SettingsService;
const jobRegistry = { getJobs: () => [], getJob: () => null } as any;

describe("FFLogsService, through the site's server", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("reads the events of a fight page by page, with the header the server asks for", async () => {
    const pages = [
      { data: [{ timestamp: 2000, type: "cast", sourceID: 3, targetID: 1, abilityGameID: 100 }], nextPageTimestamp: 30000 },
      { data: [], nextPageTimestamp: 40000 },
      { data: [{ timestamp: 50000, type: "damage", sourceID: 3, targetID: 2, abilityGameID: 100 }], nextPageTimestamp: null },
    ];
    const { http, calls } = fakeHttp((method, url) =>
      method === "GET" ? of(report) : of(pages.shift()));
    const service = new FFLogsService(jobRegistry, http, settingsWith(), new LocalStorageService(), null);
    const progress: number[] = [];

    const parser = await service.getEvents("AbCdEfGh12345678", 1, {}, p => progress.push(p));

    const posts = calls.filter(c => c.method === "POST");
    expect(posts.map(c => (c.body as { start: number }).start)).toEqual([1000, 30000, 40000]);
    expect(posts.every(c => (c.body as { resources: boolean }).resources)).toBe(true);
    expect(calls.every(c => (c.headers as Record<string, string>)["X-FTL-Request"] === "1")).toBe(true);
    expect(parser.events.map((e: any) => [e.ability.name, e.sourceIsFriendly, e.targetIsFriendly]))
      .toEqual([["Attack", false, true], ["Attack", false, true]]);
    expect(progress[progress.length - 1]).toBe(1);
  });

  describe("the events of one player for the rotation import", () => {
    // the pull starts 1 s into the report: reading starts at the report's start, not before it
    const pages = () => ({
      party: [
        { data: [{ timestamp: 900, type: "cast", sourceID: 1, targetID: 3, abilityGameID: 100 }], nextPageTimestamp: 30000 },
        {
          data: [
            { timestamp: 31000, type: "cast", sourceID: 2, targetID: 3, abilityGameID: 100 },
            { timestamp: 32000, type: "cast", sourceID: 2, targetID: 2, abilityGameID: 7436 },
            { timestamp: 33000, type: "applybuff", sourceID: 1, targetID: 1, abilityGameID: 1000049 },
          ],
          nextPageTimestamp: null,
        },
      ],
      enemies: [{ data: [{ timestamp: 40000, type: "targetabilityupdate", sourceID: 3, targetable: 0 }], nextPageTimestamp: null }],
    });

    it("reads the party's and the enemies' events from before the pull, page by page, and keeps what the import reads", async () => {
      const answers = pages();
      const { http, calls } = fakeHttp((method, url, body) =>
        method === "GET" ? of(report) : of(((body as { hostility?: string }).hostility === "enemies" ? answers.enemies : answers.party).shift()));
      const service = new FFLogsService(jobRegistry, http, settingsWith(false), new LocalStorageService(), null);
      const progress: number[] = [];

      const events = await service.getPlayerEvents("AbCdEfGh12345678", 1, 1, (p) => progress.push(p));

      const posts = calls.filter((c) => c.method === "POST").map((c) => c.body as Record<string, unknown>);
      expect(posts.map((b) => [b.fight, b.start, b.end, b.hostility])).toEqual([[1, 0, 61000, undefined], [1, 30000, 61000, undefined], [1, 0, 61000, "enemies"]]);
      expect(posts[0].filter).toContain("'begincast', 'cast', 'combatantinfo'");
      expect(posts[0].filter).toContain("1000049");
      expect(posts[2].filter).toContain("targetabilityupdate");
      // translated whatever the plan import's setting, and without the actors' HP
      expect(posts.every((b) => b.translate === true && b.resources === false)).toBe(true);
      // the player's own, the party's buffs, the enemies' targetability; not another player's other casts
      expect(events.map((e: any) => [e.type, e.sourceID, e.ability?.guid])).toEqual([
        ["cast", 1, 100], ["cast", 2, 7436], ["applybuff", 1, 1000049], ["targetabilityupdate", 3, undefined],
      ]);
      expect(progress[progress.length - 1]).toBe(1);
    });

    it("keeps them under a key of their own, apart from the plan import's events", async () => {
      const answers = pages();
      const { http, calls } = fakeHttp((method, url, body) =>
        method === "GET" ? of(report) : of(((body as { hostility?: string }).hostility === "enemies" ? answers.enemies : answers.party).shift()));
      const service = new FFLogsService(jobRegistry, http, settingsWith(), new LocalStorageService(), null);

      const first = await service.getPlayerEvents("AbCdEfGh12345678", 1, 1, () => {});
      const second = await service.getPlayerEvents("AbCdEfGh12345678", 1, 1, () => {});

      expect(second).toEqual(first);
      expect(calls.filter((c) => c.method === "POST").length).toBe(3);
      const keys = (JSON.parse(localStorage.getItem("events_cache")) as { key: string }[]).map((i) => i.key);
      expect(keys).toEqual(["rotation1:AbCdEfGh12345678:1:1"]);
    });

    it("reads nothing for a pull the report does not have", async () => {
      const { http, calls } = fakeHttp(() => of(report));
      const service = new FFLogsService(jobRegistry, http, settingsWith(), new LocalStorageService(), null);

      expect(await service.getPlayerEvents("AbCdEfGh12345678", 9, 1, () => {})).toEqual([]);
      expect(calls.filter((c) => c.method === "POST")).toEqual([]);
    });
  });

  describe("the pulls of the report statistics", () => {
    // a made-up report: a tank and a healer, three pulls of one boss
    const statsReport = (live = false) => ({
      ...report,
      fights: [
        { id: 1, encounterID: 10, name: "Boss", startTime: 1000, endTime: 61000, kill: false, friendlyPlayers: [1, 2], enemyNPCs: [{ id: 3, gameID: 900 }] },
        { id: 2, encounterID: 10, name: "Boss", startTime: 70000, endTime: 190000, kill: true, friendlyPlayers: [1, 2], enemyNPCs: [{ id: 3, gameID: 900 }] },
        { id: 3, encounterID: 10, name: "Boss", startTime: 200000, endTime: 260000, kill: false, inProgress: live, friendlyPlayers: [1, 2], enemyNPCs: [{ id: 3, gameID: 900 }] },
      ],
      masterData: {
        lang: "en",
        abilities: [
          { gameID: 7531, name: "Rampart", icon: "r.png", type: "1" },
          { gameID: 16536, name: "Temperance", icon: "t.png", type: "1" },
          { gameID: 900, name: "Big Hit", icon: "b.png", type: "128" },
        ],
        actors: [
          { id: 1, gameID: 11, name: "Tank Player", type: "Player", subType: "Warrior" },
          { id: 2, gameID: 12, name: "Heal Player", type: "Player", subType: "WhiteMage" },
          { id: 3, gameID: 900, name: "Boss", type: "NPC", subType: "Boss" },
        ],
      },
    });
    const events = [
      { timestamp: 11000, fight: 1, type: "cast", sourceID: 1, targetID: 1, abilityGameID: 7531 },
      { timestamp: 41000, fight: 1, type: "death", sourceID: -1, targetID: 2, abilityGameID: 0, killingAbilityGameID: 900 },
      { timestamp: 80000, fight: 2, type: "cast", sourceID: 1, targetID: 1, abilityGameID: 7531 },
      { timestamp: 205000, fight: 3, type: "cast", sourceID: 2, targetID: 2, abilityGameID: 16536 },
      // the boss dying is no death of a player
      { timestamp: 189000, fight: 2, type: "death", sourceID: -1, targetID: 3 },
      { timestamp: 16500, fight: 1, type: "cast", sourceID: 3, targetID: 1, abilityGameID: 900 },
    ];
    const answering = (live = false) =>
      fakeHttp((method, url, body) => {
        if (method === "GET") {
          return of(statsReport(live));
        }
        const fights = (body as { fights: number[] }).fights;
        return of({ data: events.filter((e) => fights.includes(e.fight)), nextPageTimestamp: null });
      });
    const registry = () => new FFXIVJobRegistryService();
    const posts = (calls: { method: string; body?: unknown }[]) =>
      calls.filter((c) => c.method === "POST").map((c) => c.body as Record<string, any>);
    const at = (seconds: number) => startOffsetConst + seconds * 1000;

    it("reads the pulls not cached in one query of their events, with the enemies' casts but not their hits", async () => {
      const { http, calls } = answering();
      const service = new FFLogsService(registry(), http, settingsWith(), new LocalStorageService(), null);
      const progress: number[] = [];

      const pulls = await service.getPullsForStats("AbCdEfGh12345678", [1, 2, 3], (p) => progress.push(p));

      const [post] = posts(calls);
      expect(posts(calls)).toHaveLength(1);
      expect([post.fights, post.fight, post.start, post.end]).toEqual([[1, 2, 3], undefined, 1000, 260000]);
      expect(post.filter).toContain("type in ('death')");
      expect(post.filter).toContain("type in ('cast') and source.id in (900)");
      expect(post.filter).not.toContain("type in ('cast', 'damage') and source.id in (900)");
      expect(pulls.map((p) => [p.fight, p.kill, p.durationMs])).toEqual([[1, false, 60000], [2, true, 120000], [3, false, 60000]]);
      expect(pulls[0].casts).toEqual([{ player: "Tank Player", job: "WAR", ability: "Rampart", at: at(10) }]);
      expect(pulls.map((p) => p.bossCasts)).toEqual([
        { names: ["Big Hit"], casts: [[0, 15000]] },
        { names: [], casts: [] },
        { names: [], casts: [] },
      ]);
      expect(pulls[0].deaths).toEqual([{ player: "Heal Player", job: "WHM", at: at(40), ability: "Big Hit" }]);
      expect(pulls[1].deaths).toEqual([]);
      expect(pulls[2].casts.map((c) => c.ability)).toEqual(["Temperance"]);
      expect(progress[progress.length - 1]).toBe(1);
    });

    it("keeps a summary per pull, never the events, and asks only for the pulls it does not have", async () => {
      const { http, calls } = answering();
      const service = new FFLogsService(registry(), http, settingsWith(), new LocalStorageService(), null);

      const first = await service.getPullsForStats("AbCdEfGh12345678", [1, 2], () => {});
      const again = await service.getPullsForStats("AbCdEfGh12345678", [2, 1], () => {});
      expect(posts(calls)).toHaveLength(1);
      expect(again).toEqual([first[1], first[0]]);

      // a pull the report does not have is left out
      const more = await service.getPullsForStats("AbCdEfGh12345678", [1, 3, 9], () => {});
      expect(posts(calls).map((b) => [b.fights, b.start, b.end])).toEqual([[[1, 2], 1000, 190000], [[3], 200000, 260000]]);
      expect(more.map((p) => p.fight)).toEqual([1, 3]);

      const kept = JSON.parse(localStorage.getItem("pullstats_cache")) as { key: string; data: PackedPullSummary }[];
      expect(kept.map((i) => i.key).sort()).toEqual(["stats3:AbCdEfGh12345678:1", "stats3:AbCdEfGh12345678:2", "stats3:AbCdEfGh12345678:3"]);
      // packed: a cast is numbers, its time in seconds from the pull
      const one = kept.find((i) => i.data.fight === 1).data;
      expect([one.who[0], one.abilities, one.casts]).toEqual([["Tank Player", "WAR"], ["Rampart"], [[0, 0, 10]]]);
      expect(unpackPullSummary(one)).toEqual(first[0]);
      // the events cache of the plan import is not touched
      expect(localStorage.getItem("events_cache")).toBeNull();
    });

    // a summary of an older version has no casts of the boss, or is not packed
    it("reads a pull again that an older version kept, and drops what it kept", async () => {
      localStorage.setItem(
        "pullstats_cache",
        JSON.stringify(
          ["stats1:AbCdEfGh12345678:1", "stats2:AbCdEfGh12345678:1", "stats2:AbCdEfGh12345678:7"].map((key) => ({ key, data: { fight: 1, casts: [] }, timestamp: Date.now() }))
        )
      );
      const { http, calls } = answering();
      const service = new FFLogsService(registry(), http, settingsWith(), new LocalStorageService(), null);

      const [pull] = await service.getPullsForStats("AbCdEfGh12345678", [1], () => {});

      expect(posts(calls)).toHaveLength(1);
      expect(pull.bossCasts.names).toEqual(["Big Hit"]);
      const keys = (JSON.parse(localStorage.getItem("pullstats_cache")) as { key: string }[]).map((i) => i.key);
      expect(keys).toEqual(["stats3:AbCdEfGh12345678:1"]);
    });

    it("reads a pull again whose kept entry is broken, and only that one", async () => {
      const { http, calls } = answering();
      const service = new FFLogsService(registry(), http, settingsWith(), new LocalStorageService(), null);
      const first = await service.getPullsForStats("AbCdEfGh12345678", [1, 2], () => {});
      const kept = JSON.parse(localStorage.getItem("pullstats_cache")) as { key: string; data: PackedPullSummary }[];

      for (const broken of [undefined, null, "text", {}, { ...kept[0].data, who: [] }]) {
        localStorage.setItem("pullstats_cache", JSON.stringify([{ ...kept[0], data: broken }, kept[1]]));
        calls.length = 0;

        expect(await service.getPullsForStats("AbCdEfGh12345678", [1, 2], () => {})).toEqual(first);
        expect(posts(calls).map((b) => b.fights)).toEqual([[1]]);
        // kept whole again
        expect(await service.getPullsForStats("AbCdEfGh12345678", [1, 2], () => {})).toEqual(first);
        expect(posts(calls)).toHaveLength(1);
      }
    });

    it("keeps thirty long kills of a full party, and reads none of them again", async () => {
      const count = 30;
      const length = LONG_PULL_SECONDS * 1000;
      const start = (fight: number) => (fight - 1) * (length + 10000);
      const uses = longPullUses();
      const abilities = [...new Set(uses.map((u) => u.ability))];
      // the event an ability is found by: its cast, or the status it puts on its player
      const eventOf = new Map(
        abilities.map((ability, i) => {
          const { abilities: ids, buffs } = ability.detectStrategy.deps;
          const id = ids[0] ?? buffs[0];
          const type = ids.length
            ? "cast"
            : ["applybuff", "removebuff"].find((t) =>
                ability.detectStrategy.process({ type: t, timestamp: 0, sourceID: 1, targetID: 1, ability: { guid: id, name: "" } } as any)
              );
          return [ability, { id, type, i }];
        })
      );
      const boss = { id: 99, gameID: 900 };
      const longReport = {
        ...statsReport(),
        fights: Array.from({ length: count }, (_, i) => ({
          id: i + 1, encounterID: 10, name: "Boss", startTime: start(i + 1), endTime: start(i + 1) + length, kill: true,
          friendlyPlayers: longPullPlayers.map((_p, n) => n + 1), enemyNPCs: [boss],
        })),
        masterData: {
          lang: "en",
          abilities: [
            ...abilities.map((a) => ({ gameID: eventOf.get(a).id, name: a.name, icon: "x.png", type: "1" })),
            ...longPullBossNames.map((name, i) => ({ gameID: 500000 + i, name, icon: "x.png", type: "1024" })),
          ],
          actors: [
            ...longPullPlayers.map(({ name, type }, n) => ({ id: n + 1, gameID: 10 + n, name, type: "Player", subType: type })),
            { ...boss, name: "Boss", type: "NPC", subType: "Boss" },
          ],
        },
      };
      const { http, calls } = fakeHttp((method, _url, body) =>
        method === "GET"
          ? of(longReport)
          : of({
              data: (body as { fights: number[] }).fights.flatMap((fight) => [
                ...uses.map(({ player, ability, seconds }) => ({
                  timestamp: start(fight) + seconds * 1000, fight, type: eventOf.get(ability).type,
                  sourceID: player + 1, targetID: player + 1, abilityGameID: eventOf.get(ability).id,
                })),
                ...longPullBossCasts.map(({ name, seconds }) => ({
                  timestamp: start(fight) + seconds * 1000, fight, type: "cast", sourceID: boss.id, targetID: 1, abilityGameID: 500000 + name,
                })),
              ]),
              nextPageTimestamp: null,
            })
      );
      const service = new FFLogsService(registry(), http, settingsWith(), new LocalStorageService(), null);
      const fights = longReport.fights.map((f) => f.id);

      const first = await service.getPullsForStats("AbCdEfGh12345678", fights, () => {});

      const stored = localStorage.getItem("pullstats_cache");
      expect(JSON.parse(stored)).toHaveLength(count);
      expect(stored.length).toBeLessThan(1000 * 1000);
      // as they are in memory they would not fit by far
      expect(JSON.stringify(first).length).toBeGreaterThan(4 * 1000 * 1000);

      expect(await service.getPullsForStats("AbCdEfGh12345678", fights, () => {})).toEqual(first);
      expect(posts(calls)).toHaveLength(1);
    });

    it("needs little of its share of the storage for the boss's casts of thirty long kills", async () => {
      const count = 30;
      const kill = fixture.kills[1];
      const casts = kill.attacks.filter(([, kind]) => kind === 0);
      const length = kill.seconds * 1000;
      const start = (fight: number) => (fight - 1) * (length + 10000);
      const long = statsReport();
      const longReport = {
        ...long,
        fights: Array.from({ length: count }, (_, i) => ({ ...long.fights[0], id: i + 1, startTime: start(i + 1), endTime: start(i + 1) + length })),
        masterData: {
          ...long.masterData,
          abilities: [...long.masterData.abilities, ...fixture.names.map((name, i) => ({ gameID: 5000 + i, name, icon: "x.png", type: "1024" }))],
        },
      };
      const { http, calls } = fakeHttp((method, _url, body) =>
        method === "GET"
          ? of(longReport)
          : of({
              data: (body as { fights: number[] }).fights.flatMap((fight) =>
                casts.map(([name, , s]) => ({ timestamp: start(fight) + s * 1000 + 123, fight, type: "cast", sourceID: 3, targetID: 1, abilityGameID: 5000 + name }))
              ),
              nextPageTimestamp: null,
            })
      );
      const service = new FFLogsService(registry(), http, settingsWith(), new LocalStorageService(), null);
      const fights = longReport.fights.map((f) => f.id);

      const pulls = await service.getPullsForStats("AbCdEfGh12345678", fights, () => {});

      // fewer than the fixture's 272: its times are whole seconds, so casts it has a second apart are one here
      expect(pulls[0].bossCasts.casts.length).toBeGreaterThan(200);
      expect(pulls[0].bossCasts.casts.every(([name, ms]) => pulls[0].bossCasts.names[name] && ms % 1000 === 0)).toBe(true);
      const stored = localStorage.getItem("pullstats_cache");
      expect(JSON.parse(stored)).toHaveLength(count);
      // what the boss's casts take of the 1,000,000 characters: these pulls have no casts of the party
      expect(JSON.stringify(pulls[0].bossCasts).length).toBeLessThan(4000);
      expect(stored.length).toBeLessThan(150 * 1000);
      await service.getPullsForStats("AbCdEfGh12345678", fights, () => {});
      expect(posts(calls)).toHaveLength(1);
    });

    it("does not keep a pull still being logged", async () => {
      const { http, calls } = answering(true);
      const service = new FFLogsService(registry(), http, settingsWith(), new LocalStorageService(), null);

      await service.getPullsForStats("AbCdEfGh12345678", [2, 3], () => {});
      await service.getPullsForStats("AbCdEfGh12345678", [2, 3], () => {});

      expect(posts(calls).map((b) => b.fights)).toEqual([[2, 3], [3]]);
    });
  });

  it("stops reading pages that do not move on", async () => {
    const { http, calls } = fakeHttp(method =>
      method === "GET" ? of(report) : of({ data: [], nextPageTimestamp: 1000 }));
    const service = new FFLogsService(jobRegistry, http, settingsWith(), new LocalStorageService(), null);

    await service.getEvents("AbCdEfGh12345678", 1, {}, () => {});

    expect(calls.filter(c => c.method === "POST").length).toBe(1);
  });

  it("asks to connect FFLogs when the server has no token, then tries again", async () => {
    let connected = false;
    const { http, calls } = fakeHttp(() => connected ? of(report) : unauthorized());
    const auth = {
      markDisconnected: jest.fn(),
      askToConnect: jest.fn(async () => connected = true),
    } as unknown as FFLogsAuthService;
    const service = new FFLogsService(jobRegistry, http, settingsWith(), new LocalStorageService(), auth);

    const fights = await service.getFight("AbCdEfGh12345678");

    expect(fights.fights.length).toBe(1);
    expect(auth.markDisconnected).toHaveBeenCalled();
    expect(auth.askToConnect).toHaveBeenCalledTimes(1);
    expect(calls.length).toBe(2);
  });

  it("fails with FFLogsNotConnectedError when the user does not connect", async () => {
    const { http } = fakeHttp(() => unauthorized());
    const auth = { markDisconnected: jest.fn(), askToConnect: jest.fn(async () => false) } as unknown as FFLogsAuthService;
    const service = new FFLogsService(jobRegistry, http, settingsWith(), new LocalStorageService(), auth);

    await expect(service.getFight("AbCdEfGh12345678")).rejects.toBeInstanceOf(FFLogsNotConnectedError);
  });

  it("passes on other errors as they are", async () => {
    const { http } = fakeHttp(() => throwError(() => new HttpErrorResponse({ status: 404 })));
    const auth = { markDisconnected: jest.fn(), askToConnect: jest.fn() } as unknown as FFLogsAuthService;
    const service = new FFLogsService(jobRegistry, http, settingsWith(), new LocalStorageService(), auth);

    await expect(service.getFight("AbCdEfGh12345678")).rejects.toMatchObject({ status: 404 });
    expect(auth.askToConnect).not.toHaveBeenCalled();
  });

  it("does not keep the fights of a report still being logged", async () => {
    const live = { ...report, fights: [{ ...report.fights[0], inProgress: true }] };
    const { http, calls } = fakeHttp(() => of(live));
    const service = new FFLogsService(jobRegistry, http, settingsWith(), new LocalStorageService(), null);

    await service.getFight("AbCdEfGh12345678");
    await service.getFight("AbCdEfGh12345678");

    expect(calls.length).toBe(2);
  });

  it("gives the zones in v1 shape and keeps them for a day", async () => {
    const zones = [{ id: 1, name: "Zone", frozen: false, encounters: [{ id: 10, name: "Boss" }], partitions: [{ id: 1, name: "Patch 1", compactName: "1", default: true }] }];
    const { http, calls } = fakeHttp(() => of(zones));
    const service = new FFLogsService(null, http, null, new LocalStorageService(), null);

    const first = await firstValueFrom(service.getZones());
    const second = await firstValueFrom(service.getZones());

    expect(first[0].partitions).toEqual([{ name: "Patch 1", compact: "1", default: true }]);
    expect(second).toEqual(first);
    expect(calls.length).toBe(1);
  });

  it("turns a zone without lists into empty ones", () => {
    expect(toZone({ id: 2, name: "Z", frozen: true })).toEqual({ id: 2, name: "Z", frozen: true, encounters: [], brackets: null, partitions: [] });
  });

  it("lists the characters of the account with their server and region", async () => {
    const { http } = fakeHttp(() => of([
      { id: 5, name: "Char A", hidden: false, server: { slug: "world", name: "World", region: { slug: "eu", compactName: "EU" } } },
      { id: 6, name: "Char B", hidden: true, server: null },
    ]));
    const service = new FFLogsService(null, http, null, new LocalStorageService(), null);

    expect(await firstValueFrom(service.getCharacters())).toEqual([
      { id: 5, name: "Char A", server: "World", region: "EU", hidden: false },
      { id: 6, name: "Char B", server: "", region: "", hidden: true },
    ]);
  });

  it("asks the parses of a character by its FFLogs id", async () => {
    const { http, calls } = fakeHttp(() => of([]));
    const service = new FFLogsService(null, http, null, new LocalStorageService(), null);

    await firstValueFrom(service.getParses({ id: 5 }));

    expect(calls.map(c => c.url)).toEqual(["/api/fflogs/parses?characterId=5"]);
  });
});
