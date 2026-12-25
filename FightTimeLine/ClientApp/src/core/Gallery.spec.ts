import { createController, createHolders } from "../tests/testFunctions";
import {
  changedSincePublished,
  cycleJobFilter,
  DEFAULT_GALLERY_QUERY,
  formatGalleryQuery,
  GalleryQuery,
  hasGalleryFilters,
  jobFilterState,
  parseGalleryQuery,
  publishedCopy,
  publishFailureOf,
  publishRequest,
  tooLargeToPublish,
} from "./Gallery";
import { IFight } from "./Models";
import { LocalStorageService } from "../services/LocalStorageService";
import { FightsMockService } from "../services/fight/fight.service-mock";
import { PresenterManager } from "./PresentationManager";
import { ISavePosition, IFightSerializeData } from "./SerializeController";
import { firstValueFrom } from "rxjs";

const REPORT = "aBcDeFgHiJkLmNoP:7";
const POSITION: ISavePosition = { seq: 41, own: { o: "session", n: 3 }, sessions: { other: 2 } };
const GEAR = { page: "sl|3f2a9c00-0000-0000-0000-000000000000", set: 1, name: "Alice's raid set" };

/** A plan with a name, a gear set and a report link in it, as Save writes it. */
function plan() {
  const holders = createHolders();
  const presenter = new PresenterManager(new LocalStorageService());
  const controller = createController(holders, { presenter });
  controller.party.addJob("war", "WAR", "Alice Warrior", undefined, false);
  controller.party.addJob("slot", "Pure healer", undefined, undefined, false);
  controller.party.setJobStats("war", { ...holders.jobs.get("war").storedStats, hp: 201234, gear: GEAR });
  controller.attacks.addBossAttack("b1", {
    name: "Raidwide", offset: "01:00", type: 2, rawDamage: 150000, tags: ["AoE"], description: "Ask Bob to stack",
    fflogsData: { war: { amount: 1000, unmitigated: 2000 } },
  } as never);
  controller.attacks.addBossAttack("b2", { name: "Buster", offset: "02:10", type: 1, hitPattern: "targeted", hitTargets: ["war"] } as never);
  controller.uses.addClassAbility("u1", holders.abilities.getByParentAndAbility("war", "Reprisal"), holders.bossAttacks.get("b1").start, false);
  controller.data.importedFrom = REPORT;
  controller.updateBoss({ id: "t1", name: "Template", userName: "Carol", ref: 1079, data: "", isPrivate: true, game: "ffxiv" });
  holders.fromPrivateReport = true;
  const save = (position?: ISavePosition): IFightSerializeData => JSON.parse(controller.createSerializer().serializeFight(position).data);
  return { holders, controller, save };
}

/** The plan opened from its saved data on another page, and saved from there. */
function reopened(data: IFightSerializeData): IFightSerializeData {
  const holders = createHolders();
  const presenter = new PresenterManager(new LocalStorageService());
  presenter.filter = JSON.parse(JSON.stringify(data.filter));
  presenter.view = JSON.parse(JSON.stringify(data.view));
  const controller = createController(holders, { presenter });
  controller.loader.loadFight({ id: "f1", data: JSON.stringify(data) } as IFight, JSON.parse(JSON.stringify(data)));
  return JSON.parse(controller.createSerializer().serializeFight(POSITION).data);
}

beforeEach(() => localStorage.setItem("lang", "en"));
afterEach(() => localStorage.clear());

describe("the published copy of a plan", () => {
  it("has no player's name, no report link, no gear set, no template author and no place in the command log", () => {
    const saved = plan().save(POSITION);
    // all of them are in the plan
    for (const text of ["Alice Warrior", REPORT, GEAR.page, GEAR.name, "Carol"]) {
      expect(JSON.stringify(saved)).toContain(text);
    }

    const copy = publishedCopy(saved);

    for (const text of ["Alice Warrior", REPORT, GEAR.page, GEAR.name, "Carol"]) {
      expect(JSON.stringify(copy)).not.toContain(text);
    }
    for (const key of ["importedFrom", "seq", "own", "sessions"]) {
      expect(copy).not.toHaveProperty(key);
    }
    expect(copy.jobs.some((j) => "actorName" in j)).toBe(false);
    expect(copy.jobs.some((j) => j.stats && "gear" in j.stats)).toBe(false);
  });

  it("keeps everything else as it is, the numbers of the stats and the user's own texts too", () => {
    const saved = plan().save(POSITION);
    const copy = publishedCopy(saved);

    const { importedFrom, seq, own, sessions, jobs, boss, ...rest } = saved;
    const { jobs: copyJobs, boss: copyBoss, ...copyRest } = copy;
    expect(copyRest).toEqual(rest);
    expect(copyRest.fromPrivateReport).toBe(true);
    expect(copyBoss).toEqual({ ...boss, userName: "" });
    expect(copyBoss.data).toContain("Ask Bob to stack");
    const war = jobs.find((j) => j.id === "war");
    const { actorName, stats: { gear, ...stats }, ...job } = war;
    expect(copyJobs.find((j) => j.id === "war")).toEqual({ ...job, stats });
    expect(stats.hp).toBe(201234);
    expect(copyJobs.find((j) => j.id === "slot")).toEqual(jobs.find((j) => j.id === "slot"));
  });

  it("keeps the plan's notes, and has changed when they do", () => {
    const { controller, save } = plan();
    controller.setPlanNote("# Strategy\n\nLB3 at 8:00");
    const copy = publishedCopy(save(POSITION));
    expect(copy.note).toBe("# Strategy\n\nLB3 at 8:00");
    expect(changedSincePublished(save(), copy)).toBe(false);

    controller.setPlanNote("LB3 at 9:00");
    expect(changedSincePublished(save(), copy)).toBe(true);
  });

  it("does not change the plan it is made from", () => {
    const saved = plan().save(POSITION);
    const before = JSON.stringify(saved);

    publishedCopy(saved);

    expect(JSON.stringify(saved)).toBe(before);
  });

  // a job added to the site later is kept in the plan as it was read
  it("takes the names out of jobs this version does not know, and minds no broken entry", () => {
    const saved = plan().save();
    const jobs = [{ id: "x", name: "XYZ", order: 1, actorName: "Dave", stats: { hp: 1, gear: GEAR } }, null, "text"] as never;

    expect(publishedCopy({ ...saved, jobs }).jobs).toEqual([{ id: "x", name: "XYZ", order: 1, stats: { hp: 1 } }, null, "text"]);
    expect(() => publishedCopy({} as IFightSerializeData)).not.toThrow();
  });
});

describe("whether the plan has changed since it was published", () => {
  it("is not so for the plan it was made from, opened again or not", () => {
    const { save } = plan();
    const copy = publishedCopy(save());

    expect(changedSincePublished(save(POSITION), copy)).toBe(false);
    // the orders of the rows are another page's counter then, and names do not count
    const again = reopened(save(POSITION));
    expect(again.jobs.map((j) => j.order)).not.toEqual(copy.jobs.map((j) => j.order));
    expect(changedSincePublished(again, copy)).toBe(false);
  });

  it("is not so for a View option added to the site since", () => {
    const saved = plan().save();
    const { attackChips, ...older } = saved.view;

    expect(changedSincePublished(saved, { ...publishedCopy(saved), view: older as never })).toBe(false);
  });

  it("is so for a use, an attack, a row moved, a stat and a View option", () => {
    const changed = (change: (p: ReturnType<typeof plan>) => void): boolean => {
      const p = plan();
      const copy = publishedCopy(p.save());
      change(p);
      return changedSincePublished(p.save(), copy);
    };

    expect(changed(() => undefined)).toBe(false);
    expect(changed((p) => p.controller.items.handleDelete(["u1"]))).toBe(true);
    expect(changed((p) => p.controller.attacks.addBossAttack("b3", { name: "New", offset: "03:00", type: 1 } as never))).toBe(true);
    expect(changed((p) => p.controller.party.setJobStats("war", { ...p.holders.jobs.get("war").storedStats, hp: 5 }))).toBe(true);
    const saved = plan().save();
    const [first, second] = saved.jobs;
    expect(changedSincePublished(
      { ...saved, jobs: [{ ...first, order: second.order }, { ...second, order: first.order }] },
      publishedCopy(saved)
    )).toBe(true);
    expect(changedSincePublished({ ...saved, view: { ...saved.view, buffmap: !saved.view.buffmap } }, publishedCopy(saved))).toBe(true);
  });
});

describe("what Publish sends", () => {
  const form = { title: "  Clean P1 ", description: " Two mits ", reference: 1079, fightName: "Futures Rewritten" };

  it("tells the plan in a few words, with the jobs in the order of the rows", () => {
    const { controller, save } = plan();
    const data = save(POSITION);
    const [war, slot] = data.jobs;
    data.jobs = [{ ...war, order: 900 }, { ...slot, order: 100 }];

    const request = publishRequest(form, { fight: "f1", data, summary: controller.summary() });

    expect(request).toEqual({
      fight: "f1",
      title: "Clean P1",
      description: "Two mits",
      reference: 1079,
      fightName: "Futures Rewritten",
      jobs: ["Pure healer", "WAR"],
      level: 100,
      attacks: 2,
      length: 130,
      data: JSON.stringify(publishedCopy(data)),
    });
  });

  it("has no description for an empty one, and no job this version does not know", () => {
    const { controller, save } = plan();
    const data = save();
    data.jobs.push({ id: "x", name: "XYZ", order: 1 } as never);

    const request = publishRequest({ ...form, description: "  " }, { fight: "f1", data, summary: controller.summary() });

    expect(request.description).toBeNull();
    expect(request.jobs).not.toContain("XYZ");
    // the copy keeps it
    expect(request.data).toContain("XYZ");
  });

  it("is refused here when the copy is over 8 MB, counted in bytes", () => {
    expect(tooLargeToPublish({ data: "x".repeat(8 * 1024 * 1024) })).toBe(false);
    expect(tooLargeToPublish({ data: "x".repeat(8 * 1024 * 1024 + 1) })).toBe(true);
    expect(tooLargeToPublish({ data: "日".repeat(3 * 1024 * 1024) })).toBe(true);
  });

  it("reads why the server refused it", () => {
    const refused = (status: number, error?: string) => publishFailureOf({ status, error: error ? { error } : null });

    expect(["title", "description", "fight", "jobs", "data"].map((e) => refused(400, e))).toEqual(["title", "description", "fight", "jobs", "data"]);
    expect([refused(409, "limit"), refused(409, "removed")]).toEqual(["limit", "removed"]);
    expect([401, 403, 404, 413].map((s) => refused(s))).toEqual(["signedOut", "notOwner", "notSaved", "tooLarge"]);
    expect([refused(400, "else"), refused(409), refused(500), publishFailureOf(new Error("offline")), publishFailureOf(null)])
      .toEqual(["failed", "failed", "failed", "failed", "failed"]);
  });
});

describe("the filters in the address of the page", () => {
  const query: GalleryQuery = { list: "bookmarked", fight: 101, with: ["WAR", "Pure healer"], without: ["AST"], q: "clean & fast+1", sort: "new" };

  it("come back as they were written", () => {
    expect(formatGalleryQuery(query)).toBe("list=bookmarked&fight=101&with=WAR,Pure%20healer&without=AST&q=clean%20%26%20fast%2B1&sort=new");
    expect(parseGalleryQuery("?" + formatGalleryQuery(query))).toEqual(query);
    expect(parseGalleryQuery(formatGalleryQuery(query))).toEqual(query);
  });

  it("are left out while they are not set", () => {
    expect(formatGalleryQuery(DEFAULT_GALLERY_QUERY)).toBe("");
    expect(parseGalleryQuery("")).toEqual(DEFAULT_GALLERY_QUERY);
  });

  it("are read from any link: what is no filter counts as not set", () => {
    expect(parseGalleryQuery("list=x&fight=-3&with=WAR,,WAR,ZZZ&without=WAR,AST&sort=x&q=%20%20", ["WAR", "AST"]))
      .toEqual({ ...DEFAULT_GALLERY_QUERY, with: ["WAR"], without: ["AST"] });
    expect(parseGalleryQuery("fight=abc").fight).toBe(0);
    expect(parseGalleryQuery("q=" + "x".repeat(300)).q).toHaveLength(100);
  });

  it("take a job in three steps: with it, without it, either", () => {
    const states: string[] = [];
    let q = DEFAULT_GALLERY_QUERY;
    for (let i = 0; i < 4; i++) {
      states.push(jobFilterState(q, "WAR"));
      q = cycleJobFilter(q, "WAR");
    }
    expect(states).toEqual(["any", "with", "without", "any"]);
    expect(DEFAULT_GALLERY_QUERY.with).toEqual([]);
  });

  it("narrow the list, which the tab and the order do not", () => {
    expect(hasGalleryFilters({ ...DEFAULT_GALLERY_QUERY, list: "mine", sort: "new" })).toBe(false);
    for (const change of [{ fight: 1 }, { with: ["WAR"] }, { without: ["WAR"] }, { q: "x" }]) {
      expect(hasGalleryFilters({ ...DEFAULT_GALLERY_QUERY, ...change })).toBe(true);
    }
  });
});

describe("the example plans of the mock", () => {
  it("open as plans, with their party, their attacks and a use", async () => {
    const service = new FightsMockService();
    const { items } = await firstValueFrom(service.getPublishedPlans(DEFAULT_GALLERY_QUERY, 0));
    for (const item of items) {
      const fight = await firstValueFrom(service.getFight(item.id));
      const holders = createHolders();
      const controller = createController(holders);
      controller.loader.loadFight(fight, JSON.parse(fight.data));

      expect(fight.published).toEqual(item);
      expect(holders.jobs.getAll().map((j) => j.job.name)).toEqual(item.jobs);
      expect(controller.summary()).toMatchObject({ attacks: item.attacks, length: item.length });
      expect(holders.itemUsages.getAll().length).toBe(item.jobs.includes("WAR") ? 1 : 0);
    }
  });
});
