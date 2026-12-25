import { PlanSync, PlanSyncHost } from "./planSync";

function setUp(options: { displayName?: string; username?: string; fightId?: string; mayReload?: boolean } = {}) {
  let handlers: any;
  const session = { start: jest.fn() };
  const sync = {
    open: jest.fn((_fight: string, _name: string, h: any) => {
      handlers = h;
      return session;
    }),
    close: jest.fn(),
    mayReload: jest.fn(() => options.mayReload ?? true),
    reloadWhenStored: jest.fn(),
  };
  const controller = {
    history: { applyRemote: jest.fn(() => true) },
    summary: jest.fn(() => ({ boss: "B" })),
  };
  const host = {
    sync: sync as any,
    settingsService: { load: () => ({ teamwork: { displayName: options.displayName } }) } as any,
    notification: {
      error: jest.fn(),
      warn: jest.fn(),
      showUserConnected: jest.fn(),
      showUserDisconnected: jest.fn(),
    } as any,
    dialogService: { executeWithLoading: jest.fn() } as any,
    translate: { instant: jest.fn((key: string) => key) } as any,
    recent: { describe: jest.fn() } as any,
    recentAfterChange: { stored: jest.fn() } as any,
    username: () => options.username,
    fightId: () => ("fightId" in options ? options.fightId : "f1"),
    controller: () => controller as any,
    changed: jest.fn(),
    accessChanged: jest.fn(),
    ping: jest.fn(),
    reloadPage: jest.fn(),
  } satisfies PlanSyncHost;
  const planSync = new PlanSync(host);
  return { planSync, host, sync, session, controller, handlers: () => handlers };
}

describe("PlanSync", () => {
  it("follows the fight under the user's display name, else the account's, else Anonymous", () => {
    const names = [
      setUp({ displayName: "Tank", username: "acc" }),
      setUp({ username: "acc" }),
      setUp(),
    ].map(({ planSync, sync }) => {
      planSync.follow();
      return sync.open.mock.calls[0].slice(0, 2);
    });
    expect(names).toEqual([
      ["f1", "Tank"],
      ["f1", "acc"],
      ["f1", "Anonymous"],
    ]);
  });

  it("gives the others' changes to the plan and tells the page what happens", () => {
    const { planSync, host, controller, handlers } = setUp();
    planSync.follow();
    const h = handlers();

    h.applyRemote({ name: "x" });
    h.changed();
    h.active("someone");
    h.userConnected("u");

    expect(controller.history.applyRemote).toHaveBeenCalledWith({ name: "x" });
    expect(host.changed).toHaveBeenCalled();
    expect(host.ping).toHaveBeenCalledWith("someone");
    expect(host.notification.showUserConnected).toHaveBeenCalledWith("u");
  });

  it("tells the page when who can change the plan was changed", () => {
    const { planSync, host, handlers } = setUp();
    planSync.follow();

    handlers().accessChanged();

    expect(host.accessChanged).toHaveBeenCalledTimes(1);
  });

  it("describes the plan in its recent entry once a change is stored", () => {
    const { planSync, host, handlers } = setUp();
    planSync.follow();

    handlers().stored();

    expect(host.recentAfterChange.stored).toHaveBeenCalled();
    expect(host.recent.describe).toHaveBeenCalledWith("f1", { boss: "B" });
    expect(planSync.described).toBe(true);
  });

  it("starts a new fight's session from its sequence, or from 0", () => {
    const { planSync, session } = setUp();
    planSync.start(7);
    planSync.start();
    expect(session.start.mock.calls).toEqual([[7], [0]]);
  });

  it("describes nothing without a fight, and on leaving only a plan that was described", () => {
    const none = setUp({ fightId: "" });
    none.planSync.describe();
    expect(none.host.recent.describe).not.toHaveBeenCalled();
    none.planSync.leave();
    expect(none.host.recent.describe).not.toHaveBeenCalled();
    expect(none.sync.close).toHaveBeenCalled();

    const loaded = setUp();
    loaded.planSync.describe();
    loaded.planSync.leave();
    expect(loaded.host.recent.describe).toHaveBeenCalledTimes(2);
    expect(loaded.sync.close).toHaveBeenCalled();
  });

  it("reloads the page once what was done here is stored, only once", () => {
    const { planSync, host, sync, handlers } = setUp();
    planSync.follow();

    handlers().reload("rejected");
    handlers().reload("rejected");

    expect(host.notification.warn).toHaveBeenCalledWith("The server does not take changes to this fight. Loading it again.");
    expect(host.dialogService.executeWithLoading).toHaveBeenCalledTimes(1);
    expect(sync.reloadWhenStored).toHaveBeenCalledTimes(1);
    const [reason, reload, waiting] = sync.reloadWhenStored.mock.calls[0];
    expect(reason).toBe("rejected");
    reload();
    expect(host.reloadPage).toHaveBeenCalled();
    waiting(3);
    expect(host.translate.instant).toHaveBeenCalledWith("sync.reloadWaits", { count: 3 });
  });

  it("asks for a reload by hand when the page may not reload itself", () => {
    const { planSync, host, sync, handlers } = setUp({ mayReload: false });
    planSync.follow();

    handlers().reload("inconsistent");

    expect(host.notification.error).toHaveBeenCalled();
    expect(sync.reloadWhenStored).not.toHaveBeenCalled();
  });
});
