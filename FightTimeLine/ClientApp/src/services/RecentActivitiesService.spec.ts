import { LocalStorageService } from "./LocalStorageService";
import { ActivitySource, RecentActivityService, RecentAfterChange } from "./RecentActivitiesService";

describe("RecentActivityService.register", () => {
  let service: RecentActivityService;

  beforeEach(() => {
    localStorage.clear();
    service = new RecentActivityService(new LocalStorageService());
  });

  it("adds a new activity", () => {
    service.register({ id: "a", name: "New", url: "/a", source: ActivitySource.Timeline });

    expect(service.load().activities.map((a) => a.name)).toEqual(["New"]);
  });

  it("takes the new name and time of an activity that is registered again", () => {
    service.register({
      id: "a",
      name: "New",
      url: "/a",
      source: ActivitySource.Timeline,
      timestamp: new Date(2020, 0, 1),
    });

    service.register({ id: "a", name: "My plan", url: "/a", source: ActivitySource.Timeline });

    const activities = service.load().activities;
    expect(activities.length).toBe(1);
    expect(activities[0].name).toBe("My plan");
    expect(new Date(activities[0].timestamp).getFullYear()).toBeGreaterThan(2020);
  });

  it("keeps an activity pinned when it is registered again", () => {
    service.register({ id: "a", name: "New", url: "/a" });
    const storage = service.load();
    storage.activities[0].pinned = true;
    service.save(storage);

    service.register({ id: "a", name: "My plan", url: "/a" });

    expect(service.load().activities[0].pinned).toBe(true);
  });

  it("moves an activity that is registered again to the end, where the newest are", () => {
    service.register({ id: "a", name: "A", url: "/a" });
    service.register({ id: "b", name: "B", url: "/b" });

    service.register({ id: "a", name: "A", url: "/a" });

    expect(service.load().activities.map((a) => a.id)).toEqual(["b", "a"]);
  });
});

describe("RecentAfterChange", () => {
  let service: RecentActivityService;
  let later: RecentAfterChange;

  beforeEach(() => {
    localStorage.clear();
    service = new RecentActivityService(new LocalStorageService());
    later = new RecentAfterChange(service);
  });

  it("lists a plan only once a change of it is stored", () => {
    later.wait({ id: "a", name: "New", url: "/a", source: ActivitySource.Timeline });
    expect(service.load().activities).toEqual([]);

    later.stored();

    expect(service.load().activities.map((a) => a.id)).toEqual(["a"]);
  });

  it("lists it once, not again with every change", () => {
    later.wait({ id: "a", name: "New", url: "/a" });
    later.stored();
    service.register({ id: "a", name: "My plan", url: "/a" });

    later.stored();

    expect(service.load().activities.map((a) => a.name)).toEqual(["My plan"]);
  });

  it("does not list a plan that got its entry another way", () => {
    later.wait({ id: "a", name: "New", url: "/a" });
    later.cancel();

    later.stored();

    expect(service.load().activities).toEqual([]);
  });
});

describe("RecentActivityService.describe", () => {
  let service: RecentActivityService;

  beforeEach(() => {
    localStorage.clear();
    service = new RecentActivityService(new LocalStorageService());
  });

  it("keeps what the plan holds with its entry, which keeps its place and time", () => {
    const time = new Date(2020, 0, 1);
    service.register({ id: "a", name: "A", url: "/a", timestamp: time });
    service.register({ id: "b", name: "B", url: "/b" });

    service.describe("A", { boss: "Boss", jobs: ["WAR"], attacks: 2 });

    const activities = service.load().activities;
    expect(activities.map((a) => a.id)).toEqual(["a", "b"]);
    expect(activities[0].summary).toEqual({ boss: "Boss", jobs: ["WAR"], attacks: 2 });
    expect(new Date(activities[0].timestamp).getTime()).toBe(time.getTime());
  });

  it("does not list a plan that is not listed", () => {
    service.describe("a", { attacks: 1 });

    expect(service.load().activities).toEqual([]);
  });

  it("keeps the summary when the plan is registered again", () => {
    service.register({ id: "a", name: "New", url: "/a" });
    service.describe("a", { attacks: 1 });

    service.register({ id: "a", name: "My plan", url: "/a" });

    expect(service.load().activities[0].summary).toEqual({ attacks: 1 });
  });
});
