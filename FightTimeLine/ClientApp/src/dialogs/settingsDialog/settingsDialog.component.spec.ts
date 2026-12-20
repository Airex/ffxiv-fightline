import { NzModalRef } from "ng-zorro-antd/modal";
import { defaultView, IPresetStorage } from "../../core/Models";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import { IGameService } from "../../services/game.service-interface";
import { LocalStorageService } from "../../services/LocalStorageService";
import { SettingsService } from "../../services/SettingsService";
import { VisStorageService } from "../../services/VisStorageService";
import { SettingsDialogData } from "./settings.model";
import { SettingsDialogComponent } from "./settingsDialog.component";
import { createMember, createParty, loadParties } from "../../core/Parties";
import { IAuthenticationService } from "../../services/authentication/authentication.service-interface";

describe("SettingsDialogComponent", () => {
  let storage: LocalStorageService;
  let settingsService: SettingsService;
  let dialogRef: { destroy: jest.Mock };
  let dispatcher: { dispatch: jest.Mock };
  let presenter: { presets: IPresetStorage; selectedPreset?: string };

  const preset = () => ({ filter: { abilities: {} }, view: defaultView(), jobFilters: {} });

  const open = (showImport = true, data?: SettingsDialogData, signedIn = false) => new SettingsDialogComponent(
    dialogRef as unknown as NzModalRef,
    settingsService,
    storage,
    { presenter } as unknown as VisStorageService,
    dispatcher as unknown as DispatcherService<DispatcherPayloads>,
    { showImport } as IGameService,
    data,
    { authenticated: signedIn } as IAuthenticationService);

  beforeEach(() => {
    localStorage.clear();
    storage = new LocalStorageService();
    settingsService = new SettingsService(storage);
    dialogRef = { destroy: jest.fn() };
    dispatcher = { dispatch: jest.fn() };
    presenter = { presets: {} };
  });

  it("starts unchanged, on the plan defaults", () => {
    const dialog = open();

    expect(dialog.active.id).toBe("plan");
    expect(dialog.dirty).toBe(false);
  });

  // the Filter panel of a plan opens the settings at the presets
  it("has an Account section only while signed in, last, never changed and with nothing to restore", () => {
    expect(open().sections.map(s => s.id)).not.toContain("account");

    const dialog = open(true, { section: "account" }, true);

    expect(dialog.sections.map(s => s.id).pop()).toBe("account");
    expect(dialog.active.id).toBe("account");
    dialog.draft.teamwork!.displayName = "Me";
    expect(dialog.sectionDirty(dialog.active)).toBe(false);
    expect(dialog.canRestore).toBe(false);
  });

  // the page goes home after the account is deleted: the settings go too
  it("closes when the account is deleted, without saving", () => {
    const dialog = open(true, undefined, true);
    dialog.draft.teamwork!.displayName = "Me";

    dialog.accountDeleted();

    expect(dialogRef.destroy).toHaveBeenCalled();
    expect(settingsService.load().teamwork?.displayName).not.toBe("Me");
  });

  it("starts on the section it is opened with", () => {
    expect(open(true, { section: "presets" }).active.id).toBe("presets");
  });

  it("starts on the first section when the one asked for is not there", () => {
    expect(open(false, { section: "fflogs" }).active.id).toBe("plan");
  });

  // the FFLogs tab used to be left out without its settings, and saving then failed
  it("leaves FFLogs out for a game without import, and still saves", () => {
    const dialog = open(false);
    dialog.draft.teamwork!.displayName = "Me";

    dialog.save();

    expect(dialog.sections.map(s => s.id)).not.toContain("fflogs");
    expect(settingsService.load().teamwork!.displayName).toBe("Me");
  });

  it("marks the section with changes", () => {
    const dialog = open();
    dialog.draft.colors!.Healing = "#000000";

    expect(dialog.dirty).toBe(true);
    expect(dialog.sections.filter(s => dialog.sectionDirty(s)).map(s => s.id)).toEqual(["colors"]);
  });

  it("saves the changes, tells the app and closes", () => {
    const dialog = open();
    dialog.draft.main!.defaultView!.compactView = true;
    dialog.draft.fflogsImport!.sortOrderAfterImport = ["DD", "Heal", "Tank"];

    dialog.save();

    const saved = settingsService.load();
    expect(saved.main!.defaultView!.compactView).toBe(true);
    expect(saved.fflogsImport!.sortOrderAfterImport).toEqual(["DD", "Heal", "Tank"]);
    expect(dispatcher.dispatch).toHaveBeenCalledWith("updateSettings");
    expect(dialogRef.destroy).toHaveBeenCalled();
  });

  it("saves Party at the top as part of the default view", () => {
    const dialog = open();
    expect(dialog.draft.main!.defaultView!.partyAtTop).toBe(false);
    dialog.draft.main!.defaultView!.partyAtTop = true;

    dialog.save();

    expect(settingsService.load().main!.defaultView!.partyAtTop).toBe(true);
  });

  it("forgets the changes on cancel", () => {
    const dialog = open();
    dialog.draft.teamwork!.displayName = "Me";

    dialog.cancel();

    expect(settingsService.load().teamwork!.displayName).toBe("");
    expect(dialogRef.destroy).toHaveBeenCalled();
  });

  it("restores the defaults of the active section only", () => {
    const saved = settingsService.load();
    saved.colors!.Healing = "#000000";
    saved.teamwork!.displayName = "Me";
    settingsService.save(saved);
    const dialog = open();
    dialog.select("colors");

    expect(dialog.canRestore).toBe(true);
    dialog.restoreDefaults();

    expect(dialog.draft.colors!.Healing).toBe("#4ac312");
    expect(dialog.draft.teamwork!.displayName).toBe("Me");
    expect(dialog.canRestore).toBe(false);
  });

  it("does not restore presets", () => {
    const dialog = open();
    dialog.select("presets");

    expect(dialog.active.part).toBeUndefined();
    expect(dialog.canRestore).toBe(false);
  });

  // presets used to be deleted at once, even when the dialog was then cancelled
  it("keeps a deleted preset on cancel", () => {
    storage.setObject("presets", { Tanks: preset() });
    const dialog = open();
    dialog.presets[0].removed = true;

    dialog.cancel();

    expect(Object.keys(storage.getObject<IPresetStorage>("presets"))).toEqual(["Tanks"]);
  });

  it("stores renamed and deleted presets on save, and updates the open plan", () => {
    storage.setObject("presets", { Tanks: preset(), All: preset() });
    presenter.selectedPreset = "All";
    const dialog = open();
    dialog.presets.find(p => p.original === "All")!.name = "Everyone";
    dialog.presets.find(p => p.original === "Tanks")!.removed = true;

    expect(dialog.dirty).toBe(true);
    dialog.save();

    expect(Object.keys(storage.getObject<IPresetStorage>("presets"))).toEqual(["Everyone"]);
    expect(Object.keys(presenter.presets)).toEqual(["Everyone"]);
    expect(presenter.selectedPreset).toBe("Everyone");
  });

  it("moves through the menu with the arrow keys", () => {
    const dialog = open();
    const event = {
      key: "ArrowUp",
      preventDefault: jest.fn(),
      currentTarget: { querySelector: () => null }
    } as unknown as KeyboardEvent;

    dialog.onMenuKey(event);

    expect(dialog.active.id).toBe("teamwork");
    expect(event.preventDefault).toHaveBeenCalled();
  });

  describe("parties", () => {
    it("saves the parties changed, and marks their section", () => {
      const dialog = open();
      const parties = dialog.sections.find(s => s.id === "parties");
      expect(dialog.sectionDirty(parties)).toBe(false);

      dialog.parties.parties.push(createParty("Static", [createMember("Ann", "WHM")]));

      expect(dialog.sectionDirty(parties)).toBe(true);
      dialog.save();
      expect(loadParties(storage).parties.map(p => p.name)).toEqual(["Static"]);
    });

    it("forgets the parties changed on Cancel", () => {
      const dialog = open();
      dialog.parties.parties.push(createParty("Static"));

      dialog.cancel();

      expect(loadParties(storage).parties).toEqual([]);
    });
  });
});
