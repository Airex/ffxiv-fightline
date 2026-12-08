import { FFLogsService } from "./FFLogs-data.service";
import { LocalStorageService } from "./LocalStorageService";
import { SettingsService } from "./SettingsService";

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
    service = new FFLogsService(null, null, "", "", null, new LocalStorageService());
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
    const service = new FFLogsService(null, null, "", "", settings, new LocalStorageService());
    // a report without the fight: nothing is loaded from FFLogs
    jest.spyOn(service, "getFight").mockResolvedValue({ fights: [], friendlies: [], friendlyPets: [] } as any);

    const parser = await service.getEvents("abc", 1, {}, () => {});

    expect(parser.events).toBeNull();
  });
});
