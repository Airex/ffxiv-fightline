import { of, throwError } from "rxjs";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import {
  BossTemplatesHost,
  handleBossTemplates,
  importBossAttacks,
  prepareSave,
  serializeForSave,
} from "./planCommands";

/** Lets the promises that are waiting run. */
const settle = () => new Promise((resolve) => setTimeout(resolve));

describe("planCommands", () => {
  let controller: any;
  let host: BossTemplatesHost;
  let loadingClosed: jest.Mock;
  let getEvents: jest.Mock;
  let serializer: { serializeFight: jest.Mock; serializeBoss: jest.Mock };

  beforeEach(() => {
    serializer = {
      serializeFight: jest.fn(() => ({ id: "f" })),
      serializeBoss: jest.fn(() => ({ id: "b1", name: "Mine", data: "{}" })),
    };
    controller = {
      data: { importedFrom: null },
      createSerializer: () => serializer,
      importAttacksFromFFLogs: jest.fn(),
      loadBoss: jest.fn(),
      updateBoss: jest.fn(),
    };
    loadingClosed = jest.fn();
    getEvents = jest.fn(() => Promise.resolve({ events: [] }));
    host = {
      controller: () => controller,
      gameService: { name: "ffxiv", dataService: { getEvents } } as any,
      dialogService: {
        executeWithLoading: (_: string, action: (ref: { close(): void }) => void) => action({ close: loadingClosed }),
        openSaveBoss: jest.fn(() => Promise.resolve("New name")),
      } as any,
      notification: { error: jest.fn(), success: jest.fn(), showUnableToImport: jest.fn() } as any,
      progress: { start: jest.fn(), set: jest.fn(), complete: jest.fn() },
      done: jest.fn(),
      idgen: { getNextId: jest.fn(() => "ba_1") } as any,
      fightService: { saveBoss: jest.fn((boss) => of({ ...boss, name: boss.name || "Saved" })) } as any,
      translate: { instant: (key: string) => key } as any,
      username: () => "me",
    };
  });

  describe("prepareSave", () => {
    it("lets a page without a session save at once", async () => {
      expect(await prepareSave(null)).toBe(true);
    });

    it("holds the session once every change has its place", async () => {
      const session = { settled: jest.fn(() => Promise.resolve(true)), hold: jest.fn() };

      expect(await prepareSave(session as any)).toBe(true);
      expect(session.settled).toHaveBeenCalledWith(3000);
      expect(session.hold).toHaveBeenCalled();
    });

    it("does not save while changes still wait for the server", async () => {
      const session = { settled: jest.fn(() => Promise.resolve(false)), hold: jest.fn() };

      expect(await prepareSave(session as any)).toBe(false);
      expect(session.hold).not.toHaveBeenCalled();
    });
  });

  describe("serializeForSave", () => {
    it("tells the place of the save among the commands of a started session", () => {
      const session = { started: true, watermark: 12, origin: "o1", lastOwn: 4, included: { o2: 3 } };

      serializeForSave(controller, session as any);

      expect(serializer.serializeFight).toHaveBeenCalledWith({
        seq: 12,
        own: { o: "o1", n: 4 },
        sessions: { o2: 3 },
      });
    });

    it("tells no place without a session", () => {
      serializeForSave(controller, null);

      expect(serializer.serializeFight).toHaveBeenCalledWith(undefined);
    });
  });

  describe("importBossAttacks", () => {
    it("replaces the attacks with those of the report", async () => {
      importBossAttacks(host, "abc", 3);
      await settle();

      expect(getEvents).toHaveBeenCalledWith("abc", 3, { bossAttacksOnly: true }, expect.any(Function));
      expect(controller.importAttacksFromFFLogs).toHaveBeenCalledWith("abc:3", { events: [] });
      expect(host.done).toHaveBeenCalled();
      expect(host.progress.complete).toHaveBeenCalled();
      expect(loadingClosed).toHaveBeenCalled();
    });

    // the loading dialog cannot be closed by the user
    it("closes the loading dialog when the report cannot be read", async () => {
      getEvents.mockReturnValue(Promise.reject(new Error("offline")));
      jest.spyOn(console, "error").mockImplementation(() => {});

      importBossAttacks(host, "abc", 3);
      await settle();

      expect(host.notification.showUnableToImport).toHaveBeenCalled();
      expect(controller.importAttacksFromFFLogs).not.toHaveBeenCalled();
      expect(loadingClosed).toHaveBeenCalled();
    });
  });

  describe("handleBossTemplates", () => {
    let dispatcher: DispatcherService<DispatcherPayloads>;
    const target = { name: "Mine", reference: 93, isPrivate: false };

    beforeEach(() => {
      dispatcher = new DispatcherService<DispatcherPayloads>();
      handleBossTemplates(dispatcher, host);
    });

    it("saves over the plan's own template", () => {
      const close = jest.fn();

      dispatcher.dispatch("bossTemplateSave", { ...target, close });

      expect(host.fightService.saveBoss).toHaveBeenCalledWith(expect.objectContaining({ id: "b1" }));
      expect(controller.updateBoss).toHaveBeenCalled();
      expect(close).toHaveBeenCalled();
    });

    it("names a new template when the plan has none of its own", async () => {
      serializer.serializeBoss.mockReturnValue({ id: null, name: "", data: "{}" });
      const close = jest.fn();

      dispatcher.dispatch("bossTemplateSave", { ...target, close });
      await settle();

      expect(host.fightService.saveBoss).not.toHaveBeenCalled();
      expect(host.dialogService.openSaveBoss).toHaveBeenCalledWith(expect.objectContaining({ boss: "Mine" }));
      expect(close).toHaveBeenCalled();
    });

    it("tells when the template cannot be saved", () => {
      (host.fightService.saveBoss as jest.Mock).mockReturnValue(throwError(() => new Error("no")));
      jest.spyOn(console, "error").mockImplementation(() => {});
      const close = jest.fn();

      dispatcher.dispatch("bossTemplateSave", { ...target, close });

      expect(host.notification.error).toHaveBeenCalledWith("dialog.bossSave.failed");
      expect(close).not.toHaveBeenCalled();
    });

    it("loads a template into a plan that was not imported", async () => {
      const close = jest.fn();
      const boss = { id: "t", data: JSON.stringify({ attacks: [], downTimes: [] }) } as any;

      dispatcher.dispatch("bossTemplatesLoad", { boss, encounter: 93, close });
      await settle();

      expect(getEvents).not.toHaveBeenCalled();
      expect(controller.loadBoss).toHaveBeenCalledWith(boss);
      expect(host.done).toHaveBeenCalled();
      expect(close).toHaveBeenCalled();
      expect(loadingClosed).toHaveBeenCalled();
    });

    it("leaves the dialog open to try again when the template cannot be loaded", async () => {
      controller.loadBoss.mockImplementation(() => {
        throw new Error("broken");
      });
      jest.spyOn(console, "error").mockImplementation(() => {});
      const close = jest.fn();
      const failed = jest.fn();

      dispatcher.dispatch("bossTemplatesLoad", { boss: { data: "{}" } as any, encounter: 93, close, failed });
      await settle();

      expect(failed).toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
      expect(loadingClosed).toHaveBeenCalled();
    });
  });
});
