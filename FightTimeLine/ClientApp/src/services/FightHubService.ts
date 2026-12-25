import { Injectable, Inject } from "@angular/core";
import { HubConnection, HubConnectionBuilder, LogLevel, HubConnectionState } from "@microsoft/signalr";
import * as M from "../core/Models";
import * as Environment from "../environments/environment";

/**
 * - off: no fight is followed, or there is no hub (development)
 * - connecting: the first connection is being made
 * - connected: the fight is followed, what others do arrives
 * - reconnecting: the connection is gone and is being made again
 */
export type HubState = "off" | "connecting" | "connected" | "reconnecting";

export interface IHubHandlers {
  /** Commands of the fight the server stored. */
  onCommands?: (data: M.IHubCommands) => void;
  /** A client that sends each command on its own stored one. Its content comes with onCommands. */
  onLegacyCommand?: (data: M.IHubCommand) => void;
  /**
   * The fight is followed, for the first time or again after the connection was gone.
   * What the server stored while it was not followed was not pushed.
   */
  onJoined?: () => void;
  onConnected?: (data: M.IHubUser) => void;
  onDisconnected?: (data: M.IHubUser) => void;
  onState?: (state: HubState) => void;
  /**
   * Who can change the fight was changed: its owner's switch or its editors. It says only that,
   * and nobody's name: what it means for the user is asked of the server.
   */
  onAccess?: (data: M.IHubAccess) => void;
}

// a connection that is lost is made again for as long as the fight is open
const retryDelays = [0, 2000, 5000, 10000, 15000, 30000];
// how long a user that lost the connection is given to come back before the others are told
const leaveGrace = 8000;

function retryDelay(attempt: number): number {
  return retryDelays[Math.min(attempt, retryDelays.length - 1)];
}

/**
 * The connection the server pushes the commands of a fight through, and who else follows the fight.
 * One fight at a time is followed.
 */
@Injectable({ providedIn: "root" })
export class FightHubService {

  constructor(@Inject("BASE_URL") private basePath: string) {

  }
  private hubConnection: HubConnection = null;
  private connectedUsers: M.IHubUser[] = [];
  // every join gets another number: what is still on its way for an earlier one is dropped
  private generation = 0;
  private timers: any[] = [];
  private leaving = new Map<string, any>();
  // "join" calls on their way, and who came and went meanwhile: the server reads the list
  // it answers with after it starts telling, so these go on top of that list
  private joining = 0;
  private presence: Array<() => void> = [];
  private currentState: HubState = "off";
  private handlers: IHubHandlers = {};

  /** False in development: the fight service is a mock there and there is nothing to connect to. */
  public get enabled(): boolean {
    return Environment.environment.production && !Environment.environment.skipHub;
  }

  public get connected(): boolean {
    return !!this.hubConnection && this.hubConnection.state === HubConnectionState.Connected;
  }

  public get state(): HubState {
    return this.currentState;
  }

  /** The hub connection, for the server to know whose commands it stores. */
  public get connectionId(): string | null {
    return (this.connected && this.hubConnection.connectionId) || null;
  }

  /** The others that follow the fight. */
  public get users(): M.IHubUser[] {
    return this.connectedUsers;
  }

  /**
   * Starts following a fight and keeps following it until leave: a connection that
   * cannot be made or is lost is made again.
   * @param origin the editing session, the same for every connection made for it
   */
  join(fight: string, username: string, origin: string, handlers: IHubHandlers): void {
    this.leave();
    if (!this.enabled || !fight) { return; }

    const generation = ++this.generation;
    const current = () => this.generation === generation;
    this.handlers = handlers || {};

    const connection = new HubConnectionBuilder()
      .configureLogging(LogLevel.Warning)
      .withAutomaticReconnect({
        nextRetryDelayInMilliseconds: (context) => retryDelay(context.previousRetryCount)
      })
      .withUrl(this.basePath + "fighthub")
      .build();
    this.hubConnection = connection;

    connection.on("commands", (data: M.IHubCommands) => {
      if (current()) { this.handlers.onCommands?.(data); }
    });
    connection.on("command", (data: M.IHubCommand) => {
      if (current()) { this.handlers.onLegacyCommand?.(data); }
    });
    connection.on("access", (data: M.IHubAccess) => {
      if (current()) { this.handlers.onAccess?.(data); }
    });
    connection.on("connected", (data: M.IHubUser) => {
      if (current()) { this.onPresence(() => this.userConnected(data)); }
    });
    connection.on("disconnected", (data: M.IHubUser) => {
      if (current()) { this.onPresence(() => this.userDisconnected(data)); }
    });

    const enter = (attempt: number) => {
      this.joining++;
      connection
        .invoke<M.IHubUser[]>("join", fight, username, origin)
        .then((users) => {
          if (!current()) { return; }
          this.joining--;
          this.setUsers(users || []);
          this.applyPresence();
          this.setState("connected");
          this.handlers.onJoined?.();
        })
        .catch((error) => {
          if (!current()) { return; }
          this.joining--;
          if (!this.joining) {
            this.applyPresence();
          }
          console.error(error);
          // connected but the fight is not followed: nothing would arrive
          this.later(() => {
            if (current() && connection.state === HubConnectionState.Connected) {
              enter(attempt + 1);
            }
          }, retryDelay(attempt + 1));
        });
    };

    // the automatic reconnect is for a connection that was there: the first one is made here
    const start = (attempt: number) => {
      if (!current() || connection.state !== HubConnectionState.Disconnected) { return; }
      connection
        .start()
        .then(() => {
          if (current()) { enter(0); }
        })
        .catch((error) => {
          if (!current()) { return; }
          console.error(error);
          this.setState("reconnecting");
          this.later(() => start(attempt + 1), retryDelay(attempt + 1));
        });
    };

    connection.onreconnecting(() => {
      if (current()) { this.setState("reconnecting"); }
    });
    // a new connection has a new id and the server follows fights by connection
    connection.onreconnected(() => {
      if (current()) { enter(0); }
    });
    // closed for good, not by leave: the server closed it and said not to reconnect
    connection.onclose(() => {
      if (!current()) { return; }
      this.setState("reconnecting");
      this.later(() => start(1), retryDelay(1));
    });

    this.setState("connecting");
    start(0);
  }

  /** Stops following the fight. */
  leave(): Promise<void> {
    this.generation++;
    this.timers.forEach((timer) => clearTimeout(timer));
    this.timers = [];
    this.leaving.forEach((timer) => clearTimeout(timer));
    this.leaving.clear();
    this.joining = 0;
    this.presence = [];
    this.handlers = {};
    this.connectedUsers = [];
    this.currentState = "off";

    // in whatever state it is: one that is still connecting would connect and stay
    const connection = this.hubConnection;
    this.hubConnection = null;
    if (!connection) {
      return Promise.resolve();
    }
    return connection.stop().catch((error) => console.error(error));
  }

  private later(action: () => void, delay: number): void {
    const timer = setTimeout(() => {
      this.timers = this.timers.filter((it) => it !== timer);
      action();
    }, delay);
    this.timers.push(timer);
  }

  private setState(state: HubState): void {
    if (this.currentState !== state) {
      this.currentState = state;
      this.handlers.onState?.(state);
    }
  }

  /** A user is the same one after a reconnect by its editing session, when it tells one. */
  private keyOf(user: M.IHubUser): string {
    return user.origin || user.id;
  }

  private onPresence(apply: () => void): void {
    if (this.joining) {
      this.presence.push(apply);
    } else {
      apply();
    }
  }

  private applyPresence(): void {
    const presence = this.presence;
    this.presence = [];
    presence.forEach((apply) => apply());
  }

  private setUsers(users: M.IHubUser[]): void {
    this.leaving.forEach((timer) => clearTimeout(timer));
    this.leaving.clear();
    this.connectedUsers = users;
  }

  private userConnected(user: M.IHubUser): void {
    const key = this.keyOf(user);
    const index = this.connectedUsers.findIndex((it) => this.keyOf(it) === key);

    const leaving = this.leaving.get(key);
    if (leaving !== undefined) {
      clearTimeout(leaving);
      this.leaving.delete(key);
    }

    if (index >= 0) {
      // back on a new connection: for the others it never left
      this.connectedUsers[index] = user;
      return;
    }
    this.connectedUsers.push(user);
    this.handlers.onConnected?.(user);
  }

  private userDisconnected(user: M.IHubUser): void {
    const key = this.keyOf(user);
    const index = this.connectedUsers.findIndex((it) => this.keyOf(it) === key);
    // splice(-1, 1) would drop the last user when this one is not in the list
    if (index < 0) { return; }
    // it is a connection the user had before the one it has now
    if (this.connectedUsers[index].id !== user.id) { return; }

    const remove = () => {
      this.leaving.delete(key);
      const at = this.connectedUsers.findIndex((it) => this.keyOf(it) === key && it.id === user.id);
      if (at >= 0) {
        this.connectedUsers.splice(at, 1);
        this.handlers.onDisconnected?.(user);
      }
    };

    if (!user.origin) {
      remove();
      return;
    }
    // a lost connection is made again: tell only when the user does not come back
    if (!this.leaving.has(key)) {
      this.leaving.set(key, setTimeout(remove, leaveGrace));
    }
  }
}
