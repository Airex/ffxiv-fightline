import { LocalStorageService } from "./LocalStorageService";
import { ActivitySource, RecentActivityService } from "./RecentActivitiesService";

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
