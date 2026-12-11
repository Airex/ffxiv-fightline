import { LocalStorageService } from "../services/LocalStorageService";
import { Holders } from "./Holders";
import { defaultFilter, defaultView, IPresetTemplate } from "./Models";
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

describe("PresenterManager and the chosen preset", () => {
  let presenter: PresenterManager;

  beforeEach(() => {
    localStorage.clear();
    presenter = new PresenterManager(new LocalStorageService());
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("keeps the preset chosen for a plan", () => {
    presenter.selectedPreset = "Tanks";
    presenter.save("fight");
    presenter.reset();

    presenter.load("fight");

    expect(presenter.selectedPreset).toBe("Tanks");
  });

  // the id of the plan used to stand in for a preset, and the Filter menu offered to attach it
  it("has no chosen preset for a plan that none was chosen for", () => {
    presenter.save("fight");

    presenter.load("fight");

    expect(presenter.selectedPreset).toBeUndefined();
  });

  it("has no chosen preset for a plan nothing was kept for", () => {
    presenter.load("unknown");

    expect(presenter.selectedPreset).toBeUndefined();
  });

  it("drops the id of the plan that an older version kept as the preset", () => {
    localStorage.setItem("presenter_fight", JSON.stringify({ name: "fight" }));

    presenter.load("fight");

    expect(presenter.selectedPreset).toBeUndefined();
  });

  // the presenter is one for all the plans opened on the page
  it("does not carry the chosen preset into the next plan", () => {
    presenter.selectedPreset = "Tanks";

    presenter.reset();

    expect(presenter.selectedPreset).toBeUndefined();
  });
});

describe("PresenterManager.loadTemplate", () => {
  const holders = { jobs: { getAll: () => [{ id: "j1", job: { name: "WAR" } }] } } as unknown as Holders;
  let presenter: PresenterManager;

  beforeEach(() => {
    presenter = new PresenterManager(new LocalStorageService());
  });

  it("takes the filter, the view and the rows of each job from the preset", () => {
    const filter = defaultFilter();
    filter.abilities.enmity = false;
    const preset = {
      filter,
      view: { ...defaultView(), buffmap: true },
      jobFilters: { WAR: { abilityHidden: ["Rampart"] } }
    };

    presenter.loadTemplate(preset, holders);

    expect(presenter.filter).toEqual(filter);
    expect(presenter.view.buffmap).toBe(true);
    expect(presenter.jobFilter("j1").abilityHidden).toEqual(["Rampart"]);
  });

  it("copies the preset, so the plan can change without changing it", () => {
    const preset = { filter: defaultFilter(), view: defaultView(), jobFilters: { WAR: { abilityHidden: ["Rampart"] } } };
    presenter.loadTemplate(preset, holders);

    presenter.filter.abilities.enmity = false;
    presenter.view.buffmap = true;
    presenter.setHiddenAbility("j1", "Reprisal", true);

    expect(preset).toEqual({ filter: defaultFilter(), view: defaultView(), jobFilters: { WAR: { abilityHidden: ["Rampart"] } } });
  });

  it("gives a preset of an older version the view options it lacks", () => {
    const preset = { filter: defaultFilter(), view: { buffmap: true }, jobFilters: {} } as unknown as IPresetTemplate;

    presenter.loadTemplate(preset, holders);

    expect(presenter.view).toEqual({ ...defaultView(), buffmap: true });
  });
});

describe("PresenterManager and view options for this tab only", () => {
  let presenter: PresenterManager;

  beforeEach(() => {
    localStorage.clear();
    presenter = new PresenterManager(new LocalStorageService());
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("shows the option, and saves the value it had before", () => {
    presenter.setViewForTab("pullComparison", true);
    expect(presenter.view.pullComparison).toBe(true);

    presenter.save("fight");
    presenter.reset();
    presenter.load("fight");
    expect(presenter.view.pullComparison).toBe(false);
  });

  it("gives the option its value back when it ends", () => {
    presenter.setViewForTab("pullComparison", true);
    presenter.setViewForTab("pullComparison", true);
    presenter.endViewForTab("pullComparison");
    expect(presenter.view.pullComparison).toBe(false);
  });

  it("leaves a preset made meanwhile as the view was", () => {
    presenter.setViewForTab("pullComparison", true);
    const preset = presenter.generatePresetTemplate({ jobs: { get: () => undefined } } as never);
    expect(preset.view.pullComparison).toBe(false);
  });
});
