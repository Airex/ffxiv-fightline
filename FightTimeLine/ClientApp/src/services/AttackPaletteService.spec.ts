import { CatalogSource } from "../core/AttackCatalogs";
import { KnownAttack } from "../core/AttackLibrary";
import { AttackCatalogService } from "./AttackCatalogService";
import { AttackPaletteService } from "./AttackPaletteService";

describe("AttackPaletteService", () => {
  const known = (key: string): KnownAttack => ({ key, name: key, count: 1, attack: { name: key, offset: "00:10" } });
  const source = (id: string): CatalogSource => ({ id, name: id, attacks: [{ name: "Akh Morn" }] });

  function setUp(ready: CatalogSource[] = [], read: Promise<CatalogSource[]> = Promise.resolve(ready)) {
    const picked = { ready: jest.fn(() => ready), sources: jest.fn(() => read) };
    const service = new AttackPaletteService(picked as unknown as AttackCatalogService);
    const changes = jest.fn();
    service.changed.subscribe(changes);
    return { service, picked, changes };
  }

  it("arms one attack at a time, and tells when the armed one changes", () => {
    const { service, changes } = setUp();

    service.arm(known("a"));
    service.arm(known("a"));
    expect(service.armed.key).toBe("a");
    expect(changes).toHaveBeenCalledTimes(1);

    service.arm(known("b"));
    service.disarm();
    service.disarm();
    expect(service.armed).toBeNull();
    expect(changes).toHaveBeenCalledTimes(3);
  });

  it("has no catalogs for a plan without a boss", async () => {
    const { service, picked } = setUp([source("a")]);

    await service.loadCatalogs();

    expect(service.catalogs).toEqual([]);
    expect(picked.sources).not.toHaveBeenCalled();
  });

  it("takes what is read already at once, then what the server gives", async () => {
    const a = source("a");
    const b = source("b");
    let answer: (sources: CatalogSource[]) => void;
    const { service, picked, changes } = setUp([a], new Promise((resolve) => (answer = resolve)));
    service.boss = () => 93;

    const loading = service.loadCatalogs();
    expect(service.catalogs).toEqual([a]);
    expect(picked.ready).toHaveBeenCalledWith(93);

    answer([a, b]);
    await loading;
    expect(service.catalogs).toEqual([a, b]);
    expect(changes).toHaveBeenCalledTimes(2);
  });

  it("does not tell of catalogs that did not change", async () => {
    const a = source("a");
    const { service, changes } = setUp([a]);
    service.boss = () => 93;

    await service.loadCatalogs();
    await service.loadCatalogs();

    expect(changes).toHaveBeenCalledTimes(1);
  });

  it("drops the answer for a boss the plan no longer has", async () => {
    let first: (sources: CatalogSource[]) => void;
    const { service, picked } = setUp();
    picked.sources.mockReturnValueOnce(new Promise((resolve) => (first = resolve)) as never);
    picked.sources.mockReturnValueOnce(Promise.resolve([source("of94")]) as never);
    let boss = 93;
    service.boss = () => boss;

    const old = service.loadCatalogs();
    boss = 94;
    await service.loadCatalogs();
    first([source("of93")]);
    await old;

    expect(service.catalogs.map((c) => c.id)).toEqual(["of94"]);
  });
});
