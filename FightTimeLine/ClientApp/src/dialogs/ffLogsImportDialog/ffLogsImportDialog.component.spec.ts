import { ChangeDetectorRef, ElementRef } from "@angular/core";
import { NzModalRef } from "ng-zorro-antd/modal";
import { of, throwError } from "rxjs";
import { Fight, Parse, ReportFightsResponse } from "../../core/FFLogs";
import { FFLogsNotConnectedError } from "../../services/FFLogs-data.service";
import { FFLogsAuthService, FFLogsStatus } from "../../services/FFLogsAuthService";
import { IGameService } from "../../services/game.service-interface";
import { LocalStorageService } from "../../services/LocalStorageService";
import { SettingsService } from "../../services/SettingsService";
import { FFLogsImportDialogComponent } from "./ffLogsImportDialog.component";

describe("FFLogsImportDialogComponent", () => {
  const code = "aBcD1234eFgH5678";
  const other = "zZzZ9999yYyY8888";

  let settingsService: SettingsService;
  let dialogRef: { close: jest.Mock; destroy: jest.Mock };
  let dataService: { getFight: jest.Mock; getParses: jest.Mock; getCharacters: jest.Mock };
  let cdr: { markForCheck: jest.Mock };
  let status: FFLogsStatus;
  let auth: { status: () => FFLogsStatus; load: jest.Mock; connect: jest.Mock };

  const fight = (f: Partial<Fight>): Fight => ({
    id: 1, boss: 100, name: "Boss", zoneID: 1, zoneName: "Zone", start_time: 0, end_time: 60_000, ...f,
  });
  const report = (fights: Fight[]) => ({
    title: "Raid night", owner: "Owner", start: 0, end: 0, zone: 1, fights, phases: [],
  } as unknown as ReportFightsResponse);

  const open = (data: { code?: string; multiple?: boolean } = {}) => {
    const dialog = new FFLogsImportDialogComponent(
      dialogRef as unknown as NzModalRef,
      { dataService, jobRegistry: { getJobs: () => [] } } as unknown as IGameService,
      settingsService,
      cdr as unknown as ChangeDetectorRef,
      data,
      auth as unknown as FFLogsAuthService);
    dialog.ngOnInit();
    return dialog;
  };

  const type = (dialog: FFLogsImportDialogComponent, text: string) => {
    dialog.text = text;
    dialog.onTextChange(text);
  };

  /** Lets the promise callbacks run. */
  const settle = () => new Promise(resolve => setTimeout(resolve));

  const setCharacter = () => {
    const settings = settingsService.load();
    settings.fflogsImport = {
      ...settings.fflogsImport, characterId: 9, characterName: "Some One", characterServer: "Tonberry", characterRegion: "JP",
    };
    settingsService.save(settings);
  };

  beforeEach(() => {
    localStorage.clear();
    settingsService = new SettingsService(new LocalStorageService());
    dialogRef = { close: jest.fn(), destroy: jest.fn() };
    cdr = { markForCheck: jest.fn() };
    dataService = {
      getFight: jest.fn().mockResolvedValue(report([fight({ id: 1, kill: true })])),
      getParses: jest.fn().mockReturnValue(of([])),
      getCharacters: jest.fn().mockReturnValue(of([])),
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

  // The ng-zorro modal container is OnPush: without this the spinner stays until the next click.
  describe("redrawing when FFLogs answers", () => {
    it("marks the view when the parses arrive or fail", async () => {
      setCharacter();
      open();
      await settle();
      expect(cdr.markForCheck).toHaveBeenCalledTimes(1);

      cdr.markForCheck.mockClear();
      dataService.getParses.mockReturnValue(throwError(() => new Error("down")));
      open();
      await settle();
      expect(cdr.markForCheck).toHaveBeenCalledTimes(1);
    });

    it("marks the view when the report arrives, is processing or fails", async () => {
      for (const answer of [
        Promise.resolve(report([fight({ id: 1, kill: true })])),
        Promise.resolve({ processing: true } as unknown as ReportFightsResponse),
        Promise.reject(new Error("down")),
      ]) {
        cdr.markForCheck.mockClear();
        dataService.getFight.mockReturnValue(answer);
        const dialog = open();
        type(dialog, code);
        expect(cdr.markForCheck).not.toHaveBeenCalled();

        await settle();
        expect(cdr.markForCheck).toHaveBeenCalled();
      }
    });
  });

  describe("latest parses", () => {
    it("asks for a character when none is set and the account has none", async () => {
      const dialog = open();
      expect(dialog.parsesState).toBe("loading");
      await settle();

      expect(dialog.view).toBe("parses");
      expect(dialog.parsesState).toBe("noCharacter");
      expect(dataService.getParses).not.toHaveBeenCalled();
    });

    it("lists the parses of the account's first shown character when none is set", async () => {
      dataService.getCharacters.mockReturnValue(of([
        { id: 5, name: "Hidden One", server: "World", region: "EU", hidden: true },
        { id: 6, name: "Shown One", server: "World", region: "EU", hidden: false },
      ]));

      const dialog = open();
      await settle();

      expect(dataService.getParses).toHaveBeenCalledWith({ id: 6 });
      expect(dialog.character).toEqual({ name: "Shown One", server: "World" });
    });

    it("ignores a name and server typed in by an older version", async () => {
      const settings = settingsService.load();
      settings.fflogsImport = {
        ...settings.fflogsImport, characterId: null, characterName: "Typed", characterServer: "Tonberry", characterRegion: "JP",
      };
      settingsService.save(settings);
      dataService.getCharacters.mockReturnValue(of([{ id: 6, name: "Shown One", server: "World", region: "EU", hidden: false }]));
      open();
      await settle();

      expect(dataService.getParses).toHaveBeenCalledWith({ id: 6 });
    });

    it("lists the parses of the character picked from the account", async () => {
      const settings = settingsService.load();
      settings.fflogsImport = { ...settings.fflogsImport, characterId: 7, characterName: "Picked", characterServer: "World" };
      settingsService.save(settings);

      open();
      await settle();

      expect(dataService.getParses).toHaveBeenCalledWith({ id: 7 });
      expect(dataService.getCharacters).not.toHaveBeenCalled();
    });

    it("offers to connect FFLogs, without calling it, when the browser is not connected", async () => {
      status = { configured: true, connected: false, name: null };
      const dialog = open();
      await settle();

      expect(dialog.parsesState).toBe("notConnected");
      expect(dataService.getParses).not.toHaveBeenCalled();
      expect(dataService.getCharacters).not.toHaveBeenCalled();

      setCharacter();
      dialog.connect();
      expect(dialog.connecting).toBe(true);
      await settle();

      expect(dialog.connecting).toBe(false);
      expect(dialog.connectedAs).toBe("User");
      expect(dialog.parsesState).toBe("empty");
    });

    it("says when FFLogs sign-in is not available", async () => {
      status = { configured: false, connected: false, name: null };
      const dialog = open();
      await settle();

      expect(dialog.parsesState).toBe("unavailable");
    });

    it("offers to connect when FFLogs refuses the token", async () => {
      setCharacter();
      dataService.getParses.mockReturnValue(throwError(() => new FFLogsNotConnectedError()));
      const dialog = open();
      await settle();

      expect(dialog.parsesState).toBe("notConnected");
    });

    it("lists the character's parses, newest first", async () => {
      setCharacter();
      dataService.getParses.mockReturnValue(of([
        { reportID: "r1", fightID: 1, startTime: 1, spec: "White Mage", percentile: 10 },
        { reportID: "r2", fightID: 2, startTime: 2, spec: "White Mage", percentile: 90 },
      ] as Parse[]));

      const dialog = open();
      await settle();

      expect(dataService.getParses).toHaveBeenCalledWith({ id: 9 });
      expect(dialog.character).toEqual({ name: "Some One", server: "Tonberry" });
      expect(dialog.parsesState).toBe("loaded");
      expect(dialog.parses.map(p => p.reportID)).toEqual(["r2", "r1"]);
    });

    it("says when the character has no parses, or they cannot be loaded", async () => {
      setCharacter();
      const empty = open();
      await settle();
      expect(empty.parsesState).toBe("empty");

      dataService.getParses.mockReturnValue(throwError(() => new Error("400")));
      const failed = open();
      await settle();
      expect(failed.parsesState).toBe("error");
    });

    it("stops when the dialog is closed before the status arrives", async () => {
      setCharacter();
      const dialog = open();
      dialog.ngOnDestroy();
      await settle();

      expect(dataService.getParses).not.toHaveBeenCalled();
    });

    it("imports a parse with a click", () => {
      const dialog = open();

      dialog.selectParse({ reportID: "r2", fightID: 7 } as never);

      expect(dialogRef.close).toHaveBeenCalledWith({ reportId: "r2", fightId: "7" });
    });
  });

  describe("a report", () => {
    it("lists the pulls of a pasted link", async () => {
      const dialog = open();

      type(dialog, `https://www.fflogs.com/reports/${code}`);
      expect(dialog.view).toBe("loading");
      await settle();

      expect(dataService.getFight).toHaveBeenCalledWith(code);
      expect(dialog.view).toBe("report");
      expect(dialog.report).toEqual(expect.objectContaining({ code, title: "Raid night", owner: "Owner" }));
    });

    it("takes a bare report code too", async () => {
      const dialog = open();

      type(dialog, ` ${code} `);
      await settle();

      expect(dataService.getFight).toHaveBeenCalledWith(code);
      expect(dialog.view).toBe("report");
    });

    it("opens with the report it was given", async () => {
      const dialog = open({ code });
      await settle();

      expect(dialog.text).toBe(`https://www.fflogs.com/reports/${code}`);
      expect(dialog.view).toBe("report");
    });

    it("lists kills only when there is one, and every pull on request", async () => {
      dataService.getFight.mockResolvedValue(report([
        fight({ id: 1, start_time: 1 }), fight({ id: 2, kill: true, start_time: 2 }),
      ]));
      const dialog = open({ code });
      await settle();

      expect(dialog.killsOnly).toBe(true);
      expect(dialog.killCount).toBe(1);
      expect(dialog.groups[0].fights.map(f => f.id)).toEqual([2]);

      dialog.setKillsOnly(false);

      expect(dialog.groups[0].fights.map(f => f.id)).toEqual([1, 2]);
    });

    // the list used to show only zone names for a progression report without a kill
    it("lists every pull of a report without a kill", async () => {
      dataService.getFight.mockResolvedValue(report([fight({ id: 1 }), fight({ id: 2, start_time: 5 })]));
      const dialog = open({ code });
      await settle();

      expect(dialog.killsOnly).toBe(false);
      expect(dialog.killsOnlyAvailable).toBe(false);
      expect(dialog.groups[0].fights.map(f => f.id)).toEqual([1, 2]);

      dialog.setKillsOnly(true);
      expect(dialog.killsOnly).toBe(false);
    });

    it("imports the chosen pull", async () => {
      const dialog = open({ code });
      await settle();

      dialog.selectFight(dialog.groups[0].fights[0]);

      expect(dialogRef.close).toHaveBeenCalledWith({ reportId: code, fightId: "1" });
    });

    it("says when the report has only trash pulls", async () => {
      dataService.getFight.mockResolvedValue(report([fight({ boss: 0 })]));
      const dialog = open({ code });
      await settle();

      expect(dialog.view).toBe("noFights");
    });

    // a processing report used to throw on fights.length and leave the dialog empty
    it("says when FFLogs is still processing the report, and tries again", async () => {
      dataService.getFight.mockResolvedValueOnce({ processing: true } as ReportFightsResponse);
      const dialog = open({ code });
      await settle();
      expect(dialog.view).toBe("processing");

      dialog.retry();
      await settle();

      expect(dataService.getFight).toHaveBeenCalledTimes(2);
      expect(dialog.view).toBe("report");
    });

    it("offers to connect when the user did not connect for the report, then loads it", async () => {
      dataService.getFight.mockRejectedValueOnce(new FFLogsNotConnectedError());
      const dialog = open({ code });
      await settle();
      expect(dialog.view).toBe("notConnected");
      expect(console.error).not.toHaveBeenCalled();

      dialog.connect();
      await settle();

      expect(dataService.getFight).toHaveBeenCalledTimes(2);
      expect(dialog.view).toBe("report");
    });

    it("says when the report cannot be loaded, and tries again", async () => {
      dataService.getFight.mockRejectedValueOnce(new Error("404"));
      const dialog = open({ code });
      await settle();
      expect(dialog.view).toBe("error");

      dialog.retry();
      await settle();

      expect(dialog.view).toBe("report");
    });

    it("tries again when the same link is pasted after an error", async () => {
      dataService.getFight.mockRejectedValueOnce(new Error("404"));
      const dialog = open({ code });
      await settle();

      type(dialog, `https://www.fflogs.com/reports/${code}/`);
      await settle();

      expect(dataService.getFight).toHaveBeenCalledTimes(2);
      expect(dialog.view).toBe("report");
    });

    it("does not load the same report again while it is shown", async () => {
      const dialog = open({ code });
      await settle();

      type(dialog, code);

      expect(dataService.getFight).toHaveBeenCalledTimes(1);
    });

    it("shows the latest report pasted, whichever answer comes first", async () => {
      let answerFirst: (r: ReportFightsResponse) => void = () => undefined;
      dataService.getFight
        .mockReturnValueOnce(new Promise(resolve => answerFirst = resolve))
        .mockResolvedValueOnce(report([fight({ id: 2, kill: true })]));
      const dialog = open();

      type(dialog, code);
      type(dialog, other);
      await settle();
      answerFirst(report([fight({ id: 1, kill: true })]));
      await settle();

      expect(dialog.report!.code).toBe(other);
      expect(dialog.groups[0].fights[0].id).toBe(2);
    });

    it("goes back to the parses when the text is cleared, ignoring a late answer", async () => {
      let answer: (r: ReportFightsResponse) => void = () => undefined;
      dataService.getFight.mockReturnValue(new Promise(resolve => answer = resolve));
      const dialog = open();

      type(dialog, code);
      dialog.clearText();
      answer(report([fight({ kill: true })]));
      await settle();

      expect(dialog.text).toBe("");
      expect(dialog.view).toBe("parses");
      expect(dialog.report).toBeNull();
    });
  });

  describe("a link to a fight", () => {
    // the dialog used to navigate as well as its caller
    it("is imported at once, leaving the navigation to the caller", () => {
      const dialog = open();

      type(dialog, `https://www.fflogs.com/reports/${code}#fight=12&type=damage-done`);

      expect(dialogRef.close).toHaveBeenCalledWith({ reportId: code, fightId: "12" });
      expect(dataService.getFight).not.toHaveBeenCalled();
    });

    it("imports the last boss pull for fight=last", async () => {
      dataService.getFight.mockResolvedValue(report([
        fight({ id: 4, start_time: 1 }), fight({ id: 5, start_time: 2 }), fight({ id: 6, boss: 0, start_time: 3 }),
      ]));
      const dialog = open();

      type(dialog, `https://www.fflogs.com/reports/${code}?fight=last`);
      await settle();

      expect(dialogRef.close).toHaveBeenCalledWith({ reportId: code, fightId: "5" });
    });

    it("still imports the last boss pull when it tries again", async () => {
      dataService.getFight
        .mockRejectedValueOnce(new Error("503"))
        .mockResolvedValueOnce(report([fight({ id: 4, start_time: 1 }), fight({ id: 5, start_time: 2 })]));
      const dialog = open();
      type(dialog, `https://www.fflogs.com/reports/${code}?fight=last`);
      await settle();
      expect(dialog.view).toBe("error");

      dialog.retry();
      await settle();

      expect(dialogRef.close).toHaveBeenCalledWith({ reportId: code, fightId: "5" });
    });

    it("lists the report instead when the link loses fight=last while it loads", async () => {
      let answer: (r: ReportFightsResponse) => void = () => undefined;
      dataService.getFight.mockReturnValueOnce(new Promise(resolve => answer = resolve));
      const dialog = open();

      type(dialog, `https://www.fflogs.com/reports/${code}?fight=last`);
      type(dialog, `https://www.fflogs.com/reports/${code}/`);
      answer(report([fight({ id: 4, kill: true })]));
      await settle();

      expect(dialogRef.close).not.toHaveBeenCalled();
      expect(dialog.view).toBe("report");
      expect(dataService.getFight).toHaveBeenCalledTimes(1);
    });

    it("lists the report for fight=last when it has no boss pull", async () => {
      dataService.getFight.mockResolvedValue(report([fight({ boss: 0 })]));
      const dialog = open();

      type(dialog, `https://www.fflogs.com/reports/${code}?fight=last`);
      await settle();

      expect(dialogRef.close).not.toHaveBeenCalled();
      expect(dialog.view).toBe("noFights");
    });
  });

  describe("text that is not a report", () => {
    it("is flagged only once the user is done typing", () => {
      const dialog = open();

      type(dialog, "https://www.fflogs.com/reports/abc");
      expect(dialog.invalid).toBe(false);
      expect(dialog.view).toBe("parses");

      dialog.checkText();
      expect(dialog.invalid).toBe(true);

      type(dialog, code);
      expect(dialog.invalid).toBe(false);
    });

    it("is not flagged when empty", () => {
      const dialog = open();

      dialog.checkText();

      expect(dialog.invalid).toBe(false);
    });
  });

  describe("the arrow keys", () => {
    const key = (k: string) => ({ key: k, preventDefault: jest.fn() } as unknown as KeyboardEvent);

    const withList = (dialog: FFLogsImportDialogComponent) => {
      const input = document.createElement("input");
      const radio = document.createElement("input");
      radio.type = "radio";
      const body = document.createElement("div");
      const rows = [0, 1].map(() => {
        const row = document.createElement("button");
        row.className = "row";
        body.appendChild(row);
        return row;
      });
      document.body.append(input, radio, body);
      dialog.input = new ElementRef(input);
      dialog.body = new ElementRef(body);
      return { input, radio, rows };
    };

    afterEach(() => document.body.innerHTML = "");

    it("enter the list with Down from the field and move along it", () => {
      const dialog = open();
      const { input, rows } = withList(dialog);
      input.focus();

      const down = key("ArrowDown");
      dialog.onListKey(down);
      expect(document.activeElement).toBe(rows[0]);
      expect(down.preventDefault).toHaveBeenCalled();

      dialog.onListKey(key("ArrowDown"));
      expect(document.activeElement).toBe(rows[1]);
      dialog.onListKey(key("ArrowUp"));
      dialog.onListKey(key("ArrowUp"));
      expect(document.activeElement).toBe(input);
    });

    // the radios move between Kills and All pulls with the arrow keys themselves
    it("leave Down on the Kills / All pulls choice to it", () => {
      const dialog = open();
      const { radio } = withList(dialog);
      radio.focus();

      const down = key("ArrowDown");
      dialog.onListKey(down);

      expect(document.activeElement).toBe(radio);
      expect(down.preventDefault).not.toHaveBeenCalled();
    });
  });

  describe("several pulls, for the report statistics", () => {
    // two bosses: 100 pulled three times (one kill), 200 once
    const night = () => report([
      fight({ id: 1, boss: 100, start_time: 0, end_time: 60_000 }),
      fight({ id: 2, boss: 200, name: "Other", start_time: 70_000, end_time: 90_000, kill: true }),
      fight({ id: 3, boss: 100, start_time: 100_000, end_time: 400_000, kill: true }),
      fight({ id: 4, boss: 100, start_time: 500_000, end_time: 560_000 }),
    ]);

    beforeEach(() => dataService.getFight.mockResolvedValue(night()));

    it("checks every pull of the boss of the pull picked, kills and wipes, and closes with those still checked", async () => {
      const dialog = open({ multiple: true });
      type(dialog, code);
      await settle();
      // kills are listed first; picking one takes every pull of its boss
      dialog.selectFight(dialog.fights.find((f) => f.id === 3));

      expect(dialog.view).toBe("pulls");
      expect(dialog.bossPulls.map((f) => f.id)).toEqual([1, 3, 4]);
      expect([...dialog.checked]).toEqual([1, 3, 4]);
      expect(dialogRef.close).not.toHaveBeenCalled();

      dialog.togglePull(1, false);
      dialog.confirmPulls();
      expect(dialogRef.close).toHaveBeenCalledWith({ reportId: code, fightIds: [3, 4] });
    });

    it("does not close with no pull checked", async () => {
      const dialog = open({ multiple: true });
      type(dialog, code);
      await settle();
      dialog.selectFight(dialog.fights[0]);

      dialog.checkAll(false);
      dialog.confirmPulls();
      expect(dialogRef.close).not.toHaveBeenCalled();

      dialog.checkAll(true);
      expect(dialog.checked.size).toBe(3);
    });

    it("goes back to the report's list", async () => {
      const dialog = open({ multiple: true });
      type(dialog, code);
      await settle();
      dialog.selectFight(dialog.fights[0]);

      dialog.backToReport();
      expect(dialog.view).toBe("report");
      dialog.confirmPulls();
      expect(dialogRef.close).not.toHaveBeenCalled();
    });

    it("starts from the pull of a link, or the last one, instead of closing with it", async () => {
      const dialog = open({ multiple: true });
      type(dialog, `https://www.fflogs.com/reports/${code}#fight=2`);
      await settle();
      expect(dialogRef.close).not.toHaveBeenCalled();
      expect(dialog.view).toBe("pulls");
      expect(dialog.bossPulls.map((f) => f.id)).toEqual([2]);

      type(dialog, "");
      type(dialog, `https://www.fflogs.com/reports/${code}?fight=last`);
      await settle();
      expect(dialogRef.close).not.toHaveBeenCalled();
      expect(dialog.bossPulls.map((f) => f.id)).toEqual([1, 3, 4]);
    });

    it("starts from a parse's pull, in its report", async () => {
      const dialog = open({ multiple: true });
      dialog.selectParse({ reportID: other, fightID: 4 } as never);
      await settle();

      expect(dataService.getFight).toHaveBeenCalledWith(other);
      expect(dialogRef.close).not.toHaveBeenCalled();
      expect(dialog.bossPulls.map((f) => f.id)).toEqual([1, 3, 4]);
      dialog.confirmPulls();
      expect(dialogRef.close).toHaveBeenCalledWith({ reportId: other, fightIds: [1, 3, 4] });
    });

    it("leaves the one-pull dialog as it was: a pull picked closes it", async () => {
      const dialog = open();
      type(dialog, code);
      await settle();
      dialog.selectFight(dialog.fights.find((f) => f.id === 3));

      expect(dialogRef.close).toHaveBeenCalledWith({ reportId: code, fightId: "3" });
    });
  });

  it("closes without a result on Cancel", () => {
    open().cancel();

    expect(dialogRef.destroy).toHaveBeenCalled();
    expect(dialogRef.close).not.toHaveBeenCalled();
  });
});
