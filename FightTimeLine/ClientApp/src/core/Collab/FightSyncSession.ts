import type { ICommandData, ILocalOp } from "../UndoRedo";

/** A command of a fight as the server stored it. */
export interface ISyncRecord {
  /** Grows with every command stored, for all fights together. */
  id: number;
  /** The command, as JSON. Null when the server did not push it: it is too large. */
  data: string | null;
}

/** Commands of a fight stored one after another, as the server pushes them. */
export interface ISyncBatch {
  /** Id of the command of the fight stored before the first item. Null when the server does not know. */
  prev: number | null;
  items: ISyncRecord[];
}

/** Answer to asking for the commands of a fight after an id. */
export interface ISyncPage {
  items: ISyncRecord[];
  /** Every command of the fight with an id up to this one is in items. */
  lastId: number;
}

/** Answer to storing commands. */
export interface ISyncReceipt {
  prev: number | null;
  ids: number[];
}

export interface ISyncTransport {
  /**
   * Stores commands of this session, in their order, all of them or none.
   * Sending the same commands again must not store them twice.
   * Rejects with an error for which `isFatal` is true when sending again cannot help.
   * @param first number of the first command among those of the session
   */
  send(fight: string, origin: string, first: number, commands: string[]): Promise<ISyncReceipt>;
  /** The commands of the fight with an id above `after`, in the order of their ids. */
  fetch(fight: string, after: number): Promise<ISyncPage>;
  /** True for an error of `send` that sending again will not get around. */
  isFatal?(error: any): boolean;
}

/** The fight on this client. */
export interface ISyncReplica {
  /**
   * Executes a command another client made. Returns false for a command that
   * cannot be executed here at all.
   */
  applyRemote(data: ICommandData): boolean;
  /** Commands of other clients changed the fight. */
  changed(): void;
}

/**
 * Why a session cannot go on. The fight has to be loaded again from the server:
 * - rejected: the server refuses the commands of this client
 * - unsupported: another client sent a command that cannot be executed here
 * - inconsistent: taking back a change of this client failed, or the server has
 *   the commands of this client in another order
 */
export type SyncFailure = "rejected" | "unsupported" | "inconsistent";

export interface ISyncStatus {
  /** Commands of this client the server has not confirmed. */
  pending: number;
  /** The last request to the server got an answer. */
  online: boolean;
}

export interface ISyncListener {
  status?(status: ISyncStatus): void;
  /** Commands of another client were executed. `origin` is its editing session, when it has one. */
  remote?(origin: string | undefined): void;
  /**
   * The server stored commands made here. Told also after `detach`, while what was made
   * before is still being sent.
   */
  stored?(count: number): void;
  failed?(reason: SyncFailure): void;
}

export interface ISyncTimers {
  set(callback: () => void, ms: number): any;
  clear(handle: any): void;
}

export interface ISyncOptions {
  /** Identifies this session among the clients of the fight. */
  origin: string;
  timers?: ISyncTimers;
  /** Wait before sending again, by number of failed attempts. */
  backoff?: number[];
  /** How long to wait for commands of others the server said come before ours. */
  gapWait?: number;
  maxBatchCommands?: number;
  maxBatchLength?: number;
}

/** A command of this client the server has not placed among the commands of the fight yet. */
interface IOwn {
  n: number;
  op: ILocalOp;
  json: string;
  /** Known once the server stored it. */
  id?: number;
  /** Id of the command of the fight right before it. Null when the server does not know. */
  prev?: number | null;
}

/** How many editing sessions a save tells the last command of, besides its own. */
const maxIncluded = 64;

const defaultTimers: ISyncTimers = {
  set: (callback, ms) => setTimeout(callback, ms),
  clear: (handle) => clearTimeout(handle),
};

/**
 * Keeps the fight on this client the same as on the other clients that follow it.
 *
 * The server stores the commands of all clients of a fight in one order and every
 * client ends up having executed them in that order:
 *
 * - Own commands are sent one request at a time, in the order they were made, and sent
 *   again until the server has them. Nothing is lost or swapped by a slow request.
 * - The session knows the id up to which it has every command of the fight ("mark").
 *   A pushed batch tells which command it follows. When that is not the mark, or after
 *   the connection was gone, the session asks the server for what it misses.
 * - Own commands are executed at once, before the server placed them. When a command of
 *   another client turns out to come first, the own ones are taken back, that command is
 *   executed, and the own ones are executed again on top.
 */
export class FightSyncSession {
  readonly origin: string;

  private readonly timers: ISyncTimers;
  private readonly backoff: number[];
  private readonly gapWait: number;
  private readonly maxBatchCommands: number;
  private readonly maxBatchLength: number;

  /** Every command of the fight with an id up to this one is executed here. */
  private mark = 0;
  /** Own commands, in the order they were made, that the server has not placed yet. */
  private unconfirmed: IOwn[] = [];
  private lastN = 0;
  private confirmedN = 0;
  /**
   * The last command number seen of each other session: a command stored twice is executed once.
   * The one seen last comes last.
   */
  private seen = new Map<string, number>();

  private live = false;
  /** The connection came back while the fight was loading. */
  private resyncWhenLive = false;
  private disposed = false;
  private detached = false;
  /** What the server pushes is kept and not executed: the fight here stays as it is. */
  private holding = false;
  /** Asking for what was missed waits for the hold to end. */
  private resyncOnRelease = false;
  private failure: SyncFailure | null = null;
  private online = true;

  /** Batches pushed while they could not be processed. */
  private inbox: ISyncBatch[] = [];

  private batch: IOwn[] | null = null;
  private sending = false;
  private sendAttempt = 0;
  private sendTimer: any = null;

  private fetching: Promise<void> | null = null;
  private fetchAgain = false;
  private fetchAttempt = 0;
  private fetchTimer: any = null;
  private gapTimer: any = null;

  private waiters: Array<() => void> = [];

  constructor(
    readonly fight: string,
    private transport: ISyncTransport,
    private replica: ISyncReplica,
    private listener: ISyncListener,
    options: ISyncOptions
  ) {
    this.origin = options.origin;
    this.timers = options.timers || defaultTimers;
    this.backoff = options.backoff || [1000, 2000, 5000, 10000, 30000];
    this.gapWait = options.gapWait ?? 1500;
    this.maxBatchCommands = options.maxBatchCommands || 50;
    this.maxBatchLength = options.maxBatchLength || 256 * 1024;
  }

  /** Every command of the fight with an id up to this one is executed here. */
  get watermark(): number {
    return this.mark;
  }

  /** Number of the last command made here. */
  get lastOwn(): number {
    return this.lastN;
  }

  get pending(): number {
    return this.unconfirmed.length;
  }

  /** True once the fight is loaded and what the server pushes is executed. */
  get started(): boolean {
    return this.live;
  }

  get failed(): SyncFailure | null {
    return this.failure;
  }

  get status(): ISyncStatus {
    return { pending: this.unconfirmed.length, online: this.online };
  }

  /**
   * For a save: by editing session, the number of its last command that is executed here,
   * for those seen last. A command the server stored again later is left out when the
   * save is loaded (see prepareReplay).
   */
  get included(): { [origin: string]: number } {
    const result: { [origin: string]: number } = {};
    Array.from(this.seen.entries())
      .slice(-maxIncluded)
      .forEach(([origin, n]) => (result[origin] = n));
    if (this.lastN) {
      result[this.origin] = this.lastN;
    }
    return result;
  }

  /**
   * The commands to execute on top of a saved fight, from those the server stored after it.
   * Leaves out a command that is stored twice and those the saved fight has in it already.
   * @param own the session that saved the fight and the number of its last command then
   * @param sessions what `included` gave for the save; fights saved by older versions do not have it
   */
  prepareReplay(
    records: ISyncRecord[],
    own?: { o: string; n: number },
    sessions?: { [origin: string]: number }
  ): ICommandData[] {
    if (sessions && typeof sessions === "object") {
      Object.keys(sessions).forEach((origin) => this.see(origin, sessions[origin]));
    }
    if (own && own.o) {
      this.see(own.o, own.n);
    }
    const result: ICommandData[] = [];
    for (const record of records) {
      const data = parse(record.data);
      if (data && !this.repeated(data)) {
        result.push(data);
      }
    }
    return result;
  }

  /**
   * Starts executing what the server pushes. Call it when the fight is loaded.
   * @param watermark every command of the fight with an id up to this one is in the loaded fight
   */
  start(watermark: number): void {
    if (this.live || this.disposed) { return; }
    this.mark = Math.max(this.mark, watermark || 0);
    this.live = true;
    this.drain();
    this.pump();
    if (this.resyncWhenLive) {
      // What was stored between reading the fight and following it was not pushed
      // and is not in what was read.
      this.resyncWhenLive = false;
      this.resync();
    }
  }

  /** A change made on this client. It is executed here already. */
  submit(op: ILocalOp): void {
    if (this.disposed || this.failure === "rejected") { return; }
    const n = ++this.lastN;
    op.data.o = this.origin;
    op.data.n = n;
    this.unconfirmed.push({ n, op, json: JSON.stringify(op.data) });
    this.report();
    this.pump();
  }

  /** Commands the server pushed. */
  receive(batch: ISyncBatch): void {
    if (this.disposed || this.detached || this.failure || !batch || !batch.items) { return; }
    if (!this.live || this.fetching || this.holding) {
      this.inbox.push(batch);
      return;
    }
    this.process(batch);
  }

  /**
   * Keeps the fight here as it is until `release`: what the server pushes is kept and
   * executed then. For taking the fight for saving, when the save can be stored as
   * another fight: what others do meanwhile is stored with this one only.
   */
  hold(): void {
    this.holding = true;
  }

  /** Executes what was kept since `hold`, and goes on following the fight. */
  release(): void {
    if (!this.holding) { return; }
    this.holding = false;
    if (this.disposed || this.detached || this.failure || !this.live) { return; }
    this.drain();
    if (this.resyncOnRelease) {
      this.resyncOnRelease = false;
      this.resync();
    }
  }

  /**
   * Asks the server for the commands this client misses. Call it when the connection
   * the server pushes through is back: what was pushed meanwhile did not arrive.
   */
  resync(): Promise<void> {
    if (this.disposed || this.detached || this.failure) {
      return Promise.resolve();
    }
    if (!this.live) {
      this.resyncWhenLive = true;
      return Promise.resolve();
    }
    if (this.holding) {
      this.resyncOnRelease = true;
      return Promise.resolve();
    }
    if (this.fetching) {
      this.fetchAgain = true;
      return this.fetching;
    }
    this.clearTimer("gapTimer");
    this.clearTimer("fetchTimer");

    const from = this.mark;
    this.fetching = this.transport.fetch(this.fight, from).then(
      (page) => {
        this.fetching = null;
        if (this.disposed || this.detached || this.failure) { return; }
        this.fetchAttempt = 0;
        this.setOnline(true);
        if (this.holding) {
          // asked for before the hold: it is asked for again when the hold ends
          this.fetchAgain = false;
          this.resyncOnRelease = true;
          return;
        }

        this.execute((page && page.items) || []);
        if (this.failure) { return; }
        if (page && page.lastId > this.mark) {
          this.mark = page.lastId;
        }
        this.advance();
        this.drain();

        if (this.fetchAgain) {
          this.fetchAgain = false;
          return this.resync();
        }
        this.watchGap();
      },
      (error) => {
        this.fetching = null;
        if (this.disposed || this.detached || this.failure) { return; }
        console.error(error);
        this.setOnline(false);
        this.fetchTimer = this.timers.set(() => {
          this.fetchTimer = null;
          this.resync();
        }, this.delay(this.fetchAttempt++));
      }
    );
    return this.fetching;
  }

  /**
   * Resolves with true when the server has placed every command made here,
   * with false when that did not happen in time.
   */
  settled(timeout: number): Promise<boolean> {
    if (!this.unconfirmed.length) {
      return Promise.resolve(true);
    }
    return new Promise<boolean>((resolve) => {
      let timer: any = null;
      const done = () => {
        this.timers.clear(timer);
        resolve(true);
      };
      this.waiters.push(done);
      timer = this.timers.set(() => {
        this.waiters = this.waiters.filter((it) => it !== done);
        resolve(!this.unconfirmed.length);
      }, timeout);
    });
  }

  /**
   * Stops following the fight but goes on sending the commands made here until
   * the server has them: for leaving a fight without losing the last changes.
   */
  detach(): void {
    if (this.disposed) { return; }
    this.detached = true;
    this.inbox = [];
    this.clearTimer("gapTimer");
    this.clearTimer("fetchTimer");
    // what is still sent was made on the fight that was left: only that it is stored is told
    this.listener = { stored: this.listener.stored };
    if (!this.unsent().length && !this.sending) {
      this.dispose();
    }
  }

  dispose(): void {
    this.disposed = true;
    this.inbox = [];
    this.listener = {};
    this.clearTimer("gapTimer");
    this.clearTimer("fetchTimer");
    this.clearTimer("sendTimer");
    const waiters = this.waiters;
    this.waiters = [];
    waiters.forEach((it) => it());
  }

  // Receiving

  private process(batch: ISyncBatch): void {
    const items = batch.items.filter((it) => it.id > this.mark);
    if (!items.length) { return; }

    // the batch follows what is executed here when the command before it is known here,
    // or when a part of the batch is
    const follows =
      items.length < batch.items.length ||
      (batch.prev !== null && batch.prev !== undefined && batch.prev <= this.mark);
    if (!follows || items.some((it) => it.data === null || it.data === undefined)) {
      this.resync();
      return;
    }

    this.execute(items);
    if (this.failure) { return; }
    this.advance();
    this.watchGap();
  }

  private drain(): void {
    while (this.inbox.length && this.live && !this.fetching && !this.holding && !this.failure) {
      this.process(this.inbox.shift());
    }
  }

  /**
   * Executes commands of the fight that follow what is executed here, in their order.
   */
  private execute(records: ISyncRecord[]): void {
    const fresh = records
      .filter((it) => it.id > this.mark)
      .map((it) => ({ id: it.id, data: parse(it.data) }));
    if (!fresh.length) { return; }

    const isOwn = (data: ICommandData) => !!data && data.o === this.origin;

    // Commands of others come before those made here the server has not placed.
    let rolledBack: IOwn[] = [];
    const rebase = !this.detached && this.unconfirmed.length > 0 && fresh.some((it) => !isOwn(it.data));
    if (rebase) {
      rolledBack = [...this.unconfirmed];
      for (let i = rolledBack.length - 1; i >= 0; i--) {
        try {
          rolledBack[i].op.rollback();
        } catch (error) {
          console.error(error);
          this.fail("inconsistent");
          return;
        }
      }
    }

    let changed = rebase;
    let unsupported = false;
    const origins = new Set<string | undefined>();

    for (const item of fresh) {
      const data = item.data;
      if (isOwn(data)) {
        const head = this.unconfirmed[0];
        if (head && head.n === data.n) {
          if (rebase) {
            this.reapply(head);
            rolledBack.shift();
          }
          this.unconfirmed.shift();
          this.confirmedN = head.n;
        } else if (data.n > this.confirmedN) {
          // the server has a command of this client before one this client made earlier
          this.fail("inconsistent");
          return;
        }
        // else: stored twice, executed already
      } else if (data && !this.repeated(data) && !this.detached) {
        if (!this.replica.applyRemote(data)) {
          unsupported = true;
        }
        changed = true;
        origins.add(data.o);
      }
      this.mark = item.id;
    }

    rolledBack.forEach((own) => this.reapply(own));

    if (changed) {
      this.replica.changed();
      origins.forEach((origin) => this.listener.remote?.(origin));
    }
    if (unsupported) {
      this.fail("unsupported");
      return;
    }
    this.confirmed();
  }

  private reapply(own: IOwn): void {
    try {
      own.op.reapply();
    } catch (error) {
      // it does not fit the fight any more, the same as on the other clients
      console.error(error);
    }
  }

  /** True for a command of another session that was executed already; remembers it otherwise. */
  private repeated(data: ICommandData): boolean {
    if (!data.o || typeof data.n !== "number") {
      return false;
    }
    const last = this.seen.get(data.o);
    if (last !== undefined && data.n <= last) {
      return true;
    }
    this.see(data.o, data.n);
    return false;
  }

  /** The commands of a session up to number `n` are executed here. */
  private see(origin: string, n: number): void {
    if (!origin || typeof n !== "number") {
      return;
    }
    const last = this.seen.get(origin);
    this.seen.delete(origin);
    this.seen.set(origin, last !== undefined && last > n ? last : n);
  }

  /** Own commands the server stored right after what is executed here are placed. */
  private advance(): void {
    let moved = false;
    while (this.unconfirmed.length) {
      const head = this.unconfirmed[0];
      if (head.id === undefined) {
        break;
      }
      const follows =
        // nothing of the fight is missing up to the mark, so nothing before this command is
        head.id <= this.mark ||
        (head.prev !== null && head.prev !== undefined && head.prev <= this.mark);
      if (!follows) {
        break;
      }
      this.mark = Math.max(this.mark, head.id);
      this.confirmedN = head.n;
      this.unconfirmed.shift();
      moved = true;
    }
    if (moved) {
      this.confirmed();
    }
  }

  /**
   * The server stored commands of this client, but there are commands of others before
   * them that did not arrive. They are pushed: when they do not come, ask for them.
   */
  private watchGap(): void {
    const waiting = this.unconfirmed.length > 0 && this.unconfirmed[0].id !== undefined;
    if (!waiting || this.detached || this.disposed || this.failure) {
      this.clearTimer("gapTimer");
      return;
    }
    if (this.unconfirmed[0].prev === null || this.unconfirmed[0].prev === undefined) {
      this.resync();
      return;
    }
    if (this.gapTimer === null && !this.fetching) {
      this.gapTimer = this.timers.set(() => {
        this.gapTimer = null;
        this.resync();
      }, this.gapWait);
    }
  }

  // Sending

  private unsent(): IOwn[] {
    return this.unconfirmed.filter((it) => it.id === undefined);
  }

  private nextBatch(): IOwn[] {
    if (this.batch) {
      // The request for it failed. It is sent again as it was, so the server can tell
      // it has it already. When it was placed meanwhile there is nothing to send again.
      if (this.batch.every((it) => it.n <= this.confirmedN || it.id !== undefined)) {
        this.batch = null;
      } else {
        return this.batch;
      }
    }
    const batch: IOwn[] = [];
    let length = 0;
    for (const own of this.unsent()) {
      if (batch.length && (batch.length >= this.maxBatchCommands || length + own.json.length > this.maxBatchLength)) {
        break;
      }
      batch.push(own);
      length += own.json.length;
    }
    return batch;
  }

  private pump(): void {
    if (this.sending || this.sendTimer !== null || this.disposed || this.failure === "rejected") {
      return;
    }
    const batch = this.nextBatch();
    if (!batch.length) {
      if (this.detached) {
        this.dispose();
      }
      return;
    }

    this.batch = batch;
    this.sending = true;
    this.transport
      .send(this.fight, this.origin, batch[0].n, batch.map((it) => it.json))
      .then(
        (receipt) => {
          this.sending = false;
          if (this.disposed) { return; }
          if (!receipt || !Array.isArray(receipt.ids) || receipt.ids.length !== batch.length) {
            this.fail("rejected");
            return;
          }
          this.batch = null;
          this.sendAttempt = 0;
          this.setOnline(true);

          batch.forEach((own, index) => {
            own.id = receipt.ids[index];
            own.prev = index === 0 ? receipt.prev : receipt.ids[index - 1];
          });
          this.listener.stored?.(batch.length);
          if (this.live && !this.detached && !this.failure) {
            this.advance();
            this.watchGap();
          } else if (this.failure) {
            // The fight is going to be loaded again. For that it only matters
            // that the server has what was made here.
            this.unconfirmed = this.unconfirmed.filter((it) => it.id === undefined);
            this.confirmed();
          }
          this.pump();
        },
        (error) => {
          this.sending = false;
          if (this.disposed) { return; }
          console.error(error);
          if (this.transport.isFatal && this.transport.isFatal(error)) {
            this.fail("rejected");
            return;
          }
          this.setOnline(false);
          this.sendTimer = this.timers.set(() => {
            this.sendTimer = null;
            this.pump();
          }, this.delay(this.sendAttempt++));
        }
      );
  }

  // State

  private confirmed(): void {
    this.report();
    if (!this.unconfirmed.length && this.waiters.length) {
      const waiters = this.waiters;
      this.waiters = [];
      waiters.forEach((it) => it());
    }
  }

  private fail(reason: SyncFailure): void {
    if (this.failure) {
      // the fight is to be loaded again already: it is only told that sending ended
      if (reason === "rejected" && this.failure !== "rejected") {
        this.failure = reason;
        this.clearTimer("sendTimer");
      }
      return;
    }
    this.failure = reason;
    this.inbox = [];
    this.clearTimer("gapTimer");
    this.clearTimer("fetchTimer");
    if (reason === "rejected") {
      this.clearTimer("sendTimer");
    } else {
      // The fight is going to be loaded again. For that it only matters that the server
      // has what was made here: what it stored does not wait for its place any more.
      this.unconfirmed = this.unconfirmed.filter((it) => it.id === undefined);
    }
    this.listener.failed?.(reason);
    this.confirmed();
  }

  private setOnline(online: boolean): void {
    if (this.online !== online) {
      this.online = online;
      this.report();
    }
  }

  private report(): void {
    this.listener.status?.(this.status);
  }

  private delay(attempt: number): number {
    return this.backoff[Math.min(attempt, this.backoff.length - 1)];
  }

  private clearTimer(name: "gapTimer" | "fetchTimer" | "sendTimer"): void {
    if (this[name] !== null) {
      this.timers.clear(this[name]);
      this[name] = null;
    }
  }
}

function parse(json: string | null): ICommandData | null {
  if (!json) {
    return null;
  }
  try {
    const data = JSON.parse(json);
    return data && typeof data === "object" ? data : null;
  } catch (error) {
    console.error(error);
    return null;
  }
}
