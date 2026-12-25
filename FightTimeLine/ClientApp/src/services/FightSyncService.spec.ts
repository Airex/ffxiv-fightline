import { HttpErrorResponse } from "@angular/common/http";
import { Observable, of, throwError } from "rxjs";
import { ISyncPage, ISyncReceipt } from "../core/Collab/FightSyncSession";
import { ILocalOp } from "../core/UndoRedo";
import { FightSyncService, IFightSyncHandlers } from "./FightSyncService";
import { IHubHandlers } from "./FightHubService";

/** The hub, as far as the sync service uses it. */
class FakeHub {
  enabled = true;
  connectionId: string = "c1";
  joins: { fight: string; name: string; origin: string }[] = [];
  left = 0;
  handlers: IHubHandlers = {};

  join(fight: string, name: string, origin: string, handlers: IHubHandlers) {
    this.joins.push({ fight, name, origin });
    this.handlers = handlers;
  }
  leave() {
    this.left++;
    this.handlers = {};
    return Promise.resolve();
  }
}

/** The fight service, as far as the sync service uses it. */
class FakeFights {
  sent: { fight: string; origin: string; first: number; connection: string; commands: string[] }[] = [];
  fetched: { fight: string; after: number }[] = [];
  lastId = 100;
  /** When set, storing commands is answered with it. */
  error: any = null;
  page: ISyncPage = null;

  addCommands(fight: string, origin: string, first: number, connection: string, commands: string[]): Observable<ISyncReceipt> {
    this.sent.push({ fight, origin, first, connection, commands });
    if (this.error) {
      return throwError(() => this.error);
    }
    const prev = this.lastId;
    return of({ prev, ids: commands.map(() => ++this.lastId) });
  }

  getCommandsAfter(fight: string, after: number): Observable<ISyncPage> {
    this.fetched.push({ fight, after });
    return of(this.page || { items: [], lastId: this.lastId });
  }
}

function op(v: string): ILocalOp {
  return { data: { name: "push", params: { v } }, rollback: () => {}, reapply: () => {} };
}

async function settle() {
  for (let i = 0; i < 20; i++) {
    await Promise.resolve();
  }
}

describe("FightSyncService", () => {
  let hub: FakeHub;
  let fights: FakeFights;
  let service: FightSyncService;
  let applied: string[];
  let reloads: string[];
  let active: string[];
  let changes: number;
  let errors: jest.SpyInstance;

  const handlers = (): IFightSyncHandlers => ({
    applyRemote: (data) => {
      applied.push(data.params.v);
      return true;
    },
    changed: () => changes++,
    reload: (reason) => reloads.push(reason),
    active: (user) => active.push(user),
  });

  beforeEach(() => {
    jest.useFakeTimers();
    errors = jest.spyOn(console, "error").mockImplementation(() => {});
    hub = new FakeHub();
    fights = new FakeFights();
    service = new FightSyncService(fights as any, hub as any);
    applied = [];
    reloads = [];
    active = [];
    changes = 0;
    sessionStorage.clear();
  });

  afterEach(() => {
    service.close();
    jest.useRealTimers();
    errors.mockRestore();
  });

  it("follows a fight with an editing session of its own", () => {
    const first = service.open("f1", "Ann", handlers());
    const second = service.open("f2", "Ann", handlers());

    expect(hub.joins.map((it) => [it.fight, it.name])).toEqual([["f1", "Ann"], ["f2", "Ann"]]);
    expect(hub.joins[0].origin).toBe(first.origin);
    expect(first.origin).not.toBe(second.origin);
    expect(service.session).toBe(second);
  });

  it("stores what is done on the page, with the connection it comes from", async () => {
    service.open("f1", "Ann", handlers()).start(100);

    service.submit(op("1"));
    await settle();

    expect(fights.sent.length).toBe(1);
    expect(fights.sent[0].fight).toBe("f1");
    expect(fights.sent[0].connection).toBe("c1");
    expect(fights.sent[0].first).toBe(1);
    expect(JSON.parse(fights.sent[0].commands[0]).params.v).toBe("1");
    expect(service.pending).toBe(0);
    expect(service.state).toBe("ok");
  });

  it("executes what the server pushes and tells who made it", async () => {
    service.open("f1", "Ann", handlers()).start(100);

    hub.handlers.onCommands({
      fight: "f1",
      prev: 100,
      origin: "other",
      items: [{ id: 101, data: JSON.stringify({ name: "push", params: { v: "x" }, o: "other", n: 1 }) }],
    });
    await settle();

    expect(applied).toEqual(["x"]);
    expect(changes).toBe(1);
    expect(active).toEqual(["other"]);
  });

  it("tells who made a command of a client that sends each on its own", () => {
    service.open("f1", "Ann", handlers()).start(100);

    hub.handlers.onLegacyCommand({ id: "7", userId: "old1" });

    expect(active).toEqual(["old1"]);
  });

  it("asks for what it missed when the fight is followed again", async () => {
    service.open("f1", "Ann", handlers()).start(100);
    fights.page = {
      items: [{ id: 105, data: JSON.stringify({ name: "push", params: { v: "missed" }, o: "other", n: 1 }) }],
      lastId: 105,
    };

    hub.handlers.onJoined();
    await settle();

    expect(fights.fetched).toEqual([{ fight: "f1", after: 100 }]);
    expect(applied).toEqual(["missed"]);
  });

  it("shows that what others do does not arrive while the connection is made again", () => {
    service.open("f1", "Ann", handlers()).start(100);
    expect(service.state).toBe("ok");

    hub.handlers.onState("reconnecting");
    expect(service.state).toBe("reconnecting");

    hub.handlers.onState("connected");
    expect(service.state).toBe("ok");
  });

  it("keeps what is done on the page and sends it when the server can be reached again", async () => {
    service.open("f1", "Ann", handlers()).start(100);
    fights.error = new HttpErrorResponse({ status: 0 });

    service.submit(op("1"));
    await settle();

    expect(service.state).toBe("offline");
    expect(service.pending).toBe(1);
    expect(reloads).toEqual([]);

    fights.error = null;
    jest.advanceTimersByTime(30000);
    await settle();

    expect(service.state).toBe("ok");
    expect(service.pending).toBe(0);
    expect(fights.sent.length).toBe(2);
    // the same commands, with the same numbers: the server stores them once
    expect(fights.sent[1].first).toBe(fights.sent[0].first);
    expect(fights.sent[1].commands).toEqual(fights.sent[0].commands);
  });

  it.each([500, 502, 503, 408, 429])("sends again after an answer %i", async (status) => {
    service.open("f1", "Ann", handlers()).start(100);
    fights.error = new HttpErrorResponse({ status });

    service.submit(op("1"));
    await settle();

    expect(reloads).toEqual([]);
    expect(service.pending).toBe(1);
  });

  it.each([400, 404, 413])("has the fight loaded again after an answer %i", async (status) => {
    service.open("f1", "Ann", handlers()).start(100);
    fights.error = new HttpErrorResponse({ status });

    service.submit(op("1"));
    await settle();
    jest.advanceTimersByTime(60000);
    await settle();

    expect(reloads).toEqual(["rejected"]);
    // and does not ask again and again
    expect(fights.sent.length).toBe(1);
  });

  it("takes nothing for a fight that was left", async () => {
    service.open("f1", "Ann", handlers()).start(100);
    const old = hub.handlers;
    service.close();

    old.onCommands?.({
      fight: "f1",
      prev: 100,
      items: [{ id: 101, data: JSON.stringify({ name: "push", params: { v: "x" }, o: "other", n: 1 }) }],
    });
    await settle();

    expect(applied).toEqual([]);
    expect(service.session).toBeNull();
    expect(service.state).toBe("ok");
    expect(hub.left).toBeGreaterThan(0);
  });

  it("still sends what was done on a fight after it was left", async () => {
    const session = service.open("f1", "Ann", handlers());
    session.start(100);
    fights.error = new HttpErrorResponse({ status: 0 });
    service.submit(op("1"));
    await settle();

    service.open("f2", "Ann", handlers()).start(100);
    fights.error = null;
    jest.advanceTimersByTime(30000);
    await settle();

    expect(fights.sent[fights.sent.length - 1].fight).toBe("f1");
    expect(service.pending).toBe(0);
  });

  it("follows a fight once it is loaded", () => {
    const session = service.open("f1", "Ann", handlers());
    const order: string[] = [];

    const loaded = service.startLoaded(session, 100, () => {
      order.push(session.started ? "loaded after start" : "loaded");
    });

    expect(loaded).toBe(true);
    expect(order).toEqual(["loaded"]);
    expect(session.started).toBe(true);
    expect(session.watermark).toBe(100);
  });

  it("does not follow a fight that could not be loaded", async () => {
    const session = service.open("f1", "Ann", handlers());
    const left = hub.left;
    const old = hub.handlers;

    const loaded = service.startLoaded(session, 100, () => {
      throw new Error("cannot load");
    });

    expect(loaded).toBe(false);
    expect(session.started).toBe(false);
    expect(service.session).toBeNull();
    expect(hub.left).toBeGreaterThan(left);

    // what is done on the page does not reach the others
    service.submit(op("1"));
    old.onCommands?.({
      fight: "f1",
      prev: 100,
      items: [{ id: 101, data: JSON.stringify({ name: "push", params: { v: "x" }, o: "other", n: 1 }) }],
    });
    await settle();
    expect(fights.sent).toEqual([]);
    expect(applied).toEqual([]);
  });

  describe("loading the page again", () => {
    let reload: jest.Mock;
    let waiting: jest.Mock;

    /** Time passes, and what is due in it runs. */
    const pass = async (ms: number) => {
      for (let i = 0; i < ms / 500; i++) {
        jest.advanceTimersByTime(500);
        await settle();
      }
    };

    const sentValues = () =>
      fights.sent.flatMap((it) => it.commands.map((json) => JSON.parse(json).params.v));

    beforeEach(() => {
      reload = jest.fn();
      waiting = jest.fn();
    });

    it("waits until the server has what was done on the page", async () => {
      service.open("f1", "Ann", handlers()).start(100);
      fights.error = new HttpErrorResponse({ status: 0 });
      service.submit(op("1"));
      await settle();

      service.reloadWhenStored("unsupported", reload, waiting);
      await pass(10000);

      expect(reload).not.toHaveBeenCalled();
      expect(waiting).toHaveBeenCalledTimes(1);
      expect(waiting).toHaveBeenCalledWith(1);

      fights.error = null;
      await pass(60000);

      expect(reload).toHaveBeenCalledTimes(1);
      expect(sentValues()).toContain("1");
    });

    it("takes nothing done on the page once it is to be loaded again", async () => {
      service.open("f1", "Ann", handlers()).start(100);

      service.reloadWhenStored("inconsistent", reload, waiting);
      service.submit(op("2"));
      await pass(5000);

      expect(fights.sent).toEqual([]);
      expect(reload).toHaveBeenCalledTimes(1);
      expect(waiting).not.toHaveBeenCalled();
    });

    it("does not wait for changes the server refuses", async () => {
      service.open("f1", "Ann", handlers()).start(100);
      fights.error = new HttpErrorResponse({ status: 0 });
      service.submit(op("1"));
      await settle();

      service.reloadWhenStored("rejected", reload, waiting);
      await pass(2000);

      expect(reload).toHaveBeenCalledTimes(1);
    });

    it("stops waiting when the server refuses the changes it waits for", async () => {
      service.open("f1", "Ann", handlers()).start(100);
      fights.error = new HttpErrorResponse({ status: 0 });
      service.submit(op("1"));
      await settle();

      service.reloadWhenStored("unsupported", reload, waiting);
      fights.error = new HttpErrorResponse({ status: 400 });
      await pass(60000);

      expect(reload).toHaveBeenCalledTimes(1);
    });

    it("does not load the page again after the fight was left", async () => {
      service.open("f1", "Ann", handlers()).start(100);
      fights.error = new HttpErrorResponse({ status: 0 });
      service.submit(op("1"));
      await settle();

      service.reloadWhenStored("unsupported", reload, waiting);
      service.close();
      fights.error = null;
      await pass(60000);

      expect(reload).not.toHaveBeenCalled();
    });

    it("takes what is done on the page of the next fight", async () => {
      service.open("f1", "Ann", handlers()).start(100);
      service.reloadWhenStored("unsupported", reload, waiting);

      service.open("f2", "Ann", handlers()).start(100);
      service.submit(op("3"));
      await settle();

      expect(sentValues()).toEqual(["3"]);
    });
  });

  it("tells the page that who can change the fight was changed, for the fight that is open only", () => {
    const first = jest.fn();
    const second = jest.fn();
    service.open("f1", "Ann", { ...handlers(), accessChanged: first });
    const left = hub.handlers;
    service.open("f2", "Ann", { ...handlers(), accessChanged: second });

    left.onAccess({ fight: "f1" });
    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();

    hub.handlers.onAccess({ fight: "f2" });
    expect(second).toHaveBeenCalledTimes(1);

    const last = hub.handlers;
    service.close();
    last.onAccess({ fight: "f2" });
    expect(second).toHaveBeenCalledTimes(1);
  });

  it("lets the page load the fight again by itself a few times only", () => {
    expect([service.mayReload(), service.mayReload(), service.mayReload()]).toEqual([true, true, true]);
    expect(service.mayReload()).toBe(false);

    jest.advanceTimersByTime(61000);
    expect(service.mayReload()).toBe(true);
  });
});
