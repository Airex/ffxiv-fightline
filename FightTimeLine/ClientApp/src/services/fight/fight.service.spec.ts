import { HttpClient } from "@angular/common/http";
import { firstValueFrom, of } from "rxjs";
import { DEFAULT_GALLERY_QUERY, publishFailureOf, PublishRequest } from "../../core/Gallery";
import { IGameService } from "../game.service-interface";
import { FightsService } from "./fight.service";
import { FightsMockService } from "./fight.service-mock";

describe("FightsService and who can change a plan", () => {
  let http: { get: jest.Mock; post: jest.Mock };
  let service: FightsService;
  // the header has the token of this site sent
  const options = { headers: { fightService: "true" } };

  beforeEach(() => {
    http = { get: jest.fn(() => of(null)), post: jest.fn(() => of(null)) };
    service = new FightsService({ name: "ffxiv" } as IGameService, http as unknown as HttpClient, "https://site/");
  });

  it("reads the access, the editors and the invite links", () => {
    service.getAccess("f1");
    service.getEditors("f1");
    service.getInvites("f1");

    expect(http.get.mock.calls).toEqual([
      ["https://site/api/data/access/f1", options],
      ["https://site/api/data/access/f1/editors", options],
      ["https://site/api/data/access/f1/invites", options],
    ]);
  });

  it("sends each change as the server takes it", () => {
    service.setEditorsOnly("f1", true);
    service.addEditor("f1", "Bob");
    service.removeEditor("f1", "Bob");
    service.createInvite("f1");
    service.removeInvite("f1", "i1");
    service.acceptInvite("f1", "token");

    expect(http.post.mock.calls).toEqual([
      ["https://site/api/data/access/f1", { editorsOnly: true }, options],
      ["https://site/api/data/access/f1/editors", { userName: "Bob" }, options],
      ["https://site/api/data/access/f1/editors/remove", { userName: "Bob" }, options],
      ["https://site/api/data/access/f1/invites", null, options],
      ["https://site/api/data/access/f1/invites/i1/remove", null, options],
      ["https://site/api/data/access/f1/invites/accept", { token: "token" }, options],
    ]);
  });
});

describe("FightsMockService and who can change a plan", () => {
  let service: FightsMockService;
  const refusal = (call: Promise<unknown>) => call.then(() => null, (e) => [e.status, e.error?.problem]);

  beforeEach(() => (service = new FightsMockService()));

  it("has the mock user's own saved plan, open to anyone until it is switched", async () => {
    expect(await firstValueFrom(service.getAccess("f1"))).toEqual({
      editorsOnly: false, owner: "Dummy", role: "owner", canEdit: true, saved: true,
    });
    expect((await firstValueFrom(service.setEditorsOnly("f1", true))).editorsOnly).toBe(true);
    expect((await firstValueFrom(service.getAccess("F1"))).editorsOnly).toBe(true);
    expect((await firstValueFrom(service.getAccess("f2"))).editorsOnly).toBe(false);
  });

  it("adds any name but none and the owner's, each once, and removes it", async () => {
    await firstValueFrom(service.addEditor("f1", " Bob "));
    await firstValueFrom(service.addEditor("f1", "bob"));
    expect((await firstValueFrom(service.getEditors("f1"))).map((e) => e.userName)).toEqual(["Bob"]);
    expect(await refusal(firstValueFrom(service.addEditor("f1", " ")))).toEqual([400, "nameRequired"]);
    expect(await refusal(firstValueFrom(service.addEditor("f1", "dummy")))).toEqual([409, "isOwner"]);

    await firstValueFrom(service.removeEditor("f1", "BOB"));
    expect(await firstValueFrom(service.getEditors("f1"))).toEqual([]);
  });

  it("gives an invite link's token once, takes it, and forgets a revoked one", async () => {
    const made = await firstValueFrom(service.createInvite("f1"));
    const [listed] = await firstValueFrom(service.getInvites("f1"));
    expect(listed).toEqual({ id: made.id, createDate: made.createDate, expireDate: made.expireDate });
    expect((await firstValueFrom(service.acceptInvite("f1", made.token))).canEdit).toBe(true);

    await firstValueFrom(service.removeInvite("f1", made.id));
    expect(await refusal(firstValueFrom(service.acceptInvite("f1", made.token)))).toEqual([404, "inviteInvalid"]);
  });

  it("makes at most 5 invite links at a time", async () => {
    for (let i = 0; i < 5; i++) {
      await firstValueFrom(service.createInvite("f1"));
    }
    expect(await refusal(firstValueFrom(service.createInvite("f1")))).toEqual([409, "tooManyInvites"]);
  });
});

describe("FightsService and published plans", () => {
  let http: { get: jest.Mock; post: jest.Mock };
  let service: FightsService;
  // the header has the token of this site sent, if there is one: a visitor is asked for none
  const options = { headers: { fightService: "true" } };

  beforeEach(() => {
    http = { get: jest.fn(() => of(null)), post: jest.fn(() => of(null)) };
    service = new FightsService({ name: "ffxiv" } as IGameService, http as unknown as HttpClient, "https://site/");
  });

  it("asks for a page of the list with the filters that are set", () => {
    service.getPublishedPlans(DEFAULT_GALLERY_QUERY, 0);
    service.getPublishedPlans({ list: "mine", fight: 101, with: ["WAR", "Pure healer"], without: ["AST"], q: "clean", sort: "new" }, 2);

    expect(http.get.mock.calls).toEqual([
      ["https://site/api/gallery/list/ffxiv", { ...options, params: { list: "all", sort: "top", page: "0" } }],
      ["https://site/api/gallery/list/ffxiv", {
        ...options,
        params: { list: "mine", fight: "101", with: "WAR,Pure healer", without: "AST", q: "clean", sort: "new", page: "2" },
      }],
    ]);
  });

  it("reads the fights, a published plan, and what was published of a plan", () => {
    service.getPublishedFights();
    service.getPublishedPlan("p1");
    service.getPublishedFrom("f1");

    expect(http.get.mock.calls).toEqual([
      ["https://site/api/gallery/fights/ffxiv", options],
      ["https://site/api/gallery/plan/p1", options],
      ["https://site/api/gallery/source/f1", options],
    ]);
  });

  it("sends each change as the server takes it", () => {
    const request = { fight: "f1", title: "Clean" } as PublishRequest;
    service.publishPlan(request);
    service.unpublishPlan("p1");
    service.unpublishPlan("p1", "Names in it");
    service.likePlan("p1", true);
    service.bookmarkPlan("p1", false);
    service.seenPlan("p1");
    service.sendComplaint("p1", "Spam");

    expect(http.post.mock.calls).toEqual([
      ["https://site/api/gallery/publish", request, options],
      ["https://site/api/gallery/plan/p1/unpublish", {}, options],
      ["https://site/api/gallery/plan/p1/unpublish", { reason: "Names in it" }, options],
      ["https://site/api/gallery/plan/p1/like", { on: true }, options],
      ["https://site/api/gallery/plan/p1/bookmark", { on: false }, options],
      ["https://site/api/gallery/plan/p1/seen", null, options],
      ["https://site/api/gallery/plan/p1/report", { reason: "Spam" }, options],
    ]);
  });
});

describe("FightsMockService and published plans", () => {
  let service: FightsMockService;
  const request: PublishRequest = {
    fight: "F1", title: "Mine", description: null, reference: 101, fightName: "Vamp Fatale", jobs: ["WAR"], level: 100, attacks: 1, length: 30, data: "{}",
  };
  const list = async (change: Partial<typeof DEFAULT_GALLERY_QUERY> = {}, page = 0) =>
    firstValueFrom(service.getPublishedPlans({ ...DEFAULT_GALLERY_QUERY, ...change }, page));
  const refusal = (call: Promise<unknown>) => call.then(() => null, (e) => [e.status, e.error?.error]);

  beforeEach(() => (service = new FightsMockService()));

  it("lists the plans in pages, a removed one only to its owner", async () => {
    const first = await list();
    const second = await list({}, 1);
    expect(first.items.length + second.items.length).toBe(first.total);
    expect([...first.items, ...second.items].some((p) => p.removed)).toBe(false);

    const mine = (await list({ list: "mine" })).items;
    expect(mine.every((p) => p.mine)).toBe(true);
    expect(mine.filter((p) => p.removed)).toHaveLength(1);
    expect((await list({ list: "bookmarked" })).items.some((p) => p.updatedSince)).toBe(true);
  });

  it("filters by fight, jobs and text, and orders by likes or date", async () => {
    const fights = await firstValueFrom(service.getPublishedFights());
    const { items, total } = await list({ fight: fights[0].reference });
    expect(total).toBe(fights[0].count);
    expect(items.every((p) => p.reference === fights[0].reference)).toBe(true);

    expect((await list({ with: ["WAR"] })).items.every((p) => p.jobs.includes("WAR"))).toBe(true);
    expect((await list({ without: ["WAR"] })).items.some((p) => p.jobs.includes("WAR"))).toBe(false);
    expect((await list({ q: "BOB" })).items.map((p) => p.owner)).toEqual(["Bob"]);
    const likes = (await list()).items.map((p) => p.likes);
    expect(likes).toEqual([...likes].sort((a, b) => b - a));
    const dates = (await list({ sort: "new" })).items.map((p) => p.modified);
    expect(dates).toEqual([...dates].sort().reverse());
  });

  it("publishes a plan once: the next time updates the copy, which opens as a plan nobody changes", async () => {
    expect(await firstValueFrom(service.getPublishedFrom("f1"))).toBeNull();
    const made = await firstValueFrom(service.publishPlan(request));
    expect(made.id).toMatch(/^[0-9a-f]{32}$/);

    const updated = await firstValueFrom(service.publishPlan({ ...request, title: "Better", data: '{"level":90}' }));
    expect([updated.id, updated.title, updated.published]).toEqual([made.id, "Better", made.published]);
    expect((await firstValueFrom(service.getPublishedFrom("f1"))).id).toBe(made.id);
    expect(await firstValueFrom(service.getFight(made.id))).toMatchObject({
      name: "Better", data: '{"level":90}', canEdit: false, editorsOnly: true, role: "none", isDraft: false, published: { id: made.id },
    });
    expect((await firstValueFrom(service.getFight("f1"))).published).toBeUndefined();

    await firstValueFrom(service.unpublishPlan(made.id));
    expect(await refusal(firstValueFrom(service.getPublishedPlan(made.id)))).toEqual([404, undefined]);
  });

  it("likes and bookmarks the plans of others, and lets a moderator remove one with a reason", async () => {
    const plan = (await list({ q: "Dave" })).items[0];
    expect(await firstValueFrom(service.likePlan(plan.id, true))).toEqual({ likes: plan.likes + 1, liked: true });
    expect(await firstValueFrom(service.likePlan(plan.id, true))).toEqual({ likes: plan.likes + 1, liked: true });
    expect(await firstValueFrom(service.bookmarkPlan(plan.id, true))).toEqual({ bookmarked: true });
    const mine = (await list({ list: "mine" })).items[0];
    expect(await refusal(firstValueFrom(service.likePlan(mine.id, true)))).toEqual([400, "own"]);

    expect(await refusal(firstValueFrom(service.unpublishPlan(plan.id)))).toEqual([400, "reason"]);
    await firstValueFrom(service.unpublishPlan(plan.id, "Spam"));
    expect((await firstValueFrom(service.getPublishedPlan(plan.id))).removed.reason).toBe("Spam");
  });

  it("refuses to publish over a copy a moderator removed, and more than 50", async () => {
    const removed = await firstValueFrom(service.getPublishedFrom("example-source-6"));
    expect(removed.removed.reason).toBeTruthy();
    const again = service.publishPlan({ ...request, fight: "example-source-6" });
    expect(publishFailureOf(await firstValueFrom(again).catch((e) => e))).toBe("removed");

    const { total } = await list({ list: "mine" });
    for (let i = total; i < 50; i++) {
      await firstValueFrom(service.publishPlan({ ...request, fight: "x" + i }));
    }
    expect(publishFailureOf(await firstValueFrom(service.publishPlan(request)).catch((e) => e))).toBe("limit");
  }, 20000);
});
