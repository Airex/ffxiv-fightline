import {
  FightSyncSession,
  ISyncBatch,
  ISyncListener,
  ISyncPage,
  ISyncReceipt,
  ISyncReplica,
  ISyncTimers,
  ISyncTransport,
  SyncFailure,
} from "../core/Collab/FightSyncSession";

/**
 * A server and its connections for tests of FightSyncSession, where the test decides
 * when each request, answer and pushed batch arrives, and which of them are lost.
 */

export class FakeServer {
  records: { id: number; fight: string; data: string }[] = [];
  links: SimLink[] = [];
  /** Commands longer than this are pushed without their content. */
  pushLimit = Number.MAX_SAFE_INTEGER;

  private nextId: number;
  private last = new Map<string, number>();
  private receipts = new Map<string, { first: number; count: number; receipt: ISyncReceipt }>();

  constructor(firstId = 1) {
    this.nextId = firstId;
  }

  /** Other fights store commands too: the ids of a fight are not consecutive. */
  skipIds(count: number): void {
    this.nextId += count;
  }

  /** What a restart does to what the server keeps in memory. */
  forget(): void {
    this.last.clear();
    this.receipts.clear();
  }

  append(fight: string, origin: string, first: number, commands: string[]): ISyncReceipt {
    const key = fight + "/" + origin;
    const known = origin ? this.receipts.get(key) : undefined;
    if (known && known.first === first && known.count === commands.length) {
      return known.receipt;
    }

    const ids = commands.map((data) => {
      const id = this.nextId++;
      this.records.push({ id, fight, data });
      return id;
    });
    const receipt: ISyncReceipt = {
      prev: this.last.has(fight) ? this.last.get(fight) : null,
      ids,
    };
    this.last.set(fight, ids[ids.length - 1]);
    if (origin) {
      this.receipts.set(key, { first, count: commands.length, receipt });
    }

    const batch = (): ISyncBatch => ({
      prev: receipt.prev,
      items: ids.map((id, index) => ({
        id,
        data: commands[index].length <= this.pushLimit ? commands[index] : null,
      })),
    });
    this.links
      .filter((link) => link.fight === fight && link.connected)
      .forEach((link) => link.pushes.push(batch()));

    return receipt;
  }

  page(fight: string, after: number): ISyncPage {
    const items = this.records
      .filter((record) => record.fight === fight && record.id > after)
      .map((record) => ({ id: record.id, data: record.data }));
    if (items.length && !this.last.has(fight)) {
      this.last.set(fight, items[items.length - 1].id);
    }
    return { items, lastId: this.nextId - 1 };
  }

  of(fight: string): { id: number; data: string }[] {
    return this.records.filter((record) => record.fight === fight);
  }
}

interface IRequest {
  /** The request reaches the server. Its answer is then on its way. */
  arrive(): void;
  /** The request never reaches the server. */
  lose(): void;
}

interface IResponse {
  deliver(): void;
  /** The server did what was asked, the client never learns. */
  lose(): void;
}

export class SimLink implements ISyncTransport {
  requests: IRequest[] = [];
  responses: IResponse[] = [];
  pushes: ISyncBatch[] = [];
  connected = false;
  fatal = false;
  sent: { first: number; commands: string[] }[] = [];

  constructor(private server: FakeServer, readonly fight: string) {
    server.links.push(this);
  }

  send(fight: string, origin: string, first: number, commands: string[]): Promise<ISyncReceipt> {
    this.sent.push({ first, commands });
    return this.request(() => this.server.append(fight, origin, first, commands));
  }

  fetch(fight: string, after: number): Promise<ISyncPage> {
    return this.request(() => this.server.page(fight, after));
  }

  isFatal(error: any): boolean {
    return !!(error && error.fatal);
  }

  private request<T>(serve: () => T): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.requests.push({
        arrive: () => {
          if (this.fatal) {
            this.responses.push({
              deliver: () => reject({ fatal: true }),
              lose: () => reject(new Error("answer lost")),
            });
            return;
          }
          const result = serve();
          this.responses.push({
            deliver: () => resolve(result),
            lose: () => reject(new Error("answer lost")),
          });
        },
        lose: () => reject(new Error("request lost")),
      });
    });
  }
}

export class SimTimers implements ISyncTimers {
  private next = 1;
  pending = new Map<number, () => void>();

  set(callback: () => void): any {
    const handle = this.next++;
    this.pending.set(handle, callback);
    return handle;
  }

  clear(handle: any): void {
    this.pending.delete(handle);
  }

  /** Fires the timers set so far. */
  fire(): number {
    const callbacks = Array.from(this.pending.values());
    this.pending.clear();
    callbacks.forEach((callback) => callback());
    return callbacks.length;
  }
}

/** Lets the promise callbacks that are due run. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) {
    await Promise.resolve();
  }
}

export class SimPeer {
  link: SimLink;
  timers = new SimTimers();
  session: FightSyncSession;
  failure: SyncFailure | null = null;
  remotes: (string | undefined)[] = [];

  constructor(
    readonly server: FakeServer,
    readonly fight: string,
    readonly name: string,
    replica: ISyncReplica,
    listener: ISyncListener = {}
  ) {
    this.link = new SimLink(server, fight);
    this.session = new FightSyncSession(
      fight,
      this.link,
      replica,
      {
        ...listener,
        failed: (reason) => {
          this.failure = reason;
          listener.failed?.(reason);
        },
        remote: (origin) => {
          this.remotes.push(origin);
          listener.remote?.(origin);
        },
      },
      { origin: name, timers: this.timers }
    );
  }

  /** The hub connection is there: what the server pushes from now on arrives. */
  connect(): void {
    this.link.connected = true;
  }

  /** The hub connection is gone, and with it what was pushed and did not arrive yet. */
  disconnect(): void {
    this.link.connected = false;
    this.link.pushes = [];
  }

  reconnect(): void {
    this.link.connected = true;
    this.session.resync();
  }

  async arrive(): Promise<boolean> {
    const request = this.link.requests.shift();
    if (!request) { return false; }
    request.arrive();
    await settle();
    return true;
  }

  async loseRequest(): Promise<boolean> {
    const request = this.link.requests.shift();
    if (!request) { return false; }
    request.lose();
    await settle();
    return true;
  }

  async answer(): Promise<boolean> {
    const response = this.link.responses.shift();
    if (!response) { return false; }
    response.deliver();
    await settle();
    return true;
  }

  async loseAnswer(): Promise<boolean> {
    const response = this.link.responses.shift();
    if (!response) { return false; }
    response.lose();
    await settle();
    return true;
  }

  /** The next pushed batch arrives. They arrive in the order they were pushed. */
  async push(): Promise<boolean> {
    const batch = this.link.pushes.shift();
    if (!batch) { return false; }
    this.session.receive(batch);
    await settle();
    return true;
  }

  async fireTimers(): Promise<boolean> {
    const fired = this.timers.fire();
    await settle();
    return fired > 0;
  }

  get busy(): boolean {
    return (
      this.link.requests.length > 0 ||
      this.link.responses.length > 0 ||
      this.link.pushes.length > 0 ||
      this.timers.pending.size > 0
    );
  }
}

/** Everything on its way arrives, until nothing is on its way any more. */
export async function quiesce(peers: SimPeer[]): Promise<void> {
  for (let round = 0; round < 500; round++) {
    let moved = false;
    for (const peer of peers) {
      if (!peer.link.connected) {
        peer.reconnect();
        await settle();
        moved = true;
      }
      while (await peer.arrive()) { moved = true; }
      while (await peer.answer()) { moved = true; }
      while (await peer.push()) { moved = true; }
    }
    if (!moved) {
      for (const peer of peers) {
        if (await peer.fireTimers()) { moved = true; }
      }
    }
    if (!moved) {
      return;
    }
  }
  throw new Error("The clients do not come to rest");
}

/** A random number generator that gives the same numbers for the same seed. */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
