import { ChangeDetectorRef } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { of, throwError } from "rxjs";
import { Actor, ActorType, Fight, ReportFightsResponse } from "../../core/FFLogs";
import { DRK } from "../../core/Rotation/testing";
import { FFLogsNotConnectedError } from "../../services/FFLogs-data.service";
import { FFLogsAuthService, FFLogsStatus } from "../../services/FFLogsAuthService";
import { IGameService } from "../../services/game.service-interface";
import { LocalStorageService } from "../../services/LocalStorageService";
import { SettingsService } from "../../services/SettingsService";
import { RotationImportDialogComponent } from "./rotationImportDialog.component";

describe("RotationImportDialogComponent", () => {
  const code = "aBcD1234eFgH5678";
  const START = 1_000_000;

  let settingsService: SettingsService;
  let dialogRef: { close: jest.Mock; destroy: jest.Mock };
  let dataService: { getFight: jest.Mock; getParses: jest.Mock; getCharacters: jest.Mock; getPlayerEvents: jest.Mock };
  let cdr: { markForCheck: jest.Mock };
  let status: FFLogsStatus;
  let auth: { status: () => FFLogsStatus; load: jest.Mock; connect: jest.Mock };

  const fight = (f: Partial<Fight>): Fight => ({
    id: 1, boss: 100, name: "Test Boss", zoneID: 1, zoneName: "Zone", start_time: START, end_time: START + 60_000, ...f,
  });
  // placeholder names: no one's own
  const player = (id: number, name: string, type: string, fights = [1, 2]): Actor => ({
    id, guid: 0, name, type: type as ActorType, fights: fights.map((f) => ({ id: f })), server: "World",
  });
  const report = (fights: Fight[]) => ({
    title: "Raid night", owner: "Owner", start: 0, end: 0, zone: 1, fights, phases: [], lang: "en",
    friendlies: [
      player(1, "Player One", "DarkKnight"),
      player(2, "Player Two", "Scholar"),
      player(3, "Player Three", "BlueMage"),
    ],
    friendlyPets: [], enemies: [], enemyPets: [], private: true,
  } as unknown as ReportFightsResponse);

  const open = () => {
    const dialog = new RotationImportDialogComponent(
      dialogRef as unknown as NzModalRef,
      { dataService, jobRegistry: { getJobs: () => [] } } as unknown as IGameService,
      settingsService,
      cdr as unknown as ChangeDetectorRef,
      auth as unknown as FFLogsAuthService,
      { instant: (key: string) => key } as unknown as TranslateService);
    dialog.ngOnInit();
    return dialog;
  };

  const type = (dialog: RotationImportDialogComponent, text: string) => {
    dialog.text = text;
    dialog.onTextChange(text);
  };

  /** Lets the promise callbacks run; loading a job's data takes a few turns. */
  const settle = async (turns = 1) => {
    for (let i = 0; i < turns; i++) {
      await new Promise((resolve) => setTimeout(resolve));
    }
  };

  beforeEach(() => {
    localStorage.clear();
    settingsService = new SettingsService(new LocalStorageService());
    dialogRef = { close: jest.fn(), destroy: jest.fn() };
    cdr = { markForCheck: jest.fn() };
    dataService = {
      getFight: jest.fn().mockResolvedValue(report([fight({ id: 1, kill: true }), fight({ id: 2, bossPercentage: 4210 })])),
      getParses: jest.fn().mockReturnValue(of([])),
      getCharacters: jest.fn().mockReturnValue(of([])),
      getPlayerEvents: jest.fn().mockResolvedValue([
        { type: "cast", timestamp: START + 600, sourceID: 1, targetID: 50, sourceIsFriendly: true, targetIsFriendly: false, ability: { guid: DRK.hardSlash, name: "" } },
        { type: "cast", timestamp: START + 3100, sourceID: 1, targetID: 50, sourceIsFriendly: true, targetIsFriendly: false, ability: { guid: DRK.syphon, name: "" } },
      ]),
    };
    status = { configured: true, connected: true, name: "User" };
    auth = {
      status: () => status,
      load: jest.fn(async () => status),
      connect: jest.fn(async () => status = { configured: true, connected: true, name: "User" }),
    };
    jest.spyOn(console, "error").mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  describe("picking the pull", () => {
    it("lists the pulls of a report, and the players of the one picked", async () => {
      const dialog = open();
      type(dialog, code);
      expect(dialog.view).toBe("loading");
      await settle();

      expect(dialog.view).toBe("fights");
      expect(dialog.killCount).toBe(1);
      dialog.selectFight(dialog.fights[1]);

      expect(dialog.view).toBe("players");
      expect(dialog.fromList).toBe(true);
      // every job FFLogs logs is in the planner by now; a Blue Mage is not a job the app knows
      expect(dialog.players.map((p) => [p.id, p.inPlanner])).toEqual([[1, true], [2, true]]);
      expect(dialog.picked).toBeNull();
      expect(dialog.canImport).toBe(false);

      dialog.back();
      expect(dialog.view).toBe("fights");
    });

    it("opens the players of the pull a link names, and of the last pull for fight=last", async () => {
      const dialog = open();
      type(dialog, `https://www.fflogs.com/reports/${code}#fight=1`);
      await settle();
      expect(dialog.view).toBe("players");
      expect(dialog.fight?.id).toBe(1);
      expect(dialog.fromList).toBe(false);

      type(dialog, `https://www.fflogs.com/reports/${code}?fight=last`);
      await settle();
      expect(dialog.fight?.id).toBe(2);
    });

    it("opens the pull of a parse", async () => {
      const dialog = open();
      dialog.selectParse({ reportID: code, fightID: 2 } as never);
      await settle();

      expect(dataService.getFight).toHaveBeenCalledWith(code);
      expect(dialog.view).toBe("players");
      expect(dialog.fight?.id).toBe(2);
    });

    it("picks the user's own character first", async () => {
      dataService.getCharacters.mockReturnValue(of([{ id: 9, name: "Player Two", server: "World", region: "EU", hidden: false }]));
      const dialog = open();
      await settle();
      type(dialog, `${code}`);
      await settle();
      dialog.selectFight(dialog.fights[0]);

      expect(dialog.players[0].id).toBe(2);
      expect(dialog.players[0].own).toBe(true);
      expect(dialog.picked).toBe(2);

      dialog.pick(dialog.players.find((p) => p.id === 1)!);
      expect(dialog.picked).toBe(1);
    });

    it("marks the view when the report arrives or fails", async () => {
      for (const answer of [
        Promise.resolve(report([fight({ id: 1, kill: true })])),
        Promise.resolve({ processing: true } as unknown as ReportFightsResponse),
        Promise.reject(new Error("down")),
      ]) {
        cdr.markForCheck.mockClear();
        dataService.getFight.mockReturnValue(answer);
        const dialog = open();
        await settle();
        cdr.markForCheck.mockClear();
        type(dialog, code);
        expect(cdr.markForCheck).not.toHaveBeenCalled();

        await settle();
        expect(cdr.markForCheck).toHaveBeenCalled();
      }
    });
  });

  describe("FFLogs not connected", () => {
    it("offers to connect instead of the parses", async () => {
      status = { configured: true, connected: false, name: null };
      const dialog = open();
      await settle();

      expect(dialog.view).toBe("parses");
      expect(dialog.parsesState).toBe("notConnected");
      expect(dataService.getParses).not.toHaveBeenCalled();
    });

    it("offers to connect when the report needs it, and loads it once connected", async () => {
      dataService.getFight.mockRejectedValueOnce(new FFLogsNotConnectedError());
      const dialog = open();
      await settle();
      type(dialog, code);
      await settle();
      expect(dialog.view).toBe("notConnected");

      dialog.connect();
      await settle();
      expect(auth.connect).toHaveBeenCalled();
      expect(dialog.view).toBe("fights");
    });
  });

  describe("importing", () => {
    it("loads the picked player's casts and closes with the rotation made of them", async () => {
      const dialog = open();
      type(dialog, `https://www.fflogs.com/reports/${code}#fight=1`);
      await settle();
      dialog.pick(dialog.players[0]);
      dialog.import();
      expect(dialog.view).toBe("importing");
      await settle(5);

      expect(dataService.getPlayerEvents).toHaveBeenCalledWith(code, 1, 1, expect.any(Function));
      expect(dialogRef.close).toHaveBeenCalledTimes(1);
      const { result } = dialogRef.close.mock.calls[0][0];
      expect(result.doc.job).toBe("DRK");
      expect(result.doc.steps.map((s: { a: number }) => s.a)).toEqual([DRK.hardSlash, DRK.syphon]);
      expect(result.privateReport).toBe(true);
      // no one's name goes into the rotation
      expect(JSON.stringify(result.doc)).not.toContain("Player");
    });

    it("shows the progress of the casts as they come", async () => {
      let report: (percentage: number) => void = () => undefined;
      dataService.getPlayerEvents.mockImplementation((_c, _f, _p, callBack) => {
        report = callBack;
        return new Promise(() => undefined);
      });
      const dialog = open();
      type(dialog, `https://www.fflogs.com/reports/${code}#fight=1`);
      await settle();
      dialog.pick(dialog.players[0]);
      dialog.import();
      cdr.markForCheck.mockClear();

      report(0.4);
      expect(dialog.progress).toBe(40);
      expect(cdr.markForCheck).toHaveBeenCalled();
    });

    it("says so when the casts cannot be loaded, and tries again", async () => {
      dataService.getPlayerEvents.mockRejectedValueOnce(new Error("down"));
      const dialog = open();
      type(dialog, `https://www.fflogs.com/reports/${code}#fight=1`);
      await settle();
      dialog.pick(dialog.players[0]);
      dialog.import();
      await settle(5);

      expect(dialog.view).toBe("importError");
      expect(dialogRef.close).not.toHaveBeenCalled();

      dialog.retry();
      await settle(5);
      expect(dialogRef.close).toHaveBeenCalledTimes(1);
    });

    it("does nothing without a player that can be imported", async () => {
      const dialog = open();
      type(dialog, `https://www.fflogs.com/reports/${code}#fight=1`);
      await settle();
      dialog.import();

      expect(dataService.getPlayerEvents).not.toHaveBeenCalled();
      expect(dialog.view).toBe("players");
    });
  });

  it("loads the parses of the character picked under Settings, and of the account's first one otherwise", async () => {
    dataService.getParses.mockReturnValue(throwError(() => new Error("down")));
    dataService.getCharacters.mockReturnValue(of([{ id: 6, name: "Player Six", server: "World", region: "EU", hidden: false }]));
    const dialog = open();
    await settle();

    expect(dataService.getParses).toHaveBeenCalledWith({ id: 6 });
    expect(dialog.parsesState).toBe("error");
  });
});
