// the test helpers first, as the other specs: loading the services first meets some of them half loaded
import "../tests/testFunctions";
import { IFight } from "../core/Models";
import { PLAN_TABLE_VIEWS, PlanNamesService } from "./PlanNamesService";
import { ActivitySource, IRecentActivity } from "./RecentActivitiesService";

const JOBS: Record<string, unknown> = {
  PLD: { fullName: "Paladin", icon: "/pld.png", translation: { en: "PLD", ja: "ナ" }, fullNameTranslation: { en: "Paladin", ja: "ナイト" } },
  WHM: { fullName: "White Mage", icon: "/whm.png", translation: { en: "WHM", ja: "白" }, fullNameTranslation: { en: "White Mage", ja: "白魔道士" } },
};

function build(lang = "en"): PlanNamesService {
  const game = { jobRegistry: { getJob: (name: string) => JOBS[name] } };
  const translate = {
    getCurrentLang: () => lang,
    instant: (key: string, params?: { date: string }) => params ? `${key}(${params.date})` : key,
  };
  return new PlanNamesService(game as never, translate as never);
}

const plan = (item: Partial<IRecentActivity>): Partial<IRecentActivity> => ({ id: "a", source: ActivitySource.Timeline, name: "new", ...item });
const saved = (fight: Partial<IFight>): IFight => ({ id: "A", name: "new", userName: "", data: "", game: "ffxiv", ...fight });

/** 20 December 2026, 21:30 by the visitor's clock. */
const DATE = new Date(2026, 11, 20, 21, 30);

describe("PlanNamesService", () => {
  it("calls a plan by its name, and says its boss beside it", () => {
    const item = plan({ name: " Static B ", summary: { boss: "Lindwurm", jobs: ["PLD"] } });
    expect(build().title(item)).toBe("Static B");
    expect(build().boss(item)).toBe("Lindwurm");
    expect(build().titledByParty(item)).toBe(false);
  });

  it("calls an unnamed plan after its boss, and does not say the boss twice", () => {
    const item = plan({ summary: { boss: "Lindwurm", jobs: ["PLD"] } });
    expect(build().title(item)).toBe("Lindwurm");
    expect(build().boss(item)).toBe("");
  });

  it("calls one with only a party after its jobs, by their short names in the user's language", () => {
    const item = plan({ summary: { jobs: ["PLD", "WHM", "XYZ"] } });
    expect(build().title(item)).toBe("PLD · WHM · XYZ");
    expect(build("ja").title(item)).toBe("ナ · 白 · XYZ");
    expect(build().titledByParty(item)).toBe(true);
  });

  it("calls one with nothing else after when it was first listed, and one without a date untitled", () => {
    expect(build().title(plan({ created: DATE, timestamp: new Date(2026, 11, 25) }))).toMatch(/^home\.planFrom\(.*20.*30.*\)$/);
    expect(build().title(plan({}))).toBe("home.untitled");
  });

  it("calls a saved plan by its name, else as this browser knows it, else after its date", () => {
    const known = [plan({ id: "a", summary: { boss: "Lindwurm" } })];
    expect(build().savedTitle(saved({ name: "Mine " }), known)).toBe("Mine");
    expect(build().savedTitle(saved({}), known)).toBe("Lindwurm");
    expect(build().savedTitle(saved({ dateCreated: DATE }), [])).toMatch(/^home\.planFrom\(.*20.*\)$/);
    expect(build().savedTitle(saved({}), [])).toBe("home.untitled");
  });

  it("shows the first eight jobs of the party, named in the user's language, and counts the rest", () => {
    const item = plan({ summary: { jobs: ["PLD", "WHM", "XYZ", "PLD", "PLD", "PLD", "PLD", "PLD", "WHM", "WHM"] } });
    const jobs = build("ja").jobs(item);
    expect(jobs).toHaveLength(8);
    expect(jobs.slice(0, 3)).toEqual([{ name: "ナイト", icon: "/pld.png" }, { name: "白魔道士", icon: "/whm.png" }, { name: "XYZ", icon: "" }]);
    expect(build().moreJobs(item)).toBe(2);
    expect(build().moreJobs(plan({ summary: { jobs: ["PLD"] } }))).toBe(0);
    expect(build().jobs(plan({}))).toEqual([]);
  });

  it("takes the initials of the first two words, not of the dots between the jobs of a party", () => {
    expect(build().monogram("PLD · WHM · SAM")).toBe("PW");
    expect(build().monogram("prog")).toBe("P");
    expect(build().monogram("")).toBe("?");
  });

  it("finds the boss's icon by the fight of an FFLogs import and by the template of a plan", () => {
    expect(build().avatarBoss(plan({ source: ActivitySource.FFLogs, boss: 101, summary: { encounter: 5 } }))).toBe(101);
    expect(build().avatarBoss(plan({ boss: 101, summary: { encounter: 5 } }))).toBe(5);
    expect(build().avatarBoss(plan({}))).toBeNull();
    expect(build().bossIcon(101)).toBe("https://assets.rpglogs.com/img/ff/bosses/101-icon.jpg");
  });

  it("tells the plan's length and when it was used, in the user's language", () => {
    expect(build().planLength(plan({ summary: { length: 754 } }))).toBe("12:34");
    expect(build().planLength(plan({}))).toBe("");
    const now = new Date(DATE.getTime() + 2 * 3600 * 1000);
    expect(build().ago(DATE, now)).toBe("2 hours ago");
    expect(build("de").ago(DATE.toISOString(), now)).toBe("vor 2 Stunden");
    expect(build().ago(undefined, now)).toBe("");
  });

  it("offers every table once", () => {
    expect(new Set(PLAN_TABLE_VIEWS.map(v => v.name)).size).toBe(PLAN_TABLE_VIEWS.length);
    expect(PLAN_TABLE_VIEWS.map(v => v.name)).toContain("mitWithAbilities");
  });
});
