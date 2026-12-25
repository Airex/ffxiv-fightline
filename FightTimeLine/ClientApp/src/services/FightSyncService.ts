import { Inject, Injectable } from "@angular/core";
import { HttpErrorResponse } from "@angular/common/http";
import { firstValueFrom } from "rxjs";
import { v4 } from "uuid";
import * as M from "../core/Models";
import { ICommandData, ILocalOp } from "../core/UndoRedo";
import {
  FightSyncSession,
  ISyncTransport,
  SyncFailure,
} from "../core/Collab/FightSyncSession";
import { FightHubService, HubState } from "./FightHubService";
import { IFightService } from "./fight/fight.service-interface";
import { fightServiceToken } from "./fight/fight.service-provider";

/** What a page that shows a fight gives to follow it together with others. */
export interface IFightSyncHandlers {
  /** Executes a command another client made. False when it cannot be executed here. */
  applyRemote(data: ICommandData): boolean;
  /** Commands of others changed the fight: show it. */
  changed(): void;
  /**
   * The fight here cannot be kept the same as on the other clients any more:
   * it has to be loaded again.
   */
  reload(reason: SyncFailure): void;
  /**
   * The server stored changes made on the page. Told also after the fight was left
   * (`close`, or another `open`), for what was made before.
   */
  stored?(): void;
  /** Somebody made a change. `user` is what IHubUser has as origin, or as id. */
  active?(user: string): void;
  userConnected?(user: M.IHubUser): void;
  userDisconnected?(user: M.IHubUser): void;
  /** Who can change the fight was changed, by its owner or by an editor who came or left. */
  accessChanged?(): void;
}

/**
 * - ok: what is done here reaches the server and what others do arrives
 * - reconnecting: what others do does not arrive at the moment
 * - offline: what is done here does not reach the server at the moment; it is kept and sent later
 */
export type FightSyncState = "ok" | "reconnecting" | "offline";

/**
 * Following a fight together with others: the session that keeps the fight the same
 * on every client, connected to the server over HTTP and over the hub.
 * One fight at a time, the one of the page that is shown.
 */
@Injectable({ providedIn: "root" })
export class FightSyncService {
  private current: FightSyncSession = null;
  private online = true;
  private hubState: HubState = "off";
  private pendingCount = 0;
  // the page is about to be loaded again: what is done on it is not kept
  private stopped = false;

  constructor(
    @Inject(fightServiceToken) private fightService: IFightService,
    private hub: FightHubService
  ) {}

  /** The session of the fight that is open, if any. */
  get session(): FightSyncSession | null {
    return this.current;
  }

  get state(): FightSyncState {
    if (!this.current) {
      return "ok";
    }
    if (!this.online) {
      return "offline";
    }
    return this.hubState === "reconnecting" ? "reconnecting" : "ok";
  }

  /** Changes made here the server has not stored yet. */
  get pending(): number {
    return this.pendingCount;
  }

  /**
   * Starts following a fight. The session is given back before the fight is loaded:
   * load the fight, then call `start` of the session. What others do in between is kept.
   */
  open(fight: string, userName: string, handlers: IFightSyncHandlers): FightSyncSession {
    this.close();

    const origin = v4();
    const session = new FightSyncSession(
      fight,
      this.createTransport(),
      {
        applyRemote: (data) => handlers.applyRemote(data),
        changed: () => handlers.changed(),
      },
      {
        status: (status) => {
          if (this.current !== session) { return; }
          this.online = status.online;
          this.pendingCount = status.pending;
        },
        remote: (from) => {
          if (this.current === session && from) { handlers.active?.(from); }
        },
        stored: () => handlers.stored?.(),
        failed: (reason) => {
          if (this.current === session) { handlers.reload(reason); }
        },
      },
      { origin }
    );
    this.current = session;
    this.online = true;
    this.pendingCount = 0;
    this.stopped = false;
    this.hubState = this.hub.enabled ? "connecting" : "off";

    this.hub.join(fight, userName, origin, {
      onCommands: (data) => {
        if (this.current === session) { session.receive(data); }
      },
      // its content comes with onCommands: this only tells who it was
      onLegacyCommand: (data) => {
        if (this.current === session && data && data.userId) { handlers.active?.(data.userId); }
      },
      onJoined: () => {
        if (this.current === session) { session.resync(); }
      },
      onState: (state) => {
        if (this.current === session) { this.hubState = state; }
      },
      onAccess: () => {
        if (this.current === session) { handlers.accessChanged?.(); }
      },
      onConnected: (user) => handlers.userConnected?.(user),
      onDisconnected: (user) => handlers.userDisconnected?.(user),
    });

    return session;
  }

  /**
   * Loads the fight of a session `open` gave and starts following it. When loading fails
   * the fight is not followed: the page does not have the fight the others have, and what
   * is done on it would change theirs.
   * @param watermark every command of the fight with an id up to this one is in what `load` loads
   * @returns false when loading failed
   */
  startLoaded(session: FightSyncSession, watermark: number, load: () => void): boolean {
    try {
      load();
    } catch (error) {
      console.error(error);
      if (this.current === session) {
        this.close();
      }
      return false;
    }
    session.start(watermark);
    return true;
  }

  /** A change made on this page, for the others that follow the fight. */
  submit(op: ILocalOp): void {
    if (this.current && !this.stopped) {
      this.current.submit(op);
    }
  }

  /**
   * Loads the page again, for a session that failed (see IFightSyncHandlers.reload).
   * Nothing done on the page from now on is taken. What was done before is sent first:
   * until the server has it the page stays as it is, and `waiting` is told how many
   * changes it still waits for. Changes the server refuses are not waited for.
   */
  reloadWhenStored(reason: SyncFailure, reload: () => void, waiting?: (pending: number) => void): void {
    const session = this.current;
    this.stopped = true;
    // a moment for the user to read why
    const later = () =>
      setTimeout(() => {
        if (this.current === session) {
          reload();
        }
      }, 1500);
    if (!session || reason === "rejected") {
      later();
      return;
    }

    let told = false;
    const wait = () =>
      session.settled(3000).then((stored) => {
        if (this.current !== session) {
          return;
        }
        // what the server refuses is not sent again
        if (stored || session.failed === "rejected") {
          later();
          return;
        }
        if (!told) {
          told = true;
          waiting?.(session.pending);
        }
        wait();
      });
    wait();
  }

  /**
   * Whether the page may load the fight again by itself. A page that fails right after
   * every load would load forever: after a few times in a row it is for the user to do.
   */
  mayReload(): boolean {
    const key = "fightSyncReloads";
    const now = Date.now();
    try {
      const recent = (JSON.parse(sessionStorage.getItem(key) || "[]") as number[])
        .filter((time) => now - time < 60000);
      if (recent.length >= 3) {
        return false;
      }
      recent.push(now);
      sessionStorage.setItem(key, JSON.stringify(recent));
    } catch (error) {
      // no session storage: nothing to count with
    }
    return true;
  }

  /**
   * Stops following the fight. Changes made here that the server does not have yet
   * are still sent.
   */
  close(): void {
    const session = this.current;
    this.current = null;
    this.online = true;
    this.pendingCount = 0;
    this.hubState = "off";
    if (session) {
      session.detach();
    }
    this.hub.leave();
  }

  private createTransport(): ISyncTransport {
    return {
      send: (fight, origin, first, commands) =>
        firstValueFrom(
          this.fightService.addCommands(fight, origin, first, this.hub.connectionId, commands)
        ),
      fetch: (fight, after) =>
        firstValueFrom(this.fightService.getCommandsAfter(fight, after)),
      // The server understood the request and refuses it: asking again changes nothing.
      // Not for a timeout or too many requests, and not when there was no answer at all.
      isFatal: (error) =>
        error instanceof HttpErrorResponse &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 408 &&
        error.status !== 429,
    };
  }
}
