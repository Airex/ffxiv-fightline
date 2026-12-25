import { LocalStorageService } from "./LocalStorageService";
import { defaultSettings, FFLogsImportBossAttacksSource, mergeSettings, SettingsService } from "./SettingsService";

describe("mergeSettings", () => {
  it("fills a nested setting the stored settings lack with its default", () => {
    const merged = mergeSettings(defaultSettings(), {
      main: { defaultView: { buffmap: true } }
    });

    expect(merged.main!.defaultView!.buffmap).toBe(true);
    expect(merged.main!.defaultView!.statusesAsRows).toBe(false);
    expect(merged.main!.defaultFilter!.abilities.partyHealingBuff).toBe(true);
  });

  it("takes a stored array whole, not merged with the default one", () => {
    const merged = mergeSettings(defaultSettings(), { fflogsImport: { sortOrderAfterImport: ["DD"] } });

    expect(merged.fflogsImport!.sortOrderAfterImport).toEqual(["DD"]);
  });

  it("keeps the default for a stored null or undefined", () => {
    const merged = mergeSettings(defaultSettings(), { teamwork: null, colors: { SelfShield: undefined } });

    expect(merged.teamwork).toEqual({ displayName: "" });
    expect(merged.colors!.SelfShield).toBe("#ff9900");
  });

  it("keeps stored values that have no default", () => {
    const merged = mergeSettings(defaultSettings(), { colors: { Pet: "#123456" } });

    expect(merged.colors!.Pet).toBe("#123456");
  });

  it("gives the defaults for nothing stored", () => {
    expect(mergeSettings(defaultSettings(), null)).toEqual(defaultSettings());
  });
});

describe("SettingsService", () => {
  let service: SettingsService;

  beforeEach(() => {
    localStorage.clear();
    service = new SettingsService(new LocalStorageService());
  });

  it("loads the defaults in a new browser", () => {
    expect(service.load()).toEqual(defaultSettings());
  });

  it("loads what was saved", () => {
    const settings = service.load();
    settings.fflogsImport!.bossAttacksSource = FFLogsImportBossAttacksSource.Damage;
    settings.colors!.Utility = "#abcdef";
    service.save(settings);

    const loaded = service.load();
    expect(loaded.fflogsImport!.bossAttacksSource).toBe("damage");
    expect(loaded.colors!.Utility).toBe("#abcdef");
  });

  it("keeps following the boss's timeline switched off; nothing is stored of it at first", () => {
    const settings = service.load();
    expect(settings.main!.pullAlign).toBeUndefined();
    settings.main!.pullAlign = false;
    service.save(settings);

    expect(service.load().main!.pullAlign).toBe(false);
  });

  // the defaults used to be one shared object: changing a loaded setting changed them
  it("gives a new object every load", () => {
    service.load().main!.defaultView!.buffmap = true;

    expect(service.load().main!.defaultView!.buffmap).toBe(false);
  });

  it("gives settings saved by an older version the options added since", () => {
    localStorage.setItem("settings", JSON.stringify({
      main: { defaultView: { buffmap: true }, defaultFilter: { abilities: { damage: false } } },
      colors: { SelfShield: "#000000" }
    }));

    const loaded = service.load();
    expect(loaded.main!.defaultView!.statusesAsRows).toBe(false);
    expect(loaded.main!.defaultFilter!.abilities.damage).toBe(false);
    expect(loaded.main!.defaultFilter!.attacks!.isMagical).toBe(true);
    expect(loaded.colors!.SelfShield).toBe("#000000");
    expect(loaded.colors!.TargetDefense).toBe("#4083f2");
    expect(loaded.teamwork!.displayName).toBe("");
  });
});
