import * as FF from "../../src/core/FFLogs";
import { Deps, run, SeedFiles } from "./cli";
import { BossSeed } from "./seed";

const answer = (status: number, body?: unknown) =>
  ({
    status,
    ok: status >= 200 && status < 300,
    headers: { get: () => null as string | null },
    json: async () => body,
    text: async () => (body === undefined ? "" : JSON.stringify(body)),
  }) as unknown as Response;

const seed = (ref: number, boss: string): BossSeed => ({
  version: 1,
  game: "ffxiv",
  ref,
  boss,
  zone: { id: 73, name: "AAC Heavyweight" },
  difficulty: 101,
  collectedAt: "2026-12-12T13:00:00.000Z",
  kills: [{ report: "mVCt9aDdzq2Q8BLJ", fight: 3, seconds: 606, attacks: 1 }],
  catalog: { attacks: [{ name: "Killer Voice", hitPattern: "raidwide" }] },
  template: { length: "00:11", data: { attacks: [{ id: "b1", ability: { name: "Killer Voice", offset: "00:11" } }], downTimes: [] } },
});

/** The files of a run, kept in memory. */
function memory(initial: Record<string, unknown> | null = {}) {
  const written: Record<string, BossSeed> = {};
  const files: SeedFiles = {
    where: (out) => "/work/" + out,
    has: async (_out, _game, ref) => !!initial && `${ref}.json` in initial,
    write: async (_out, _game, ref, value) => void (written[`${ref}.json`] = value),
    read: async () => (initial ? Object.entries(initial).map(([name, value]) => ({ name, value })) : null),
  };
  return { files, written };
}

/** FFLogs with one zone of two bosses; boss 102 has one kill, boss 101 none. */
function fflogs(options: { spent?: number } = {}) {
  const queries: string[] = [];
  const fetcher = async (url: string, init: RequestInit): Promise<Response> => {
    if (url.endsWith("/oauth/token")) {
      return answer(200, { access_token: "token" });
    }
    const { query, variables } = JSON.parse(String(init.body)) as { query: string; variables: Record<string, number> };
    queries.push(query);
    if (query.includes("rateLimitData")) {
      return answer(200, {
        data: { rateLimitData: { limitPerHour: 3600, pointsSpentThisHour: options.spent ?? 10, pointsResetIn: 900 } },
      });
    }
    if (query.includes("zones {")) {
      return answer(200, {
        data: {
          worldData: {
            zones: [
              {
                id: 73,
                name: "AAC Heavyweight",
                frozen: false,
                brackets: { min: 7, max: 7.4, bucket: 0.1, type: "Patch" },
                difficulties: [{ id: 101, name: "Savage", sizes: [8] }],
                encounters: [
                  { id: 101, name: "Vamp Fatale" },
                  { id: 102, name: "Red Hot and Deep Blue" },
                ],
              },
            ],
          },
        },
      });
    }
    if (query.includes("fightRankings")) {
      const kills = variables.id === 102 && variables.page === 1
        ? [{ duration: 60000, report: { code: "mVCt9aDdzq2Q8BLJ", fightID: 3 } }]
        : [];
      return answer(200, { data: { worldData: { encounter: { fightRankings: { hasMorePages: false, rankings: kills } } } } });
    }
    if (query.includes("masterData")) {
      return answer(200, {
        data: {
          reportData: {
            report: {
              code: "mVCt9aDdzq2Q8BLJ",
              visibility: "public",
              fights: [{ id: 3, encounterID: 102, difficulty: 101, kill: true, startTime: 1000, endTime: 61000, friendlyPlayers: [1] }],
              masterData: {
                abilities: [{ gameID: 900, name: "Blow", icon: "", type: String(FF.AbilityType.MAGICAL_DIRECT) }],
                actors: [
                  { id: 1, gameID: 0, type: "Player", subType: "Warrior" },
                  { id: 10, gameID: 5000, type: "NPC", subType: "Boss" },
                ],
              },
            },
          },
        },
      });
    }
    return answer(200, {
      data: {
        reportData: {
          report: {
            events: {
              data: [{ timestamp: 11000, type: "damage", sourceID: 10, targetID: 1, abilityGameID: 900, unmitigatedAmount: 5000, targetResources: { maxHitPoints: 100000 } }],
              nextPageTimestamp: null,
            },
          },
        },
      },
    });
  };
  return { fetcher: fetcher as unknown as typeof fetch, queries };
}

const FFLOGS = { FFLOGS_CLIENT_ID: "id", FFLOGS_CLIENT_SECRET: "secret" };
const SITE = { FTL_USER: "FightTimeLine", FTL_PASSWORD: "password" };

async function start(argv: string[], env: Record<string, string>, deps: Partial<Deps> = {}) {
  const out: string[] = [];
  const errors: string[] = [];
  const code = await run(
    argv,
    env,
    { log: (text) => void out.push(text), error: (text) => void errors.push(text) },
    { files: memory().files, uuid: () => "uuid", sleep: async () => undefined, ...deps }
  );
  return { code, out, errors };
}

describe("the script", () => {
  it("prints the help", async () => {
    const { code, out } = await start(["help"], {});

    expect(code).toBe(0);
    expect(out[0]).toContain("collect");
  });

  it("answers 2 for a command line it cannot read", async () => {
    const { code, errors } = await start(["collect"], FFLOGS);

    expect(code).toBe(2);
    expect(errors[0]).toContain("needs the bosses to read");
  });

  it("names the variable that is missing", async () => {
    const { code, errors } = await start(["collect", "--current"], { FFLOGS_CLIENT_ID: "id" });

    expect(code).toBe(2);
    expect(errors).toEqual(["FFLOGS_CLIENT_SECRET is not set in the environment"]);
  });
});

describe("collect", () => {
  it("writes a file for a boss with a kill, and says so for one without", async () => {
    const { files, written } = memory();
    const { fetcher } = fflogs();

    const { code, out } = await start(["collect", "--zones", "73"], FFLOGS, { files, fetch: fetcher });

    expect(code).toBe(0);
    expect(Object.keys(written)).toEqual(["102.json"]);
    expect(written["102.json"]).toEqual(
      expect.objectContaining({
        ref: 102,
        boss: "Red Hot and Deep Blue",
        kills: [{ report: "mVCt9aDdzq2Q8BLJ", fight: 3, seconds: 60, attacks: 1 }],
        catalog: { attacks: [{ name: "Blow", type: 2, hitPattern: "raidwide", rawDamage: 5000 }] },
      })
    );
    expect(written["102.json"].template.data.attacks[0].id).toBe("buuid|1");
    expect(out).toEqual(
      expect.arrayContaining([
        "2 bosses to read, 5 kills each, into /work/fflogs-seed",
        "  no kills in FFLogs' rankings",
        "  1 kills, the longest 1:00: 1 attacks in the catalog, 1 in the template",
      ])
    );
    expect(out[out.length - 1]).toContain("Done: 1 written, 0 had a file, 1 without a kill to read");
  });

  it("leaves a boss that has a file alone, and reads it again with --force", async () => {
    const kept = fflogs();
    const again = fflogs();
    const before = { "102.json": seed(102, "Red Hot and Deep Blue") };

    const first = memory(before);
    const skipped = await start(["collect", "--encounters", "102"], FFLOGS, { files: first.files, fetch: kept.fetcher });
    const second = memory(before);
    await start(["collect", "--encounters", "102", "--force"], FFLOGS, { files: second.files, fetch: again.fetcher });

    expect(skipped.out).toContain("102 Red Hot and Deep Blue: has a file already (--force reads it again)");
    expect(first.written).toEqual({});
    expect(kept.queries.some((q) => q.includes("fightRankings"))).toBe(false);
    expect(Object.keys(second.written)).toEqual(["102.json"]);
  });

  it("answers 2 for a boss FFLogs does not have", async () => {
    const { code, errors } = await start(["collect", "--encounters", "999"], FFLOGS, { fetch: fflogs().fetcher });

    expect(code).toBe(2);
    expect(errors[0]).toContain("no boss with the id 999");
  });

  it("stops with 3 when the hour's points are spent and it may not wait", async () => {
    const { files, written } = memory();

    const { code, errors } = await start(["collect", "--encounters", "102", "--no-wait"], FFLOGS, {
      files,
      fetch: fflogs({ spent: 3590 }).fetcher,
    });

    expect(code).toBe(3);
    expect(errors[0]).toContain("they come back in 15 min");
    expect(written).toEqual({});
  });
});

describe("publish", () => {
  /** The site: signs in, has no catalogs and no templates, and takes what is saved. */
  function site(catalogAnswer: () => Response = () => answer(200, { id: "c1" })) {
    const calls: { path: string; body?: Record<string, unknown> }[] = [];
    const fetcher = async (url: string, init: RequestInit): Promise<Response> => {
      const path = url.replace("https://site.example", "");
      calls.push({ path, body: init.body ? JSON.parse(String(init.body)) : undefined });
      if (path === "/api/token/createToken") {
        return answer(200, { token: "jwt" });
      }
      if (path === "/api/catalogs" && init.method === "POST") {
        return catalogAnswer();
      }
      return answer(200, init.method === "GET" ? [] : {});
    };
    return { fetcher: fetcher as unknown as typeof fetch, calls };
  }

  const stored = {
    "101.json": seed(101, "Vamp Fatale"),
    "102.json": seed(102, "Red Hot and Deep Blue"),
    "103.json": { version: 1, something: "else" },
    "notes.json": { mine: true },
  };

  it("saves a catalog and a boss template for each boss's file, and leaves out what is not one", async () => {
    const { fetcher, calls } = site();

    const { code, out, errors } = await start(["publish", "--site", "https://site.example"], SITE, {
      files: memory(stored).files,
      fetch: fetcher,
    });

    expect(code).toBe(0);
    expect(errors).toEqual(["103.json: not a boss's file, left out"]);
    expect(out).toEqual([
      "2 bosses for https://site.example as FightTimeLine, public",
      "101 Vamp Fatale: catalog made, boss template made",
      "102 Red Hot and Deep Blue: catalog made, boss template made",
    ]);
    expect(calls.map((c) => c.path)).toEqual([
      "/api/token/createToken",
      "/api/catalogs/mine/ffxiv",
      "/api/catalogs",
      "/api/data/bosses/101/ffxiv",
      "/api/data/saveBoss",
      "/api/catalogs",
      "/api/data/bosses/102/ffxiv",
      "/api/data/saveBoss",
    ]);
    expect(calls[2].body).toEqual(expect.objectContaining({ name: "Vamp Fatale (FFLogs kills)", ref: 101, isPrivate: false }));
    // the password goes to the site's sign-in and nowhere else
    expect(calls.filter((c) => JSON.stringify(c.body || {}).includes("password"))).toHaveLength(1);
  });

  it("saves nothing on a dry run", async () => {
    const { fetcher, calls } = site();

    const { code, out } = await start(["publish", "--site", "https://site.example", "--dry-run", "--encounters", "101"], SITE, {
      files: memory(stored).files,
      fetch: fetcher,
    });

    expect(code).toBe(0);
    expect(out).toEqual([
      "1 bosses for https://site.example as FightTimeLine, public (dry run: nothing is saved)",
      "101 Vamp Fatale: catalog would be made, boss template would be made",
    ]);
    expect(calls.map((c) => c.path)).toEqual(["/api/token/createToken", "/api/catalogs/mine/ffxiv", "/api/data/bosses/101/ffxiv"]);
  });

  it("stops when the account can hold no more catalogs", async () => {
    const { fetcher, calls } = site(() => answer(400, { problem: "tooManyCatalogs" }));

    const { code, errors } = await start(["publish", "--site", "https://site.example"], SITE, {
      files: memory(stored).files,
      fetch: fetcher,
    });

    expect(code).toBe(1);
    expect(errors).toEqual([
      "103.json: not a boss's file, left out",
      "101 Vamp Fatale: The site did not take it: tooManyCatalogs",
      "Stopped: the bosses after this one were not published",
    ]);
    expect(calls.filter((c) => c.path === "/api/catalogs")).toHaveLength(1);
  });

  it("answers 2 without files, without a password, or for a site that is not https", async () => {
    const none = await start(["publish", "--site", "https://site.example"], SITE, { files: memory(null).files });
    expect(none.code).toBe(2);
    expect(none.errors[0]).toContain('/work/fflogs-seed has no files of bosses: run "collect" first');

    const noPassword = await start(["publish", "--site", "https://site.example"], { FTL_USER: "FightTimeLine" }, { files: memory(stored).files });
    expect(noPassword.code).toBe(2);
    expect(noPassword.errors).toContain("FTL_PASSWORD is not set in the environment");

    const plain = await start(["publish", "--site", "http://site.example"], SITE, { files: memory(stored).files });
    expect(plain.code).toBe(1);
    expect(plain.errors).toContain("The site's address must start with https://");
  });
});
