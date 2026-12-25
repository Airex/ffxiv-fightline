import type { HttpClient } from "@angular/common/http";
import { firstValueFrom, Observable, of } from "rxjs";
import { loadRotationJob } from "../../core/Rotation/jobs";
import { simulate } from "../../core/Rotation/simulate";
import { cleanRotation } from "../../core/Rotation/storage";
import { DEFAULT_ROTATION_QUERY, parsePreview, PublishRotationRequest, RotationGalleryQuery } from "../../core/RotationGallery";
import { RotationGalleryService } from "./rotationGallery.service";
import { RotationGalleryMockService } from "./rotationGallery.service-mock";

describe("RotationGalleryService", () => {
  let http: { get: jest.Mock; post: jest.Mock };
  let service: RotationGalleryService;
  // the header has the token of this site sent, if there is one: a visitor is asked for none
  const options = { headers: { fightService: "true" } };

  beforeEach(() => {
    http = { get: jest.fn(() => of(null)), post: jest.fn(() => of(null)) };
    service = new RotationGalleryService(http as unknown as HttpClient, "https://site/");
  });

  it("asks for a page of the list with the filters that are set, for the jobs, and for a rotation", () => {
    service.list(DEFAULT_ROTATION_QUERY, 0);
    service.list({ list: "mine", job: "DRK", q: "2.5", sort: "new" }, 2);
    service.jobs();
    service.get("r1");

    expect(http.get.mock.calls).toEqual([
      ["https://site/api/rotations/list", { ...options, params: { list: "all", sort: "top", page: "0" } }],
      ["https://site/api/rotations/list", { ...options, params: { list: "mine", job: "DRK", q: "2.5", sort: "new", page: "2" } }],
      ["https://site/api/rotations/jobs", options],
      ["https://site/api/rotations/item/r1", options],
    ]);
  });

  it("sends each change as the server takes it", () => {
    const request = { id: null, title: "Standard" } as PublishRotationRequest;
    service.publish(request);
    service.unpublish("r1");
    service.unpublish("r1", "Names in it");
    service.like("r1", true);
    service.bookmark("r1", false);
    service.seen("r1");
    service.complain("r1", "Spam");

    expect(http.post.mock.calls).toEqual([
      ["https://site/api/rotations/publish", request, options],
      ["https://site/api/rotations/item/r1/unpublish", {}, options],
      ["https://site/api/rotations/item/r1/unpublish", { reason: "Names in it" }, options],
      ["https://site/api/rotations/item/r1/like", { on: true }, options],
      ["https://site/api/rotations/item/r1/bookmark", { on: false }, options],
      ["https://site/api/rotations/item/r1/seen", null, options],
      ["https://site/api/rotations/item/r1/report", { reason: "Spam" }, options],
    ]);
  });
});

describe("RotationGalleryMockService", () => {
  let service: RotationGalleryMockService;
  const list = (change: Partial<RotationGalleryQuery> = {}, page = 0) =>
    firstValueFrom(service.list({ ...DEFAULT_ROTATION_QUERY, ...change }, page));
  const refusal = (call: Observable<unknown>) => firstValueFrom(call).then(() => null, (e) => [e.status, e.error?.error]);
  const request: PublishRotationRequest = {
    id: null, title: "New one", description: null, job: "DRK", level: 100, data: "{}", preview: "{}", pps: 1, gcd: 250, opener: 30, loop: 0, buffs: false,
  };

  beforeEach(() => (service = new RotationGalleryMockService()));

  it("lists real openers in pages, with previews that can be read and copies the planner opens", async () => {
    const first = await list();
    const second = await list({}, 1);
    const all = [...first.items, ...second.items];
    expect(all.length).toBe(first.total);
    expect(all.every((r) => parsePreview(r.preview) && !r.removed)).toBe(true);
    expect(all.map((r) => r.likes)).toEqual(all.map((r) => r.likes).sort((a, b) => b - a));

    const { rotation, data } = await firstValueFrom(service.get(all[0].id));
    const job = await loadRotationJob(rotation.job);
    const doc = cleanRotation(JSON.parse(data), job);
    expect([doc.name, simulate(job, doc).total.pps]).toEqual([rotation.title, rotation.pps]);
    expect(rotation.loop).toBeGreaterThan(0);
  });

  it("filters by job, text and list, a removed one only for its owner", async () => {
    expect((await list({ job: "DRK" })).items.map((r) => r.job)).toEqual(["DRK"]);
    expect((await list({ q: "BOB" })).items.every((r) => r.owner === "Bob")).toBe(true);
    const mine = (await list({ list: "mine" })).items;
    expect([mine.length, mine.filter((r) => r.removed).length]).toEqual([2, 1]);
    expect((await list({ list: "bookmarked" })).items.map((r) => r.updatedSince)).toEqual([true]);
    const jobs = await firstValueFrom(service.jobs());
    expect(jobs).toContainEqual({ job: "DRK", count: 1 });
    // the only Warrior was removed by a moderator
    expect(jobs.some((j) => j.job === "WAR")).toBe(false);
  });

  it("likes others' rotations, not the user's own, and bookmarks", async () => {
    const [top] = (await list()).items;
    expect(await firstValueFrom(service.like(top.id, false))).toEqual({ likes: top.likes - 1, liked: false });
    const own = (await list({ list: "mine" })).items[0];
    expect(await refusal(service.like(own.id, true))).toEqual([400, "own"]);
    const [marked] = (await list({ list: "bookmarked" })).items;
    await firstValueFrom(service.seen(marked.id));
    expect((await list({ list: "bookmarked" })).items[0].updatedSince).toBe(false);
    await firstValueFrom(service.bookmark(marked.id, false));
    expect((await list({ list: "bookmarked" })).total).toBe(0);
  });

  it("publishes a new rotation, and one in place of another, which keeps its id", async () => {
    const made = await firstValueFrom(service.publish(request));
    expect(made).toMatchObject({ title: "New one", mine: true, likes: 0 });
    expect(made.id).toMatch(/^[0-9a-f]{32}$/);
    const again = await firstValueFrom(service.publish({ ...request, id: made.id, title: "Better" }));
    expect([again.id, again.title, again.published]).toEqual([made.id, "Better", made.published]);
    expect((await firstValueFrom(service.get(made.id))).rotation.title).toBe("Better");
  });

  it("refuses what the server refuses", async () => {
    const others = (await list({ q: "Alice" })).items[0];
    const removed = (await list({ list: "mine" })).items.find((r) => r.removed);
    expect(await refusal(service.publish({ ...request, id: others.id }))).toEqual([403, undefined]);
    expect(await refusal(service.publish({ ...request, id: "f".repeat(32) }))).toEqual([404, undefined]);
    expect(await refusal(service.publish({ ...request, id: removed.id }))).toEqual([409, "removed"]);
    expect(await refusal(service.unpublish(others.id))).toEqual([403, undefined]);
    // two of the user's own are there already
    await Promise.all(Array.from({ length: 48 }, () => firstValueFrom(service.publish(request))));
    expect(await refusal(service.publish(request))).toEqual([409, "limit"]);
  });

  it("unpublishes the user's own, and marks another's as removed for a moderator with a reason", async () => {
    const own = (await list({ list: "mine" })).items.find((r) => !r.removed);
    await firstValueFrom(service.unpublish(own.id));
    expect(await refusal(service.get(own.id))).toEqual([404, undefined]);
    const removable = (await list({ q: "Dave" })).items[0];
    expect(await refusal(service.unpublish(removable.id))).toEqual([400, "reason"]);
    await firstValueFrom(service.unpublish(removable.id, "Names in it"));
    expect((await firstValueFrom(service.get(removable.id))).rotation.removed.reason).toBe("Names in it");
  });
});
