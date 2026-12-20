import { of, throwError } from "rxjs";
import { createController, createHolders } from "../../tests/testFunctions";
import { PresenterManager } from "../../core/PresentationManager";
import { IPlanVersion, IPlanVersionData } from "../../core/PlanVersions";
import { IFightSerializeData } from "../../core/SerializeController";
import { Utils } from "../../core/Utils";
import { LocalStorageService } from "../../services";
import { VersionsDialogData, VersionsDialogResult } from "../../dialogs/versionsDialog/versions.model";
import { VersionPanel, VersionPanelHost } from "./planVersions";

const version: IPlanVersion = { id: "v1", name: "Week 1", automatic: false, createDate: "2026-12-01T10:00:00Z", userName: "Alice" };

function setUp({ dialog, drawsMarks = true, user = "Alice" }: { dialog?: VersionsDialogResult; drawsMarks?: boolean; user?: string | null } = {}) {
  localStorage.setItem("lang", "en");
  const holders = createHolders();
  const presenter = new PresenterManager(new LocalStorageService());
  const controller = createController(holders, { presenter });
  controller.updateFight({ id: "f1", name: "My plan", userName: "Alice", isDraft: false, data: "", game: "ffxiv" });
  controller.party.addJob("war", "WAR");
  const use = (at: string) =>
    controller.uses.addClassAbility("", holders.abilities.getByParentAndAbility("war", "Rampart"), Utils.getDateFromOffset(at), false);
  use("00:10");
  // the version: the plan as it is now, with Rampart at 00:10
  const saved: IFightSerializeData = JSON.parse(controller.createSerializer().serializeFight().data);
  let versionData: IPlanVersionData = { ...version, data: JSON.stringify(saved) };
  // the plan as opened: nothing to undo yet
  controller.history.clear();

  const fightService = {
    getVersions: jest.fn(() => of([version])),
    getVersion: jest.fn(() => of(versionData)),
    createVersion: jest.fn((_f: string, name: string, _d: string, automatic: boolean) => of({ ...version, id: "new", name, automatic })),
    renameVersion: jest.fn(),
    removeVersion: jest.fn(() => of(undefined)),
  };
  let opened: VersionsDialogData | undefined;
  const dialogService = {
    openVersions: jest.fn((data: VersionsDialogData) => {
      opened = data;
      return Promise.resolve(dialog);
    }),
    confirm: jest.fn(() => Promise.resolve(true)),
  };
  const notification = { error: jest.fn(), success: jest.fn(), info: jest.fn() };
  const host = {
    controller: () => controller,
    presenter,
    fightService: fightService as any,
    dialogService: dialogService as any,
    notification: notification as any,
    translate: { instant: (key: string, params?: object) => (params ? `${key} ${JSON.stringify(params)}` : key) } as any,
    username: () => user,
    fightId: () => "f1",
    drawsMarks,
    openTable: jest.fn(),
    closeOtherComparisons: jest.fn(),
    restored: jest.fn(),
  } satisfies VersionPanelHost;
  return {
    panel: new VersionPanel(host),
    host,
    holders,
    controller,
    presenter,
    fightService,
    dialogService,
    notification,
    use,
    opened: () => opened,
    setVersionData: (data: IFightSerializeData | string) =>
      (versionData = { ...versionData, data: typeof data === "string" ? data : JSON.stringify(data) }),
  };
}

afterEach(() => localStorage.clear());

describe("VersionPanel", () => {
  it("opens the dialog on the plan's versions, saying whether the user keeps them", async () => {
    const page = setUp();
    await page.panel.open();
    expect(page.opened()).toMatchObject({ planName: "My plan", owner: "owner" });
    await expect(page.opened().api.list()).resolves.toEqual([version]);

    const other = setUp({ user: "Bob" });
    await other.panel.open();
    expect(other.opened().owner).toBe("notOwner");

    const signedOut = setUp({ user: null });
    await signedOut.panel.open();
    expect(signedOut.opened().owner).toBe("signedOut");
  });

  it("keeps the plan as it is now under the name typed", async () => {
    const page = setUp();
    await page.panel.open();

    await page.opened().api.create("Week 2");

    const [fight, name, data, automatic] = page.fightService.createVersion.mock.calls[0];
    expect([fight, name, automatic]).toEqual(["f1", "Week 2", false]);
    expect(JSON.parse(data).abilities.map((a) => a.name)).toEqual(["Rampart"]);
  });

  it("compares a version with the plan: the bar, the marks for that tab, and no other comparison", async () => {
    const page = setUp({ dialog: { action: "compare", version } });
    page.use("03:00");
    const keptView = page.presenter.view.versionDiff;

    await page.panel.open();

    expect(page.host.closeOtherComparisons).toHaveBeenCalled();
    expect(page.presenter.view.versionDiff).toBe(true);
    const overlays = page.controller.overlays;
    expect(overlays.comparedVersion.version).toBe(version);
    expect(overlays.versionDiffResult.counts).toMatchObject({ usesAdded: 1, usesMoved: 0, usesRemoved: 0 });
    // the added use is marked at its time
    expect(page.holders.versionMarks.count).toBe(1);

    page.panel.close();
    expect(overlays.comparedVersion).toBeUndefined();
    expect(page.holders.versionMarks.count).toBe(0);
    expect(page.presenter.view.versionDiff).toBe(keptView);
  });

  it("compares again when the plan changes", async () => {
    const page = setUp({ dialog: { action: "compare", version } });
    await page.panel.open();
    expect(page.controller.overlays.versionDiffResult.changes).toEqual([]);

    page.use("03:00");
    page.controller.overlays.computeVersionDiff();

    expect(page.controller.overlays.versionDiffResult.counts.usesAdded).toBe(1);
  });

  it("on a table, opens the list of the differences instead of marking them", async () => {
    const page = setUp({ dialog: { action: "compare", version }, drawsMarks: false });
    await page.panel.open();

    expect(page.host.openTable).toHaveBeenCalledWith("f1", { a: "v1", b: "current" });
    expect(page.controller.overlays.comparedVersion).toBeUndefined();
  });

  it("opens two versions in the table, the older as A", async () => {
    const older = { ...version, id: "v0" };
    const page = setUp({ dialog: { action: "compareTwo", a: older, b: version } });
    await page.panel.open();

    expect(page.host.openTable).toHaveBeenCalledWith("f1", { a: "v0", b: "v1" });
  });

  it("says so when the version cannot be read, and compares nothing", async () => {
    const page = setUp({ dialog: { action: "compare", version } });
    page.setVersionData("{broken");
    await page.panel.open();

    expect(page.notification.error).toHaveBeenCalledWith('versions.notRead {"name":"Week 1"}');
    expect(page.controller.overlays.comparedVersion).toBeUndefined();
  });

  describe("restore", () => {
    it("keeps the plan as it is as an automatic version first, then puts the version in its place", async () => {
      const page = setUp({ dialog: { action: "restore", version } });
      page.use("03:00");
      const restore = jest.spyOn(page.controller.restorer, "restore");

      await page.panel.open();

      expect(page.dialogService.confirm).toHaveBeenCalledWith(
        "versions.restore.title", "versions.restore.content", "versions.restore.ok", { name: "Week 1" }
      );
      const [, name, data, automatic] = page.fightService.createVersion.mock.calls[0];
      expect([name, automatic]).toEqual(['versions.beforeRestore {"name":"Week 1"}', true]);
      // what was kept is the plan before the restore: both uses
      expect(JSON.parse(data).abilities).toHaveLength(2);
      expect(page.fightService.createVersion.mock.invocationCallOrder[0]).toBeLessThan(restore.mock.invocationCallOrder[0]);
      expect(page.holders.itemUsages.getAll()).toHaveLength(1);
      expect(page.host.restored).toHaveBeenCalledWith(100);
      expect(page.notification.success).toHaveBeenCalled();

      // one step to undo
      page.controller.history.undo();
      expect(page.holders.itemUsages.getAll()).toHaveLength(2);
    });

    it("closes the comparison with the version it restored: no differences are left to show", async () => {
      const page = setUp({ dialog: { action: "compare", version } });
      page.use("03:00");
      await page.panel.open();
      expect(page.controller.overlays.comparedVersion).toBeDefined();

      page.dialogService.openVersions.mockImplementation(() => Promise.resolve({ action: "restore", version } as any));
      await page.panel.open();

      expect(page.controller.overlays.comparedVersion).toBeUndefined();
      expect(page.holders.versionMarks.count).toBe(0);
    });

    it("restores nothing when the user says no", async () => {
      const page = setUp({ dialog: { action: "restore", version } });
      page.use("03:00");
      page.dialogService.confirm.mockResolvedValueOnce(false);

      await page.panel.open();

      expect(page.fightService.createVersion).not.toHaveBeenCalled();
      expect(page.holders.itemUsages.getAll()).toHaveLength(2);
    });

    it("restores nothing when the plan as it is could not be kept", async () => {
      const page = setUp({ dialog: { action: "restore", version } });
      page.use("03:00");
      page.fightService.createVersion.mockReturnValueOnce(throwError(() => ({ status: 500 })));
      jest.spyOn(console, "error").mockImplementation(() => undefined);

      await page.panel.open();

      expect(page.notification.error).toHaveBeenCalledWith("versions.restore.notKept");
      expect(page.holders.itemUsages.getAll()).toHaveLength(2);
      expect(page.host.restored).not.toHaveBeenCalled();
    });

    it("keeps no version and changes nothing when the plan already is the version", async () => {
      const page = setUp({ dialog: { action: "restore", version } });

      await page.panel.open();

      expect(page.fightService.createVersion).not.toHaveBeenCalled();
      expect(page.notification.info).toHaveBeenCalledWith('versions.restore.same {"name":"Week 1"}', 4000);
      expect(page.controller.history.canUndo).toBe(false);
    });

    it("gives the page the version's level", async () => {
      const page = setUp({ dialog: { action: "restore", version } });
      page.use("03:00");
      const data = JSON.parse(page.controller.createSerializer().serializeFight().data);
      data.abilities = data.abilities.slice(0, 1);
      data.level = 90;
      page.setVersionData(data);

      await page.panel.open();

      expect(page.host.restored).toHaveBeenCalledWith(90);
    });
  });
});
