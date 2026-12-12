import { of, throwError } from "rxjs";
import { CATALOG_PICKS_KEY, IAttackCatalog } from "../core/AttackCatalogs";
import { AttackCatalogService } from "./AttackCatalogService";
import { IFightService } from "./fight/fight.service-interface";
import { IGameService } from "./game.service-interface";
import { LocalStorageService } from "./LocalStorageService";

describe("AttackCatalogService", () => {
  const catalog = (id: string, name = "Catalog " + id): IAttackCatalog => ({
    id, name, isPrivate: false, game: "ffxiv", ref: 93, attacks: [{ name: "Akh Morn" }],
  });

  function setUp(getCatalog: (id: string) => unknown = (id) => of(catalog(id))) {
    const fights = { getCatalog: jest.fn(getCatalog) };
    const service = new AttackCatalogService(
      fights as unknown as IFightService,
      { name: "ffxiv" } as IGameService,
      new LocalStorageService()
    );
    return { service, fights };
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it("keeps the catalogs picked for a boss in the browser", () => {
    const { service } = setUp();

    expect(service.setPicked(93, "a", true)).toEqual(["a"]);
    expect(service.setPicked(93, "b", true)).toEqual(["a", "b"]);
    expect(service.setPicked(94, "c", true)).toEqual(["c"]);

    expect(setUp().service.picked(93)).toEqual(["a", "b"]);
    expect(JSON.parse(localStorage.getItem(CATALOG_PICKS_KEY))).toEqual({ "ffxiv:93": ["a", "b"], "ffxiv:94": ["c"] });
    expect(service.setPicked(93, "a", false)).toEqual(["b"]);
  });

  it("reads the picked catalogs of a boss once", async () => {
    const { service, fights } = setUp();
    service.setPicked(93, "a", true);
    service.setPicked(93, "b", true);

    const first = await service.sources(93);
    const again = await service.sources(93);

    expect(first.map((s) => [s.id, s.name, s.attacks.length])).toEqual([["a", "Catalog a", 1], ["b", "Catalog b", 1]]);
    expect(again).toEqual(first);
    expect(fights.getCatalog).toHaveBeenCalledTimes(2);
    expect(await service.sources(94)).toEqual([]);
  });

  it("asks once for a catalog two callers want at the same time", async () => {
    const { service, fights } = setUp();
    service.setPicked(93, "a", true);

    await Promise.all([service.sources(93), service.sources(93)]);

    expect(fights.getCatalog).toHaveBeenCalledTimes(1);
  });

  it("gives what is read already to a caller that cannot wait", async () => {
    const { service } = setUp();
    service.setPicked(93, "a", true);
    expect(service.ready(93)).toEqual([]);

    await service.sources(93);

    expect(service.ready(93).map((s) => s.id)).toEqual(["a"]);
  });

  it("unpicks a catalog that is gone or no longer public", async () => {
    const { service } = setUp((id) => (id === "gone" ? throwError(() => ({ status: 404 })) : id === "hidden" ? throwError(() => ({ status: 403 })) : of(catalog(id))));
    service.setPicked(93, "gone", true);
    service.setPicked(93, "hidden", true);
    service.setPicked(93, "a", true);

    const sources = await service.sources(93);

    expect(sources.map((s) => s.id)).toEqual(["a"]);
    expect(service.picked(93)).toEqual(["a"]);
  });

  // the user's own private catalog while signed out, or the server not answering
  it("keeps a catalog picked when it could not be read now, and tries again", async () => {
    let status = 401;
    const { service, fights } = setUp((id) => (status ? throwError(() => ({ status })) : of(catalog(id))));
    service.setPicked(93, "mine", true);

    expect(await service.sources(93)).toEqual([]);
    status = 503;
    expect(await service.sources(93)).toEqual([]);
    expect(service.picked(93)).toEqual(["mine"]);

    status = null;
    expect((await service.sources(93)).map((s) => s.id)).toEqual(["mine"]);
    expect(fights.getCatalog).toHaveBeenCalledTimes(3);
  });

  it("offers a catalog as it was just saved, without asking the server", async () => {
    const { service, fights } = setUp();
    service.setPicked(93, "a", true);
    await service.sources(93);

    service.remember({ ...catalog("a", "Renamed"), attacks: [{ name: "Akh Morn" }, { name: "Gigaflare" }] });

    expect((await service.sources(93)).map((s) => [s.name, s.attacks.length])).toEqual([["Renamed", 2]]);
    expect(fights.getCatalog).toHaveBeenCalledTimes(1);
  });

  it("offers the sequences of a catalog with its attacks, none for a catalog without them", async () => {
    const { service } = setUp();
    const sequences = [{ name: "Opening", attacks: [{ at: 0, attack: { name: "Akh Morn" } }] }];
    service.setPicked(93, "a", true);
    service.setPicked(93, "b", true);

    service.remember({ ...catalog("a", "With"), sequences });
    service.remember(catalog("b", "Without"));

    expect(service.ready(93).map((s) => [s.name, s.sequences])).toEqual([["With", sequences], ["Without", []]]);
  });

  it("forgets a catalog that was removed", async () => {
    const { service } = setUp();
    service.setPicked(93, "a", true);
    await service.sources(93);

    service.forget(93, "a");

    expect(service.picked(93)).toEqual([]);
    expect(service.ready(93)).toEqual([]);
  });
});
