import { AbilityType, IAbility, IJob, Role } from "../../src/core/Models";
import { CheckFiles, Deps, PageResponse, run, USER_AGENT } from "./cli";
import { KnownDifference } from "./known";
import { actionRow, guidePage } from "./page.fixture";

const ability = (over: Partial<IAbility>): IAbility => ({
  name: "Test",
  cooldown: 60,
  abilityType: AbilityType.SelfDefense,
  levelAcquired: 1,
  ...over,
});

const job = (name: string, fullName: string, abilities: IAbility[]): IJob => ({
  name,
  fullName,
  fullNameTranslation: { en: fullName, de: fullName, fr: fullName, ja: fullName, cn: fullName },
  role: Role.Tank,
  abilities: Object.fromEntries(abilities.map((a) => [a.name, a])),
});

const JOBS = (): IJob[] => [
  job("WAR", "Warrior", [ability({ name: "Holmgang", cooldown: 240, levelAcquired: 42, translation: { en: "Holmgang", de: "Holmgang", fr: "Holmgang", ja: "ホルムギャング", cn: "死斗" } })]),
  job("SCH", "Scholar", [ability({ name: "Sacred Soil", cooldown: 30, levelAcquired: 50, translation: { en: "Sacred Soil", de: "Geweihte Erde", fr: "Dogme de survie", ja: "野戦治療の陣", cn: "野战治疗阵" } })]),
];

const page = (name: string, level: number, recast: string, updated = 0) =>
  guidePage([{ anchor: "anchor__onlyaction", rows: [actionRow({ id: "pve_action__10", name, level, recast, content: "Does something.", updated })] }]);

/** The guides as they are: every page, in each language, agreeing with our data. */
const GUIDES: Record<string, string> = {
  "https://na.finalfantasyxiv.com/jobguide/warrior/": page("Holmgang", 42, "240s", 1797408000),
  "https://de.finalfantasyxiv.com/jobguide/warrior/": page("Holmgang", 42, "240s", 1797408000),
  "https://fr.finalfantasyxiv.com/jobguide/warrior/": page("Holmgang", 42, "240s", 1797408000),
  "https://jp.finalfantasyxiv.com/jobguide/warrior/": page("ホルムギャング", 42, "240秒", 1797408000),
  "https://na.finalfantasyxiv.com/jobguide/scholar/": page("Sacred Soil", 50, "30s"),
  "https://de.finalfantasyxiv.com/jobguide/scholar/": page("Geweihte Erde", 50, "30s"),
  "https://fr.finalfantasyxiv.com/jobguide/scholar/": page("Dogme de survie", 50, "30s"),
  "https://jp.finalfantasyxiv.com/jobguide/scholar/": page("野戦治療の陣", 50, "30秒"),
};

function setup(
  options: { guides?: Record<string, string | number>; saved?: Record<string, string>; known?: KnownDifference[] } = {}
) {
  const guides = options.guides ?? GUIDES;
  const written: Record<string, string> = {};
  const fetched: string[] = [];
  const headers: Record<string, string>[] = [];
  const sleeps: number[] = [];
  const logs: string[] = [];
  const errors: string[] = [];
  const files: CheckFiles = {
    where: (path) => "/work/" + path,
    read: async (path) => options.saved?.[path] ?? null,
    write: async (path, text) => void (written[path] = text),
  };
  const deps: Deps = {
    files,
    fetch: async (url, init): Promise<PageResponse> => {
      fetched.push(url);
      headers.push(init.headers);
      const found = guides[url];
      if (found === undefined) {
        throw new Error("connection refused");
      }
      const status = typeof found === "number" ? found : 200;
      return { ok: status === 200, status, text: async () => String(found) };
    },
    sleep: async (ms) => void sleeps.push(ms),
    now: () => new Date("2026-12-20T10:00:00Z"),
    jobs: JOBS,
    // the real list is of the real jobs: these specs give their own
    known: options.known ?? [],
  };
  const io = { log: (t: string) => logs.push(t), error: (t: string) => errors.push(t) };
  return { deps, io, written, fetched, headers, sleeps, logs, errors };
}

describe("the check", () => {
  it("reads every page one second apart, saves them, and ends with 0 when nothing differs", async () => {
    const s = setup();

    expect(await run([], s.io, s.deps)).toBe(0);
    // a job's English page, then its other languages
    expect(s.fetched).toEqual(Object.keys(GUIDES));
    expect(s.sleeps).toEqual([1000, 1000, 1000, 1000, 1000, 1000, 1000]);
    expect(s.headers.every((h) => h["User-Agent"] === USER_AGENT)).toBe(true);
    expect(Object.keys(s.written)).toEqual([
      "job-guide-check/pages/na/warrior.html",
      "job-guide-check/pages/de/warrior.html",
      "job-guide-check/pages/fr/warrior.html",
      "job-guide-check/pages/jp/warrior.html",
      "job-guide-check/pages/na/scholar.html",
      "job-guide-check/pages/de/scholar.html",
      "job-guide-check/pages/fr/scholar.html",
      "job-guide-check/pages/jp/scholar.html",
      "job-guide-check/report.md",
    ]);
    expect(s.written["job-guide-check/report.md"]).toContain("| WAR | Holmgang | 2026-12-16 | no |");
    expect(s.logs).toContain("2 jobs, 2 abilities compared: 0 differ (0 findings), 0 not in the guide, 1 marked as updated (2026-12-16)");
    expect(s.logs).toContain("Report: /work/job-guide-check/report.md");
    expect(s.errors).toEqual([]);
  });

  it("ends with 2 when something differs, and prints it", async () => {
    const s = setup({
      guides: { ...GUIDES, "https://na.finalfantasyxiv.com/jobguide/scholar/": page("Sacred Soil", 50, "60s") },
    });

    expect(await run([], s.io, s.deps)).toBe(2);
    expect(s.logs).toContain("  SCH Sacred Soil: recast ours 30s, guide 60s");
  });

  it("leaves a known difference out of Differs and ends with 0, counting it", async () => {
    const s = setup({
      guides: { ...GUIDES, "https://na.finalfantasyxiv.com/jobguide/scholar/": page("Sacred Soil", 50, "60s") },
      known: [{ job: "SCH", ability: "Sacred Soil", what: "recast", ours: "30s", guide: "60s", why: "a reason" }],
    });

    expect(await run([], s.io, s.deps)).toBe(0);
    expect(s.logs).not.toContain("  SCH Sacred Soil: recast ours 30s, guide 60s");
    expect(s.logs).toContain(
      "2 jobs, 2 abilities compared: 0 differ (0 findings), 0 not in the guide, 1 marked as updated (2026-12-16), 1 known difference"
    );
    expect(s.written["job-guide-check/report.md"]).toContain("| SCH | Sacred Soil | recast | 30s | 60s | a reason |");
  });

  it("ends with 2 when a known entry matches no finding", async () => {
    const s = setup({ known: [{ job: "SCH", ability: "Sacred Soil", what: "recast", ours: "30s", guide: "60s", why: "a reason" }] });

    expect(await run([], s.io, s.deps)).toBe(2);
    expect(s.logs).toContain("  no longer needed: SCH Sacred Soil: recast ours 30s, guide 60s");
  });

  it("ends with 2 when an ability of ours is not in the guide", async () => {
    const s = setup({
      guides: { ...GUIDES, "https://na.finalfantasyxiv.com/jobguide/scholar/": page("Fey Illumination", 40, "120s") },
    });

    expect(await run(["--langs", "en"], s.io, s.deps)).toBe(2);
    expect(s.written["job-guide-check/report.md"]).toContain("| SCH | Sacred Soil | 50 |");
  });

  it("reads only the jobs and languages asked for", async () => {
    const s = setup();

    expect(await run(["--jobs", "sch", "--langs", "fr"], s.io, s.deps)).toBe(0);
    expect(s.fetched).toEqual(["https://na.finalfantasyxiv.com/jobguide/scholar/", "https://fr.finalfantasyxiv.com/jobguide/scholar/"]);
  });

  it("with --cached reads the saved pages and nothing of the network", async () => {
    const saved = Object.fromEntries(
      Object.entries(GUIDES).map(([url, html]) => {
        const [, site, slug] = /^https:\/\/(\w+)\.finalfantasyxiv\.com\/jobguide\/(\w+)\/$/.exec(url) as RegExpExecArray;
        return [`job-guide-check/pages/${site}/${slug}.html`, html];
      })
    );
    const s = setup({ saved });

    expect(await run(["--cached"], s.io, s.deps)).toBe(0);
    expect(s.fetched).toEqual([]);
    expect(s.sleeps).toEqual([]);
    expect(Object.keys(s.written)).toEqual(["job-guide-check/report.md"]);
  });

  it("with --cached ends with 1 when a page was never saved", async () => {
    const s = setup({ saved: {} });

    expect(await run(["--cached", "--jobs", "WAR", "--langs", "en"], s.io, s.deps)).toBe(1);
    expect(s.errors).toEqual([
      "https://na.finalfantasyxiv.com/jobguide/warrior/: not saved in /work/job-guide-check/pages/na/warrior.html: run once without --cached",
    ]);
  });

  it("goes on after a page that cannot be read, and ends with 1", async () => {
    const guides: Record<string, string | number> = { ...GUIDES, "https://de.finalfantasyxiv.com/jobguide/warrior/": 503 };
    delete guides["https://na.finalfantasyxiv.com/jobguide/scholar/"];
    const s = setup({ guides });

    expect(await run([], s.io, s.deps)).toBe(1);
    expect(s.errors).toEqual([
      "https://de.finalfantasyxiv.com/jobguide/warrior/: HTTP 503",
      "https://na.finalfantasyxiv.com/jobguide/scholar/: could not be read: connection refused",
    ]);
    // the rest of Warrior was read; without its English page Scholar's others are not asked for
    expect(s.fetched).toContain("https://jp.finalfantasyxiv.com/jobguide/warrior/");
    expect(s.fetched).not.toContain("https://de.finalfantasyxiv.com/jobguide/scholar/");
    expect(s.written["job-guide-check/report.md"]).toContain("## Pages not read");
    expect(s.logs[1]).toMatch(/^1 jobs, 1 abilities compared/);
  });

  it("stops a page whose markup changed, ends with 1, and does not call its abilities missing", async () => {
    const s = setup({
      guides: { ...GUIDES, "https://na.finalfantasyxiv.com/jobguide/warrior/": "<html><body>Under maintenance</body></html>" },
    });

    expect(await run(["--langs", "en"], s.io, s.deps)).toBe(1);
    expect(s.errors).toEqual(["https://na.finalfantasyxiv.com/jobguide/warrior/: the guide's markup changed: no rows of actions"]);
    expect(s.written["job-guide-check/report.md"]).toContain("## Not in the guide\n\nNothing.");
  });

  it("ends with 1 for a job it does not know or an option it does not take, and 0 for help", async () => {
    const s = setup();

    expect(await run(["--jobs", "XYZ"], s.io, s.deps)).toBe(1);
    expect(await run(["--nope"], s.io, s.deps)).toBe(1);
    expect(await run(["help"], s.io, s.deps)).toBe(0);
    expect(s.fetched).toEqual([]);
    expect(s.errors[0]).toBe("No job XYZ; the jobs are WAR, SCH");
  });
});
