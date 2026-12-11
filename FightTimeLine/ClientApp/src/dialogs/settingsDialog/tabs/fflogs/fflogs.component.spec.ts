import { of, throwError } from "rxjs";
import { FFLogsAuthService, FFLogsStatus } from "src/services/FFLogsAuthService";
import { IGameService } from "src/services/game.service-interface";
import { IFFlogsImportSettings } from "src/services/SettingsService";
import { SettingsDialogFflogsTabComponent } from "./fflogs.component";

describe("SettingsDialogFflogsTabComponent, the FFLogs account", () => {
  let status: FFLogsStatus;
  let auth: { status: () => FFLogsStatus; load: jest.Mock; connect: jest.Mock; disconnect: jest.Mock };
  let getCharacters: jest.Mock;
  let settings: IFFlogsImportSettings;

  const characters = [
    { id: 5, name: "Char A", server: "Tonberry", region: "JP", hidden: false },
    { id: 6, name: "Char B", server: "Twintania", region: "EU", hidden: true },
  ];
  const settle = () => new Promise(resolve => setTimeout(resolve));

  const create = () => {
    const tab = new SettingsDialogFflogsTabComponent(
      { info: jest.fn() } as any,
      { instant: (key: string) => key } as any,
      auth as unknown as FFLogsAuthService,
      { dataService: { getCharacters } } as unknown as IGameService,
      { markForCheck: jest.fn() } as any);
    tab.settings = settings;
    tab.ngOnInit();
    return tab;
  };

  beforeEach(() => {
    status = { configured: true, connected: true, name: "User" };
    auth = {
      status: () => status,
      load: jest.fn(async () => status),
      connect: jest.fn(async () => status = { configured: true, connected: true, name: "User" }),
      disconnect: jest.fn(async () => true),
    };
    getCharacters = jest.fn(() => of(characters));
    settings = { characterName: "", characterServer: "", characterRegion: "" } as IFFlogsImportSettings;
  });

  it("lists the shown characters of a connected account", async () => {
    const tab = create();
    await settle();

    expect(tab.characters!.map(c => c.id)).toEqual([5]);
  });

  it("keeps a hidden character listed when it is the one picked", async () => {
    settings.characterId = 6;
    const tab = create();
    await settle();

    expect(tab.characters!.map(c => c.id)).toEqual([5, 6]);
  });

  it("does not ask FFLogs for characters when not connected", async () => {
    status = { configured: true, connected: false, name: null };
    const tab = create();
    await settle();

    expect(getCharacters).not.toHaveBeenCalled();
    expect(tab.characters).toBeNull();
  });

  it("fills the name and server from the character picked", async () => {
    const tab = create();
    await settle();

    tab.characterId = 5;

    expect(settings).toMatchObject({ characterId: 5, characterName: "Char A", characterServer: "Tonberry", characterRegion: "JP" });
  });

  it("stops using the account character once the name or server is changed by hand", async () => {
    const tab = create();
    await settle();
    tab.characterId = 5;

    tab.manualChange();
    expect(settings.characterId).toBeNull();

    tab.characterId = 5;
    tab.server = "Twintania|EU";
    expect(settings.characterId).toBeNull();
    expect(settings.characterServer).toBe("Twintania");
  });

  it("lists the characters once connected", async () => {
    status = { configured: true, connected: false, name: null };
    const tab = create();
    await settle();

    tab.connect();
    await settle();

    expect(tab.connecting).toBe(false);
    expect(tab.characters!.length).toBe(1);
  });

  it("forgets the account character on disconnecting", async () => {
    const tab = create();
    await settle();
    tab.characterId = 5;

    tab.disconnect();
    await settle();

    expect(tab.characters).toBeNull();
    expect(settings.characterId).toBeNull();
    expect(settings.characterName).toBe("Char A");
  });

  it("keeps the character when disconnecting fails", async () => {
    auth.disconnect.mockResolvedValue(false);
    const tab = create();
    await settle();
    tab.characterId = 5;

    tab.disconnect();
    await settle();

    expect(settings.characterId).toBe(5);
  });

  it("notes that the list could not be loaded", async () => {
    getCharacters.mockReturnValue(throwError(() => new Error("down")));
    const tab = create();
    await settle();

    expect(tab.charactersFailed).toBe(true);
    expect(tab.characters).toEqual([]);
  });
});
