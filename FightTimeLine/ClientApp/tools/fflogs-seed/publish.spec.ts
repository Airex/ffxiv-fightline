import { IAttackCatalog, IAttackCatalogSummary } from "../../src/core/AttackCatalogs";
import { IBoss, IBossSearchEntry } from "../../src/core/Models";
import { DEFAULT_CATALOG_NAME, DEFAULT_TEMPLATE_NAME, nameFrom, PublishOptions, publishSeed, SeedSite } from "./publish";
import { BossSeed } from "./seed";
import { SiteClient, SiteError, siteOrigin } from "./site";

const seed: BossSeed = {
  version: 1,
  game: "ffxiv",
  ref: 101,
  boss: "Vamp Fatale",
  zone: { id: 73, name: "AAC Heavyweight" },
  difficulty: 101,
  collectedAt: "2026-12-12T13:00:00.000Z",
  kills: [{ report: "mVCt9aDdzq2Q8BLJ", fight: 3, seconds: 606, attacks: 2 }],
  catalog: { attacks: [{ name: "Killer Voice", hitPattern: "raidwide", rawDamage: 171439 }] },
  template: {
    length: "00:11",
    data: { attacks: [{ id: "b1", ability: { name: "Killer Voice", offset: "00:11" } }], downTimes: [] },
  },
};

const options = (change: Partial<PublishOptions> = {}): PublishOptions => ({
  user: "FightTimeLine",
  catalogName: DEFAULT_CATALOG_NAME,
  templateName: DEFAULT_TEMPLATE_NAME,
  isPrivate: false,
  catalogs: true,
  templates: true,
  dryRun: false,
  ...change,
});

function site(templates: IBossSearchEntry[] = []) {
  const saved: { catalogs: IAttackCatalog[]; templates: IBoss[] } = { catalogs: [], templates: [] };
  const fake: SeedSite = {
    saveCatalog: async (catalog) => {
      saved.catalogs.push(catalog);
      return { ...catalog, id: catalog.id || "new-catalog" };
    },
    templates: async () => templates,
    saveTemplate: async (boss) => {
      saved.templates.push(boss);
      return boss;
    },
  };
  return { fake, saved };
}

describe("nameFrom", () => {
  it("fills in the boss and the zone", () => {
    expect(nameFrom("{boss} (FFLogs kills)", seed)).toBe("Vamp Fatale (FFLogs kills)");
    expect(nameFrom("{zone}: {boss}", seed)).toBe("AAC Heavyweight: Vamp Fatale");
  });

  it("is cut to what the server takes", () => {
    expect(nameFrom("{boss} " + "x".repeat(200), seed)).toHaveLength(100);
  });
});

describe("publishSeed", () => {
  it("makes a public catalog and a public boss template of the boss", async () => {
    const { fake, saved } = site();
    const mine: IAttackCatalogSummary[] = [];

    const result = await publishSeed(fake, seed, mine, options());

    expect(result).toEqual({ catalog: "made", template: "made" });
    expect(saved.catalogs).toEqual([
      { name: "Vamp Fatale (FFLogs kills)", isPrivate: false, game: "ffxiv", ref: 101, attacks: seed.catalog.attacks },
    ]);
    expect(saved.templates).toEqual([
      {
        id: null,
        name: "Vamp Fatale (FFLogs kill)",
        userName: "FightTimeLine",
        isPrivate: false,
        ref: 101,
        game: "ffxiv",
        data: JSON.stringify(seed.template.data),
      },
    ]);
    // a second boss file of the same run finds the catalog just made
    expect(mine.map((c) => c.id)).toEqual(["new-catalog"]);
  });

  it("sends nothing of where the kills are from", async () => {
    const { fake, saved } = site();

    await publishSeed(fake, seed, [], options());

    expect(JSON.stringify(saved)).not.toContain("mVCt9aDdzq2Q8BLJ");
  });

  it("changes the account's own catalog and template of that name instead of making copies", async () => {
    const { fake, saved } = site([
      { id: "others", name: "Vamp Fatale (FFLogs kill)", owner: "Alice" },
      { id: "own-template", name: "vamp fatale (fflogs kill)", owner: "fighttimeline" },
    ]);
    const mine = [
      { id: "other-boss", name: "Vamp Fatale (FFLogs kills)", game: "ffxiv", ref: 102 },
      { id: "own-catalog", name: "Vamp Fatale (FFLogs kills)", game: "ffxiv", ref: 101 },
    ] as IAttackCatalogSummary[];

    const result = await publishSeed(fake, seed, mine, options());

    expect(result).toEqual({ catalog: "changed", template: "changed" });
    expect(saved.catalogs[0].id).toBe("own-catalog");
    expect(saved.templates[0].id).toBe("own-template");
    expect(mine).toHaveLength(2);
  });

  it("saves them as private when told to", async () => {
    const { fake, saved } = site();

    await publishSeed(fake, seed, [], options({ isPrivate: true }));

    expect(saved.catalogs[0].isPrivate).toBe(true);
    expect(saved.templates[0].isPrivate).toBe(true);
  });

  it("saves only what was asked for", async () => {
    const { fake, saved } = site();

    const result = await publishSeed(fake, seed, [], options({ templates: false }));

    expect(result).toEqual({ catalog: "made", template: "none" });
    expect(saved.templates).toEqual([]);
  });

  it("saves nothing on a dry run, and still says what it would do", async () => {
    const { fake, saved } = site();

    const result = await publishSeed(fake, seed, [], options({ dryRun: true }));

    expect(result).toEqual({ catalog: "made", template: "made" });
    expect(saved).toEqual({ catalogs: [], templates: [] });
  });
});

describe("siteOrigin", () => {
  it("takes an https address, and http for this computer alone", () => {
    expect(siteOrigin("https://ffxiv-fightline.example/app/")).toBe("https://ffxiv-fightline.example");
    expect(siteOrigin("https://localhost:5001")).toBe("https://localhost:5001");
    expect(siteOrigin("http://localhost:5000")).toBe("http://localhost:5000");
  });

  it.each(["http://ffxiv-fightline.example", "ftp://localhost", "localhost:5001", "https://user:pass@site.example"])(
    "refuses %s",
    (value) => {
      expect(() => siteOrigin(value)).toThrow(SiteError);
    }
  );
});

describe("SiteClient", () => {
  const answer = (status: number, body?: unknown) =>
    ({
      status,
      ok: status >= 200 && status < 300,
      text: async () => (body === undefined ? "" : JSON.stringify(body)),
    }) as unknown as Response;

  function client(answers: Response[]) {
    const calls: { url: string; method: string; authorization?: string; body?: unknown }[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      const headers = init.headers as Record<string, string>;
      calls.push({
        url,
        method: init.method,
        authorization: headers.Authorization,
        body: init.body ? JSON.parse(String(init.body)) : undefined,
      });
      return answers.shift();
    }) as unknown as typeof fetch;
    return { made: new SiteClient("https://site.example", fetcher), calls };
  }

  it("signs in with the account and sends its token with what it saves", async () => {
    const { made, calls } = client([answer(200, { token: "jwt" }), answer(200, []), answer(200, { id: "c1" })]);

    await made.signIn("FightTimeLine", "password");
    await made.myCatalogs("ffxiv");
    await made.saveCatalog({ name: "A", isPrivate: false, game: "ffxiv", ref: 101, attacks: [] });

    expect(calls).toEqual([
      { url: "https://site.example/api/token/createToken", method: "POST", authorization: undefined, body: { username: "FightTimeLine", password: "password" } },
      { url: "https://site.example/api/catalogs/mine/ffxiv", method: "GET", authorization: "Bearer jwt", body: undefined },
      { url: "https://site.example/api/catalogs", method: "POST", authorization: "Bearer jwt", body: { name: "A", isPrivate: false, game: "ffxiv", ref: 101, attacks: [] } },
    ]);
  });

  it("reads and saves boss templates where the app does", async () => {
    const { made, calls } = client([answer(200, { token: "jwt" }), answer(200, []), answer(200, {})]);

    await made.signIn("FightTimeLine", "password");
    await made.templates("ffxiv", 101);
    await made.saveTemplate({ id: null, name: "T", userName: "", isPrivate: false, ref: 101, game: "ffxiv", data: "{}" });

    expect(calls.slice(1).map((c) => `${c.method} ${c.url}`)).toEqual([
      "GET https://site.example/api/data/bosses/101/ffxiv",
      "POST https://site.example/api/data/saveBoss",
    ]);
  });

  it("says that the name or the password is wrong", async () => {
    const { made } = client([answer(401)]);

    await expect(made.signIn("FightTimeLine", "wrong")).rejects.toThrow("refused the account's name or password");
  });

  it("does not call the site before it is signed in", async () => {
    const { made, calls } = client([]);

    await expect(made.myCatalogs("ffxiv")).rejects.toThrow("Not signed in");
    expect(calls).toEqual([]);
  });

  it("tells the server's reason for refusing a catalog", async () => {
    const { made } = client([answer(200, { token: "jwt" }), answer(400, { problem: "tooManyCatalogs" })]);
    await made.signIn("FightTimeLine", "password");

    const failure = await made
      .saveCatalog({ name: "A", isPrivate: false, game: "ffxiv", ref: 101, attacks: [] })
      .catch((error) => error);

    expect(failure).toBeInstanceOf(SiteError);
    expect(failure.problem).toBe("tooManyCatalogs");
    expect(failure.status).toBe(400);
  });

  it("tells what belongs to another account from a failure of the site", async () => {
    const { made } = client([answer(200, { token: "jwt" }), answer(403), answer(500)]);
    await made.signIn("FightTimeLine", "password");
    const boss: IBoss = { id: "x", name: "T", userName: "", isPrivate: false, ref: 101, game: "ffxiv", data: "{}" };

    await expect(made.saveTemplate(boss)).rejects.toThrow("belongs to another account");
    await expect(made.saveTemplate(boss)).rejects.toThrow("The site answered 500");
  });
});
