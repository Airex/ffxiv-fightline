import { LocalStorageService } from "../services/LocalStorageService";
import { PresenterManager } from "./PresentationManager";

// what is changed on the timeline page without saving the fight is kept per fight on the device
describe("PresenterManager save and load", () => {
  let presenter: PresenterManager;

  beforeEach(() => {
    localStorage.clear();
    presenter = new PresenterManager(new LocalStorageService());
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("keeps the fight level", () => {
    presenter.fightLevel = 70;
    presenter.save("fight");

    presenter.reset();
    expect(presenter.fightLevel).toBe(100);

    expect(presenter.load("fight")).toBe(true);
    expect(presenter.fightLevel).toBe(70);
  });

  it("keeps the level of each fight apart", () => {
    presenter.fightLevel = 70;
    presenter.save("first");
    presenter.fightLevel = 90;
    presenter.save("second");

    presenter.reset();
    presenter.load("first");
    expect(presenter.fightLevel).toBe(70);

    presenter.reset();
    presenter.load("second");
    expect(presenter.fightLevel).toBe(90);
  });

  it("leaves the level alone when nothing was kept for the fight", () => {
    presenter.fightLevel = 80;

    expect(presenter.load("unknown")).toBe(false);
    expect(presenter.fightLevel).toBe(80);
  });

  it("leaves the level alone for state kept by an older version, which has none", () => {
    localStorage.setItem("presenter_old", JSON.stringify({ filter: null, view: null }));
    presenter.fightLevel = 80;

    presenter.load("old");

    expect(presenter.fightLevel).toBe(80);
  });
});
