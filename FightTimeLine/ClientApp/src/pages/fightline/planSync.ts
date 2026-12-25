import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslateService } from "@ngx-translate/core";
import { FightSyncSession, SyncFailure } from "../../core/Collab/FightSyncSession";
import { FightTimeLineController } from "../../core/FightTimeLineController";
import { DialogService, ScreenNotificationsService, SettingsService } from "../../services";
import { FightSyncService } from "../../services/FightSyncService";
import { RecentActivityService, RecentAfterChange } from "../../services/RecentActivitiesService";

/** What following a plan with the others needs of the page that shows it. */
export interface PlanSyncHost {
  sync: FightSyncService;
  settingsService: SettingsService;
  notification: ScreenNotificationsService;
  dialogService: DialogService;
  translate: TranslateService;
  recent: RecentActivityService;
  /** The page's recent entry that waits for the first change of a new plan. */
  recentAfterChange: RecentAfterChange;
  /** The signed-in user, if any. */
  username(): string | undefined;
  /** The fight the page works under; it changes when a new plan is saved the first time. */
  fightId(): string;
  /** The page's plan; none before the page is set up. */
  controller(): FightTimeLineController | undefined;
  /** Another client changed the plan: the page draws it again. */
  changed(): void;
  /** A user is active: the page shows it. */
  ping(user: string): void;
  /** Who can change the plan was changed: the page asks what the user may do now. */
  accessChanged?(): void;
  /** Loads the page again; window.location.reload on a page. */
  reloadPage(): void;
}

/**
 * Following the plan of a page with the others: its changes are stored and go to them, theirs
 * come here, and the page's recent entry tells what the plan holds. The timeline and the table
 * page follow a plan the same way.
 */
export class PlanSync {
  /** The plan was loaded here and its entry told what it holds. */
  described = false;
  private reloading = false;

  constructor(private readonly host: PlanSyncHost) {}

  /**
   * Starts following the fight of the page: its changes are stored and go to the others,
   * theirs come here. The connection to the others is made, and made again when it is
   * lost, without the page waiting for it: the fight can be worked on meanwhile.
   * `start` of the session it gives tells that the fight is loaded.
   */
  follow(): FightSyncSession {
    const { host } = this;
    const name = host.settingsService.load().teamwork.displayName || host.username() || "Anonymous";
    return host.sync.open(host.fightId(), name, {
      applyRemote: (data) => host.controller().history.applyRemote(data),
      changed: () => host.changed(),
      active: (user) => host.ping(user),
      reload: (reason) => this.reload(reason),
      stored: () => {
        host.recentAfterChange.stored();
        this.describe();
      },
      accessChanged: () => host.accessChanged?.(),
      userConnected: (user) => host.notification.showUserConnected(user),
      userDisconnected: (user) => host.notification.showUserDisconnected(user),
    });
  }

  /**
   * Starts following a fight that is as it is on the page: a new one, or the one a save
   * made of it.
   * @param seq the commands of the fight all have an id above this one
   */
  start(seq?: number): Promise<void> {
    this.follow().start(seq || 0);
    return Promise.resolve();
  }

  close(): void {
    this.host.sync.close();
  }

  /** What the plan holds goes with its recent entry, for the home page. */
  describe(): void {
    const controller = this.host.controller();
    const id = this.host.fightId();
    if (id && controller) {
      this.described = true;
      this.host.recent.describe(id, controller.summary());
    }
  }

  /** The page goes: its entry gets what others changed meanwhile too (not for a plan that did not load). */
  leave(): void {
    if (this.described) {
      this.describe();
    }
    this.close();
  }

  /**
   * The fight on the page cannot be kept the same as it is for the others. The server
   * has every change in the order they count in: load the fight from there.
   */
  private reload(reason: SyncFailure): void {
    const { host } = this;
    if (this.reloading) {
      return;
    }
    this.reloading = true;
    console.warn("The fight is loaded again: " + reason);

    if (!host.sync.mayReload()) {
      host.notification.error("This page cannot keep up with the changes to the fight. Reload it to go on.");
      return;
    }

    host.notification.warn(
      reason === "rejected"
        ? "The server does not take changes to this fight. Loading it again."
        : "This page is out of step with the fight. Loading it again."
    );
    // nothing done on the page from now on is kept: it is not to be changed any more
    host.dialogService.executeWithLoading(marker("system.loading"), () => {});
    // what was done here goes to the server first
    host.sync.reloadWhenStored(
      reason,
      () => host.reloadPage(),
      (pending) => host.notification.warn(host.translate.instant(marker("sync.reloadWaits"), { count: pending }), 0)
    );
  }
}
