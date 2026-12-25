import { FightHubService, HubState } from "./FightHubService";
import * as M from "../core/Models";

/** A hub connection the test plays the server for. */
class FakeConnection {
  static all: FakeConnection[] = [];
  /** How many of the next starts fail. */
  static failStarts = 0;
  /** How many of the next "join" calls fail. */
  static failJoins = 0;
  /** "join" calls are answered when the test says so (see finishJoin). */
  static holdJoins = false;
  private static nextId = 1;

  state = "Disconnected";
  connectionId: string = null;
  invokes: any[][] = [];
  stopped = 0;
  /** The others the server answers "join" with. */
  others: M.IHubUser[] = [];
  retryPolicy: { nextRetryDelayInMilliseconds: (context: any) => number | null };
  private heldJoin: () => void = null;

  private events: { [name: string]: (data: any) => void } = {};
  private reconnecting: () => void = () => {};
  private reconnected: () => void = () => {};
  private closed: () => void = () => {};

  on(name: string, callback: (data: any) => void) {
    this.events[name] = callback;
  }
  onreconnecting(callback: () => void) {
    this.reconnecting = callback;
  }
  onreconnected(callback: () => void) {
    this.reconnected = callback;
  }
  onclose(callback: () => void) {
    this.closed = callback;
  }

  start(): Promise<void> {
    if (this.state !== "Disconnected") {
      return Promise.reject(new Error("Cannot start a connection that is not disconnected"));
    }
    if (FakeConnection.failStarts > 0) {
      FakeConnection.failStarts--;
      return Promise.reject(new Error("no server"));
    }
    this.state = "Connected";
    this.connectionId = "c" + FakeConnection.nextId++;
    return Promise.resolve();
  }

  invoke(method: string, ...args: any[]): Promise<any> {
    this.invokes.push([method, ...args]);
    if (FakeConnection.failJoins > 0) {
      FakeConnection.failJoins--;
      return Promise.reject(new Error("timeout"));
    }
    if (FakeConnection.holdJoins) {
      // the server reads the list when it answers
      return new Promise((resolve) => (this.heldJoin = () => resolve(this.others)));
    }
    return Promise.resolve(this.others);
  }

  stop(): Promise<void> {
    this.stopped++;
    this.state = "Disconnected";
    this.connectionId = null;
    this.closed();
    return Promise.resolve();
  }

  // What the server and the network do

  finishJoin() {
    const answer = this.heldJoin;
    this.heldJoin = null;
    answer();
  }

  emit(name: string, data: any) {
    this.events[name]?.(data);
  }
  drop() {
    this.state = "Reconnecting";
    this.connectionId = null;
    this.reconnecting();
  }
  comeBack() {
    this.state = "Connected";
    this.connectionId = "c" + FakeConnection.nextId++;
    this.reconnected();
  }
  closeForGood() {
    this.state = "Disconnected";
    this.connectionId = null;
    this.closed();
  }
}

jest.mock("@microsoft/signalr", () => ({
  HubConnectionState: {
    Disconnected: "Disconnected",
    Connected: "Connected",
    Reconnecting: "Reconnecting",
  },
  LogLevel: { Warning: 3 },
  HubConnectionBuilder: class {
    private policy: any;
    configureLogging() {
      return this;
    }
    withAutomaticReconnect(policy: any) {
      this.policy = policy;
      return this;
    }
    withUrl() {
      return this;
    }
    build() {
      const connection = new FakeConnection();
      connection.retryPolicy = this.policy;
      FakeConnection.all.push(connection);
      return connection;
    }
  },
}));

// the hub is there in production only
jest.mock("../environments/environment", () => ({
  environment: { production: true, skipHub: false },
}));

async function settle() {
  for (let i = 0; i < 10; i++) {
    await Promise.resolve();
  }
}

function user(id: string, origin?: string): M.IHubUser {
  return { id, name: "name of " + (origin || id), origin };
}

describe("FightHubService", () => {
  let service: FightHubService;
  let joined: number;
  let states: HubState[];
  let connectedUsers: string[];
  let disconnectedUsers: string[];
  let errors: jest.SpyInstance;

  const connection = () => FakeConnection.all[FakeConnection.all.length - 1];
  const join = (fight = "f1") =>
    service.join(fight, "Ann", "session", {
      onJoined: () => joined++,
      onState: (state) => states.push(state),
      onConnected: (it) => connectedUsers.push(it.id),
      onDisconnected: (it) => disconnectedUsers.push(it.id),
    });

  beforeEach(() => {
    jest.useFakeTimers();
    errors = jest.spyOn(console, "error").mockImplementation(() => {});
    FakeConnection.all = [];
    FakeConnection.failStarts = 0;
    FakeConnection.failJoins = 0;
    FakeConnection.holdJoins = false;
    service = new FightHubService("http://server/");
    joined = 0;
    states = [];
    connectedUsers = [];
    disconnectedUsers = [];
  });

  afterEach(() => {
    service.leave();
    jest.useRealTimers();
    errors.mockRestore();
  });

  it("follows the fight when it is connected", async () => {
    join();
    await settle();

    expect(connection().invokes).toEqual([["join", "f1", "Ann", "session"]]);
    expect(service.state).toBe("connected");
    expect(service.connected).toBe(true);
    expect(service.connectionId).toBe(connection().connectionId);
    expect(joined).toBe(1);
  });

  it("goes on trying when the first connection cannot be made", async () => {
    FakeConnection.failStarts = 3;
    join();
    await settle();
    expect(service.state).toBe("reconnecting");
    expect(joined).toBe(0);

    for (let i = 0; i < 3; i++) {
      jest.advanceTimersByTime(30000);
      await settle();
    }

    expect(service.state).toBe("connected");
    expect(joined).toBe(1);
  });

  it("never stops making a lost connection again", () => {
    join();

    const delays = [0, 1, 5, 50, 500].map((previousRetryCount) =>
      connection().retryPolicy.nextRetryDelayInMilliseconds({ previousRetryCount })
    );

    expect(delays).toEqual([0, 2000, 30000, 30000, 30000]);
  });

  it("follows the fight again on the connection it gets after it lost one", async () => {
    join();
    await settle();

    connection().drop();
    expect(service.state).toBe("reconnecting");
    expect(service.connectionId).toBeNull();
    connection().comeBack();
    await settle();

    expect(connection().invokes.length).toBe(2);
    expect(service.state).toBe("connected");
    // what was pushed in between did not arrive: the page is told to ask for it
    expect(joined).toBe(2);
  });

  it("tries again when following the fight fails on a connection that is there", async () => {
    FakeConnection.failJoins = 1;
    join();
    await settle();
    expect(joined).toBe(0);

    jest.advanceTimersByTime(30000);
    await settle();

    expect(connection().invokes.length).toBe(2);
    expect(joined).toBe(1);
  });

  it("connects again when the server closed the connection for good", async () => {
    join();
    await settle();

    connection().closeForGood();
    expect(service.state).toBe("reconnecting");
    jest.advanceTimersByTime(30000);
    await settle();

    expect(service.state).toBe("connected");
    expect(joined).toBe(2);
  });

  it("stops a connection that is still being made when the fight is left", async () => {
    FakeConnection.failStarts = 1;
    join();
    await settle();
    const first = connection();

    service.leave();
    jest.advanceTimersByTime(60000);
    await settle();

    expect(first.stopped).toBe(1);
    expect(first.state).toBe("Disconnected");
    expect(first.invokes).toEqual([]);
    expect(service.state).toBe("off");
    expect(service.users).toEqual([]);
  });

  it("takes nothing from the connection of a fight it left", async () => {
    join("f1");
    await settle();
    const first = connection();
    join("f2");
    await settle();

    first.emit("connected", user("x1", "sx"));

    expect(first.stopped).toBe(1);
    expect(service.users).toEqual([]);
    expect(connection().invokes).toEqual([["join", "f2", "Ann", "session"]]);
  });

  it("lists the others who follow the fight", async () => {
    join();
    connection().others = [user("b1", "sb")];
    await settle();

    connection().emit("connected", user("c1", "sc"));
    connection().emit("disconnected", user("zz", "unknown"));

    expect(service.users.map((it) => it.id)).toEqual(["b1", "c1"]);
    expect(connectedUsers).toEqual(["c1"]);
    expect(disconnectedUsers).toEqual([]);
  });

  it("keeps who came and went while following the fight was on its way", async () => {
    FakeConnection.holdJoins = true;
    join();
    await settle();

    // the server added this client to the fight before it read who else follows it
    connection().emit("connected", user("d1", "sd"));
    connection().emit("disconnected", user("c1"));
    connection().others = [user("b1", "sb"), user("c1")];
    connection().finishJoin();
    await settle();

    expect(service.users.map((it) => it.id)).toEqual(["b1", "d1"]);
    expect(connectedUsers).toEqual(["d1"]);
    expect(disconnectedUsers).toEqual(["c1"]);
  });

  it("keeps who came while following the fight again failed", async () => {
    join();
    connection().others = [user("b1", "sb")];
    await settle();

    FakeConnection.failJoins = 1;
    FakeConnection.holdJoins = true;
    connection().drop();
    connection().comeBack();
    connection().emit("connected", user("d1", "sd"));
    await settle();

    expect(service.users.map((it) => it.id)).toEqual(["b1", "d1"]);
    expect(connectedUsers).toEqual(["d1"]);
  });

  it("keeps a user that reconnects, without telling", async () => {
    join();
    connection().others = [user("b1", "sb")];
    await settle();

    // the server noticed the connection is gone, the client is back a little later
    connection().emit("disconnected", user("b1", "sb"));
    jest.advanceTimersByTime(3000);
    connection().emit("connected", user("b2", "sb"));
    jest.advanceTimersByTime(60000);

    expect(service.users.map((it) => it.id)).toEqual(["b2"]);
    expect(connectedUsers).toEqual([]);
    expect(disconnectedUsers).toEqual([]);
  });

  it("keeps a user whose earlier connection is closed after it came back", async () => {
    join();
    connection().others = [user("b1", "sb")];
    await settle();

    connection().emit("connected", user("b2", "sb"));
    connection().emit("disconnected", user("b1", "sb"));
    jest.advanceTimersByTime(60000);

    expect(service.users.map((it) => it.id)).toEqual(["b2"]);
    expect(disconnectedUsers).toEqual([]);
  });

  it("tells that a user left when it does not come back", async () => {
    join();
    connection().others = [user("b1", "sb"), user("c1", "sc")];
    await settle();

    connection().emit("disconnected", user("b1", "sb"));
    expect(service.users.length).toBe(2);
    jest.advanceTimersByTime(60000);

    expect(service.users.map((it) => it.id)).toEqual(["c1"]);
    expect(disconnectedUsers).toEqual(["b1"]);
  });

  it("removes at once a user of a client that tells no session", async () => {
    join();
    connection().others = [user("old1"), user("old2")];
    await settle();

    connection().emit("disconnected", user("old1"));

    expect(service.users.map((it) => it.id)).toEqual(["old2"]);
    expect(disconnectedUsers).toEqual(["old1"]);
  });

  it("passes on what the server pushes", async () => {
    const commands: M.IHubCommands[] = [];
    const legacy: M.IHubCommand[] = [];
    service.join("f1", "Ann", "session", {
      onCommands: (data) => commands.push(data),
      onLegacyCommand: (data) => legacy.push(data),
    });
    await settle();

    connection().emit("commands", { fight: "f1", prev: 1, items: [{ id: 2, data: "{}" }] });
    connection().emit("command", { id: "3", userId: "old1" });

    expect(commands.map((it) => it.items[0].id)).toEqual([2]);
    expect(legacy.map((it) => it.userId)).toEqual(["old1"]);
  });

  it("tells that who can change the fight was changed, until the fight is left", async () => {
    const access = jest.fn();
    service.join("f1", "Ann", "session", { onAccess: access });
    await settle();
    const followed = connection();

    followed.emit("access", { fight: "f1" });
    expect(access).toHaveBeenCalledWith({ fight: "f1" });

    service.join("f2", "Ann", "session", {});
    followed.emit("access", { fight: "f1" });
    expect(access).toHaveBeenCalledTimes(1);
  });
});
