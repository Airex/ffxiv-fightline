import { ICommandData, ILocalOp } from "../UndoRedo";
import { ISyncReplica, ISyncStatus } from "./FightSyncSession";
import { FakeServer, SimPeer, quiesce, settle } from "../../tests/collabSim";

/**
 * A fight that is a list of values: its content shows the order the commands were executed in.
 */
class ListReplica implements ISyncReplica {
  items: string[] = [];
  changes = 0;

  applyRemote(data: ICommandData): boolean {
    if (data.name !== "push") {
      return false;
    }
    this.items.push(data.params.v);
    return true;
  }

  changed(): void {
    this.changes++;
  }

  /** A change made on this client. */
  make(v: string): ILocalOp {
    this.items.push(v);
    return {
      data: { name: "push", params: { v } },
      rollback: () => {
        const last = this.items.pop();
        if (last !== v) {
          throw new Error(`Taking back ${v} but the last one is ${last}`);
        }
      },
      reapply: () => {
        this.items.push(v);
      },
    };
  }
}

const fight = "f1";

/** A client that has loaded the fight and follows it. */
function peer(server: FakeServer, name: string, statuses?: ISyncStatus[]) {
  const replica = new ListReplica();
  const sim = new SimPeer(server, fight, name, replica, {
    status: (status) => statuses?.push(status),
  });
  sim.connect();
  const page = server.page(fight, 0);
  sim.session.prepareReplay(page.items).forEach((data) => replica.applyRemote(data));
  sim.session.start(page.lastId);
  return { sim, replica, make: (v: string) => sim.session.submit(replica.make(v)) };
}

/** A server that has stored a command of the fight since it started: it knows the last one. */
function running(): FakeServer {
  const server = new FakeServer();
  server.append(fight, "earlier", 1, [JSON.stringify({ name: "push", params: { v: "0" }, o: "earlier", n: 1 })]);
  return server;
}

function stored(server: FakeServer): string[] {
  return server.of(fight).map((record) => JSON.parse(record.data).params.v);
}

let errors: jest.SpyInstance;

beforeEach(() => {
  // lost requests and commands that do not fit are reported there
  errors = jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  errors.mockRestore();
});

describe("FightSyncSession sending", () => {
  it("stores the commands in the order they were made, one request at a time", async () => {
    const server = running();
    const a = peer(server, "A");

    a.make("1");
    a.make("2");
    a.make("3");

    // the first is on its way, the others wait for its answer and then go together
    expect(a.sim.link.requests.length).toBe(1);
    await a.sim.arrive();
    expect(stored(server)).toEqual(["0", "1"]);
    expect(a.sim.link.requests.length).toBe(0);

    await a.sim.answer();
    expect(a.sim.link.requests.length).toBe(1);
    await quiesce([a.sim]);

    expect(stored(server)).toEqual(["0", "1", "2", "3"]);
    expect(a.sim.link.sent.map((it) => it.commands.length)).toEqual([1, 2]);
    expect(a.sim.session.pending).toBe(0);
    expect(a.replica.items).toEqual(["0", "1", "2", "3"]);
  });

  it("tells when the server stored commands made here, and not before", async () => {
    const server = running();
    const stores: number[] = [];
    const sim = new SimPeer(server, fight, "A", new ListReplica(), {
      stored: (count) => stores.push(count),
    });
    sim.connect();
    sim.session.start(server.page(fight, 0).lastId);
    const replica = new ListReplica();

    sim.session.submit(replica.make("1"));
    sim.session.submit(replica.make("2"));
    await sim.arrive();
    expect(stores).toEqual([]);

    await quiesce([sim]);
    expect(stores).toEqual([1, 1]);
  });

  it("tells that commands are stored also after the fight was left", async () => {
    const server = running();
    const stores: number[] = [];
    const sim = new SimPeer(server, fight, "A", new ListReplica(), {
      stored: (count) => stores.push(count),
    });
    sim.connect();
    sim.session.start(server.page(fight, 0).lastId);

    sim.session.submit(new ListReplica().make("1"));
    sim.session.detach();
    await quiesce([sim]);

    expect(stored(server)).toEqual(["0", "1"]);
    expect(stores).toEqual([1]);
  });

  it("asks the server what a command follows when the server did not tell", async () => {
    // the server has not stored a command of the fight since it started
    const server = new FakeServer();
    const a = peer(server, "A");
    const b = peer(server, "B");

    a.make("1");
    await a.sim.arrive();
    await a.sim.answer();
    expect(a.sim.session.pending).toBe(1);
    await b.sim.push();
    expect(b.replica.items).toEqual([]);

    await quiesce([a.sim, b.sim]);

    expect(a.sim.session.pending).toBe(0);
    expect(b.replica.items).toEqual(["1"]);
  });

  it("sends a command again when its request is lost", async () => {
    const server = new FakeServer();
    const statuses: ISyncStatus[] = [];
    const a = peer(server, "A", statuses);

    a.make("1");
    await a.sim.loseRequest();

    expect(stored(server)).toEqual([]);
    expect(a.sim.session.pending).toBe(1);
    expect(statuses[statuses.length - 1]).toEqual({ pending: 1, online: false });

    await quiesce([a.sim]);

    expect(stored(server)).toEqual(["1"]);
    expect(a.sim.session.pending).toBe(0);
    expect(statuses[statuses.length - 1]).toEqual({ pending: 0, online: true });
  });

  it("does not store a command twice when the answer is lost", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    const b = peer(server, "B");

    a.make("1");
    a.make("2");
    await a.sim.arrive();
    await a.sim.loseAnswer();
    // the push of the first one never arrives either
    a.sim.disconnect();
    a.sim.connect();
    await quiesce([a.sim, b.sim]);

    expect(stored(server)).toEqual(["1", "2"]);
    expect(a.replica.items).toEqual(["1", "2"]);
    expect(b.replica.items).toEqual(["1", "2"]);
  });

  it("executes once a command the server stored twice", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    const b = peer(server, "B");

    a.make("1");
    await a.sim.arrive();
    await a.sim.loseAnswer();
    a.sim.disconnect();
    a.sim.connect();
    // the server restarts: it does not know it has the command when it comes again
    server.forget();
    await quiesce([a.sim, b.sim]);

    expect(stored(server)).toEqual(["1", "1"]);
    expect(a.replica.items).toEqual(["1"]);
    expect(b.replica.items).toEqual(["1"]);
    expect(a.sim.session.pending).toBe(0);

    // also for a client that loads the fight later
    const c = new ListReplica();
    const late = new SimPeer(server, fight, "C", c);
    const commands = late.session.prepareReplay(server.page(fight, 0).items);
    expect(commands.map((it) => it.params.v)).toEqual(["1"]);
  });

  it("needs a new load of the fight when the server refuses its commands", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    a.sim.link.fatal = true;

    a.make("1");
    await quiesce([a.sim]);

    expect(a.sim.failure).toBe("rejected");
    expect(stored(server)).toEqual([]);
    // nothing is sent again and again
    expect(a.sim.link.sent.length).toBe(1);
  });

  it("tells when the server has every command made here", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");

    expect(await a.sim.session.settled(1000)).toBe(true);

    a.make("1");
    let settledWith: boolean = null;
    a.sim.session.settled(1000).then((value) => (settledWith = value));
    await settle();
    expect(settledWith).toBeNull();

    await quiesce([a.sim]);
    expect(settledWith).toBe(true);
  });

  it("gives up waiting for the server after the given time", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");

    a.make("1");
    let settledWith: boolean = null;
    a.sim.session.settled(1000).then((value) => (settledWith = value));
    await a.sim.fireTimers();

    expect(settledWith).toBe(false);
  });

  it("goes on sending after it stopped following the fight", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    const b = peer(server, "B");

    a.make("1");
    a.make("2");
    a.sim.session.detach();
    b.make("x");
    await quiesce([a.sim, b.sim]);

    expect(stored(server).sort()).toEqual(["1", "2", "x"]);
    // what others do is not executed any more
    expect(a.replica.items).toEqual(["1", "2"]);
  });
});

describe("FightSyncSession receiving", () => {
  it("executes the commands of others in the order the server stored them", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    const b = peer(server, "B");
    const c = peer(server, "C");

    a.make("a1");
    await a.sim.arrive();
    b.make("b1");
    await b.sim.arrive();
    a.make("a2");
    await quiesce([a.sim, b.sim, c.sim]);

    expect(stored(server)).toEqual(["a1", "b1", "a2"]);
    expect(c.replica.items).toEqual(["a1", "b1", "a2"]);
    expect(a.replica.items).toEqual(["a1", "b1", "a2"]);
    expect(b.replica.items).toEqual(["a1", "b1", "a2"]);
    expect(Array.from(new Set(c.sim.remotes)).sort()).toEqual(["A", "B"]);
    expect(a.sim.remotes).toEqual(["B"]);
  });

  it("places a command of another client before the own ones the server stored later", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    const b = peer(server, "B");

    // both make a command before they know of the other one
    a.make("a1");
    b.make("b1");
    await b.sim.arrive();
    await a.sim.arrive();
    expect(stored(server)).toEqual(["b1", "a1"]);
    expect(a.replica.items).toEqual(["a1"]);

    await quiesce([a.sim, b.sim]);

    expect(a.replica.items).toEqual(["b1", "a1"]);
    expect(b.replica.items).toEqual(["b1", "a1"]);
    expect(a.sim.session.pending).toBe(0);
  });

  it("places it also when the answer to the own command comes first", async () => {
    const server = running();
    const a = peer(server, "A");
    const b = peer(server, "B");

    b.make("b1");
    await b.sim.arrive();
    a.make("a1");
    await a.sim.arrive();
    // A learns the id of its command before b1 is pushed to it
    await a.sim.answer();

    expect(a.replica.items).toEqual(["0", "a1"]);
    expect(a.sim.session.pending).toBe(1);

    await a.sim.push();

    expect(a.replica.items).toEqual(["0", "b1", "a1"]);
    expect(a.sim.session.pending).toBe(0);
    // nothing had to be asked for
    expect(a.sim.link.requests.length).toBe(0);
  });

  it("asks for the command of another client that is not pushed in time", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    const b = peer(server, "B");

    b.make("b1");
    await b.sim.arrive();
    a.sim.disconnect();
    a.sim.connect();
    a.make("a1");
    await a.sim.arrive();
    await a.sim.answer();
    expect(a.sim.session.pending).toBe(1);

    // nothing arrives: the wait for it ends
    await a.sim.fireTimers();
    await quiesce([a.sim, b.sim]);

    expect(a.replica.items).toEqual(["b1", "a1"]);
    expect(a.sim.session.pending).toBe(0);
  });

  it("asks for what it misses when a pushed batch does not follow what it has", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    const b = peer(server, "B");

    a.make("1");
    await quiesce([a.sim, b.sim]);
    b.sim.disconnect();
    a.make("2");
    await quiesce([a.sim]);
    // connected again without asking for what was missed
    b.sim.connect();
    a.make("3");
    await a.sim.arrive();
    await a.sim.answer();
    expect(b.replica.items).toEqual(["1"]);

    await b.sim.push();
    expect(b.sim.link.requests.length).toBe(1);
    await quiesce([a.sim, b.sim]);

    expect(b.replica.items).toEqual(["1", "2", "3"]);
  });

  it("asks for what it misses when the connection is back", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    const b = peer(server, "B");

    b.sim.disconnect();
    a.make("1");
    a.make("2");
    await quiesce([a.sim]);
    expect(b.replica.items).toEqual([]);

    b.sim.reconnect();
    await quiesce([a.sim, b.sim]);

    expect(b.replica.items).toEqual(["1", "2"]);
  });

  it("asks again when asking for what it misses fails", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    const b = peer(server, "B");

    b.sim.disconnect();
    a.make("1");
    await quiesce([a.sim]);
    b.sim.link.connected = true;
    b.sim.session.resync();
    await b.sim.loseRequest();
    expect(b.sim.session.status.online).toBe(false);

    await quiesce([a.sim, b.sim]);

    expect(b.replica.items).toEqual(["1"]);
    expect(b.sim.session.status.online).toBe(true);
  });

  it("does not take the ids of other fights for missing commands", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    const b = peer(server, "B");

    a.make("1");
    await quiesce([a.sim, b.sim]);
    server.skipIds(40);
    a.make("2");
    await quiesce([a.sim, b.sim]);

    expect(b.replica.items).toEqual(["1", "2"]);
    // b was pushed everything: it had nothing to ask for
    expect(b.sim.link.sent.length).toBe(0);
    expect(b.sim.session.watermark).toBe(server.of(fight)[1].id);
  });

  it("asks for a command that is too large to be pushed", async () => {
    const server = new FakeServer();
    server.pushLimit = 60;
    const a = peer(server, "A");
    const b = peer(server, "B");

    a.make("small");
    a.make("large ".repeat(20));
    await quiesce([a.sim, b.sim]);

    expect(b.replica.items).toEqual(["small", "large ".repeat(20)]);
    expect(a.sim.session.pending).toBe(0);
  });

  it("keeps what is pushed while the fight is loading and executes it once", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    a.make("1");
    await quiesce([a.sim]);

    // B follows the fight before it has loaded it
    const replica = new ListReplica();
    const b = new SimPeer(server, fight, "B", replica);
    b.connect();
    a.make("2");
    await quiesce([a.sim]);
    await b.push();
    expect(replica.items).toEqual([]);

    // the load has the commands stored so far
    const page = server.page(fight, 0);
    a.make("3");
    await quiesce([a.sim]);
    b.session.prepareReplay(page.items).forEach((data) => replica.applyRemote(data));
    b.session.start(page.lastId);
    await quiesce([a.sim, b]);

    expect(replica.items).toEqual(["1", "2", "3"]);
  });

  it("asks for what was stored between reading the fight and following it", async () => {
    const server = running();
    const a = peer(server, "A");

    // B reads the fight, then A stores a command, and only then B follows the fight
    const replica = new ListReplica();
    const b = new SimPeer(server, fight, "B", replica);
    const page = server.page(fight, 0);
    a.make("1");
    await quiesce([a.sim]);
    b.connect();
    b.session.resync();
    b.session.prepareReplay(page.items).forEach((data) => replica.applyRemote(data));
    b.session.start(page.lastId);
    await quiesce([a.sim, b]);

    expect(replica.items).toEqual(["0", "1"]);
  });

  it("leaves out the commands a saved fight has in it", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    const b = peer(server, "B");

    b.make("b1");
    await quiesce([a.sim, b.sim]);
    // A saves while the server does not have its last command yet
    a.make("a1");
    const saved = {
      items: [...a.replica.items],
      seq: a.sim.session.watermark,
      own: { o: a.sim.session.origin, n: a.sim.session.lastOwn },
    };
    b.make("b2");
    await quiesce([a.sim, b.sim]);

    const replica = new ListReplica();
    replica.items = [...saved.items];
    const c = new SimPeer(server, fight, "C", replica);
    const page = server.page(fight, saved.seq);
    c.session.prepareReplay(page.items, saved.own).forEach((data) => replica.applyRemote(data));

    expect(replica.items.slice().sort()).toEqual(["a1", "b1", "b2"]);
    expect(replica.items.filter((it) => it === "a1").length).toBe(1);
  });

  it("keeps the fight as it is while it is held, and catches up when it is let go", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    const b = peer(server, "B");

    a.sim.session.hold();
    b.make("b1");
    b.make("b2");
    await quiesce([a.sim, b.sim]);
    // the connection comes back meanwhile: what was missed is not asked for yet either
    a.sim.reconnect();
    await quiesce([a.sim, b.sim]);

    expect(a.replica.items).toEqual([]);

    a.sim.session.release();
    await quiesce([a.sim, b.sim]);

    expect(a.replica.items).toEqual(["b1", "b2"]);
    expect(a.replica.changes).toBeGreaterThan(0);
  });

  it("does not execute what it asked for before it was held", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    const b = peer(server, "B");

    a.sim.disconnect();
    b.make("b1");
    await quiesce([b.sim]);
    a.sim.link.connected = true;
    a.sim.session.resync();
    a.sim.session.hold();
    await a.sim.arrive();
    await a.sim.answer();

    expect(a.replica.items).toEqual([]);

    a.sim.session.release();
    await quiesce([a.sim, b.sim]);

    expect(a.replica.items).toEqual(["b1"]);
  });

  it("leaves out a command of another client a saved fight has in it that the server stored again", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    const b = peer(server, "B");

    a.make("a1");
    await a.sim.arrive();
    await a.sim.loseAnswer();
    a.sim.disconnect();
    await quiesce([b.sim]);
    // B saves with a1 in it
    const saved = {
      items: [...b.replica.items],
      seq: b.sim.session.watermark,
      own: { o: b.sim.session.origin, n: b.sim.session.lastOwn },
      sessions: b.sim.session.included,
    };
    expect(saved.items).toEqual(["a1"]);
    // the server restarts and stores a1 again when A sends it again
    server.forget();
    a.sim.connect();
    await quiesce([a.sim, b.sim]);
    expect(stored(server)).toEqual(["a1", "a1"]);

    const replica = new ListReplica();
    replica.items = [...saved.items];
    const c = new SimPeer(server, fight, "C", replica);
    const page = server.page(fight, saved.seq);
    c.session.prepareReplay(page.items, saved.own, saved.sessions).forEach((data) => replica.applyRemote(data));

    expect(replica.items).toEqual(["a1"]);
  });

  it("tells the last command of the sessions it saw last, and its own", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    const records = Array.from({ length: 70 }, (_, i) => ({
      id: i + 1,
      data: JSON.stringify({ name: "push", params: { v: "x" }, o: "s" + i, n: i + 1 }),
    }));
    a.sim.session.prepareReplay(records, undefined, { s0: 5 });
    a.make("1");

    const included = a.sim.session.included;

    expect(Object.keys(included).length).toBe(65);
    expect(included["s69"]).toBe(70);
    expect(included["s0"]).toBeUndefined();
    expect(included["A"]).toBe(1);
  });

  it("needs a new load of the fight for a command it cannot execute", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");

    // a client from before undo became a matter of each client
    server.append(fight, "", 0, [JSON.stringify({ name: "undo" })]);
    await quiesce([a.sim]);

    expect(a.sim.failure).toBe("unsupported");
  });

  it("needs a new load of the fight when an own change cannot be taken back", async () => {
    const server = new FakeServer();
    const a = peer(server, "A");
    const b = peer(server, "B");

    const op = a.replica.make("a1");
    op.rollback = () => {
      throw new Error("cannot take it back");
    };
    a.sim.session.submit(op);
    b.make("b1");
    await b.sim.arrive();
    await quiesce([a.sim, b.sim]);

    expect(a.sim.failure).toBe("inconsistent");
    // its command still reaches the server
    expect(stored(server).sort()).toEqual(["a1", "b1"]);
  });

  it("tells that the server has every command made here once it needs a new load", async () => {
    const server = running();
    const a = peer(server, "A");
    const b = peer(server, "B");

    b.make("b1");
    await b.sim.arrive();
    const op = a.replica.make("a1");
    op.rollback = () => {
      throw new Error("cannot take it back");
    };
    a.sim.session.submit(op);
    await a.sim.arrive();
    await a.sim.answer();
    // stored, but after b1, which did not arrive yet
    expect(a.sim.session.pending).toBe(1);

    await a.sim.push();
    expect(a.sim.failure).toBe("inconsistent");

    let settledWith: boolean = null;
    a.sim.session.settled(1000).then((value) => (settledWith = value));
    await settle();
    expect(settledWith).toBe(true);
    expect(a.sim.session.pending).toBe(0);
  });

  it("tells once that commands of others changed the fight", async () => {
    const server = running();
    const a = peer(server, "A");
    const b = peer(server, "B");

    a.make("1");
    a.make("2");
    a.make("3");
    await quiesce([a.sim, b.sim]);

    // one push for "1", one for "2" and "3", which waited for the answer to "1"
    expect(b.replica.changes).toBe(2);
    expect(a.replica.changes).toBe(0);
  });
});
