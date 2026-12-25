import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { Observable, of } from "rxjs";
import { ISyncPage } from "../../core/Collab/FightSyncSession";
import { FightTimeLineController } from "../../core/FightTimeLineController";
import { Holders } from "../../core/Holders";
import * as M from "../../core/Models";
import { PresenterManager } from "../../core/PresentationManager";
import { unreadJobNames } from "../../core/Plan/UnreadJobs";
import { IFightSerializeData } from "../../core/SerializeController";
import { DialogService, IFightService, ScreenNotificationsService, SettingsService } from "../../services";
import { FightSyncService } from "../../services/FightSyncService";
import { IGameService } from "../../services/game.service-interface";
import { ActivitySource, RecentActivityService, RecentAfterChange } from "../../services/RecentActivitiesService";
import { PageProgress } from "./planCommands";
import { PlanSync } from "./planSync";

/** What the address of the timeline page asks it to start with. */
export type PlanRoute =
  | { kind: "fight"; id: string; preset?: string }
  | { kind: "new" }
  | { kind: "boss"; id: string }
  | { kind: "fflogs"; code: string; fight?: number }
  | { kind: "none" };

/**
 * Reads the timeline page's address: /:fightId (a "dummy…" id is a plan without a fight),
 * /new, /boss/:boss, /fflogs/:code(/:fight), and ?preset= for a saved fight.
 */
export function planRoute(params: Record<string, string | undefined>, preset?: string | null): PlanRoute {
  const id = params.fightId;
  if (id) {
    if (id.indexOf("dummy") === 0) {
      return { kind: "fight", id: "", preset: preset ?? undefined };
    }
    return id === "new" ? { kind: "new" } : { kind: "fight", id, preset: preset ?? undefined };
  }
  if (params.boss) {
    return { kind: "boss", id: params.boss };
  }
  if (params.code) {
    return { kind: "fflogs", code: params.code, fight: params.fight ? +params.fight : undefined };
  }
  return { kind: "none" };
}

/** The plan a saved fight holds; none for a fight never saved. */
export function savedFightData(fight: M.IFight): IFightSerializeData | undefined {
  return (fight.data && (JSON.parse(fight.data) as IFightSerializeData)) || undefined;
}

/**
 * The commands stored for the fight `id` after its save, and the last command in the save. The saved
 * data tells that last command; fights saved by older versions do not: for them it is the
 * commands stored after the time of the save. A published copy has none, and the server is not asked.
 */
export function storedCommands(
  fightService: IFightService,
  id: string,
  fight: M.IFight,
  data: IFightSerializeData | undefined
): { seq: number | undefined; stored: Observable<ISyncPage> } {
  if (fight.published) {
    return { seq: undefined, stored: of({ items: [], lastId: 0 }) };
  }
  const seq = data && typeof data.seq === "number" ? data.seq : undefined;
  const stored =
    seq !== undefined
      ? fightService.getCommandsAfter(id, seq)
      : fightService.getCommandsSince(id, new Date(fight.dateModified).valueOf());
  return { seq, stored };
}

/** Loads a plan that is not followed: a published copy, which nobody changes. False when loading failed. */
function loadAlone(load: () => void): boolean {
  try {
    load();
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

/** What starting a plan needs of the timeline page. */
export interface PlanLoadingHost {
  controller(): FightTimeLineController;
  holders: Holders;
  presenter: PresenterManager;
  gameService: IGameService;
  fightService: IFightService;
  settingsService: SettingsService;
  dialogService: DialogService;
  notification: ScreenNotificationsService;
  recent: RecentActivityService;
  recentAfterChange: RecentAfterChange;
  sync: FightSyncService;
  planSync: PlanSync;
  progress: PageProgress;
  fightId(): string;
  setFightId(id: string): void;
  /** Shows this path in the address bar, without going there. */
  replaceUrl(path: string): void;
  /** The saved fight is on the page, not shown yet: the page learns whether the user can change it. */
  loaded(fight: M.IFight): void;
  /** The server has no plan with the id of the link: the page stays empty. */
  notFound(): void;
  /** Draws the plan, its window ending at `end`. */
  showPlan(end: Date | null): void;
  /** Draws the plan as it is, as after a load that failed. */
  refreshPlan(): void;
  /** Asks which fight of the FFLogs report to import. */
  pickFFLogsFight(code: string): void;
}

/**
 * Starts the timeline page's plan: a saved fight, a new one, one made from a boss template or
 * imported from FFLogs. Each runs behind the page's loading dialog and follows the fight with
 * the others once it is there.
 */
export class PlanLoading {
  constructor(private readonly host: PlanLoadingHost) {}

  start(route: PlanRoute): void {
    switch (route.kind) {
      case "fight":
        return this.loadFight(route.id, route.preset);
      case "new":
        return this.startNew();
      case "boss":
        return this.loadBoss(route.id);
      case "fflogs":
        return route.fight !== undefined ? this.loadFFLogsData(route.code, route.fight) : this.host.pickFFLogsFight(route.code);
    }
  }

  /** A new, empty plan, stored at once so the others can follow it. */
  startNew(): void {
    const { host } = this;
    host.dialogService.executeWithLoading(marker("system.starting"), (ref) => {
      host.presenter.reset();
      host.presenter.setSettings(host.settingsService.load());

      host.fightService.newFight("").subscribe(
        (value) => {
          this.workUnder(value.id);
          host.recentAfterChange.wait({
            name: "New",
            url: "/" + value.id.toLowerCase(),
            source: ActivitySource.Timeline,
            id: value.id.toLowerCase(),
          });
          host.planSync
            .start(value.seq)
            .then(() => host.controller().applyNewPlanDefaults())
            .finally(() => ref.close());
        },
        (error) => {
          console.log(error);
          host.notification.error("We are unable to connect to server. Your actions will not be stored.");
          ref.close();
        }
      );
    });
  }

  /** The saved fight, with the commands stored after its save executed on top of it. */
  loadFight(id: string, preset?: string): void {
    const { host } = this;
    host.dialogService.executeWithLoading(marker("system.loading"), (ref) => {
      host.presenter.reset();
      host.setFightId(id);
      host.fightService.getFight(id).subscribe(
        (fight: M.IFight) => {
          if (!fight) {
            ref.close();
            // a "dummy…" address asks for no plan in particular
            if (id) {
              host.notFound();
            }
            return;
          }
          host.presenter.setSettings(host.settingsService.load());

          const loadedData = savedFightData(fight);
          if (loadedData?.filter) {
            host.presenter.filter = loadedData.filter;
          }
          if (loadedData?.view) {
            // a plan saved before an option existed opens with the option at its default
            host.presenter.view = { ...M.defaultView(), ...loadedData.view };
          }
          if (loadedData?.level) {
            host.presenter.fightLevel = loadedData.level;
          }

          // what was changed on this device since the save takes over
          host.presenter.load(fight.id);

          // Follow the fight before its commands are read: what others do from here on
          // is pushed and kept until the fight is loaded, nothing falls in between.
          // Nobody changes a published copy: there is nothing to follow.
          const session = fight.published ? null : host.planSync.follow();
          const { seq, stored } = storedCommands(host.fightService, host.fightId(), fight, loadedData);

          stored.subscribe({
            next: (page) => {
              const load = () => {
                // jobs get the abilities and traits of a level when
                // they are added: set the level of the fight first
                host.holders.level = host.presenter.fightLevel;
                host.gameService.jobRegistry.setLevel(host.presenter.fightLevel);
                host.controller().loader.loadFight(
                  fight,
                  loadedData,
                  session
                    ? session.prepareReplay(
                        (page && page.items) || [],
                        (loadedData && loadedData.own) || undefined,
                        (loadedData && loadedData.sessions) || undefined
                      )
                    : []
                );
                if (preset) {
                  host.controller().loader.loadPreset(preset);
                }
              };
              const loaded = session
                ? host.sync.startLoaded(session, Math.max((page && page.lastId) || 0, seq || 0), load)
                : loadAlone(load);
              if (!loaded) {
                // not followed: what is done on the page would change the fight of the others
                host.notification.error("We are unable to load this fight. Dev team is already informed about this case");
                host.refreshPlan();
                ref.close();
                return;
              }
              // before the plan is shown, and after it is built: that runs commands a view-only plan refuses
              host.loaded(fight);
              const entry = {
                id: fight.id,
                name: fight.name,
                // a plan imported from FFLogs is listed as one
                source: host.controller().data.importedFrom ? ActivitySource.FFLogs : ActivitySource.Timeline,
                url: "/" + fight.id.toLowerCase(),
              };
              // never saved and never changed: listed once it is
              if (fight.data || (page && page.items && page.items.length)) {
                host.recent.register(entry);
                host.planSync.describe();
              } else {
                host.recentAfterChange.wait(entry);
              }
              // after the fight is loaded: the window ends at its last boss attack
              host.showPlan(host.controller().attacks.getLatestBossAttackTime());
              // jobs of the plan this version does not know are not shown: say so
              host.notification.showUnknownJobs(unreadJobNames(host.holders.unreadJobs));
              ref.close();
            },
            error: (error) => {
              console.log(error);
              host.sync.close();
              host.notification.error("Unable to load data");
              ref.close();
            },
          });
        },
        () => {
          host.notification.showUnableToLoadFight(() => {});
          ref.close();
        }
      );
    });
  }

  /** A new plan with the attacks and phases of a boss template. */
  loadBoss(bossId: string): void {
    const { host } = this;
    host.dialogService.executeWithLoading(marker("system.loading"), (ref) => {
      const fail = (message: string) => (error: unknown) => {
        console.log(error);
        host.notification.error(message);
        ref.close();
      };
      host.fightService.getBoss(bossId).subscribe((bossData) => {
        host.fightService.newFight("").subscribe((value) => {
          this.workUnder(value.id);
          host.planSync
            .start(value.seq)
            .then(() => {
              const settings = host.settingsService.load();
              host.presenter.setSettings(settings);

              const controller = host.controller();
              controller.fraction = null;
              controller.applyNewPlanDefaults();
              controller.view.applyView(settings.main.defaultView);
              controller.view.applyFilter(settings.main.defaultFilter);
              controller.loader.loadBoss(bossData);
              host.showPlan(controller.attacks.getLatestBossAttackTime());
              ref.close();
            })
            .catch(fail("Unable to start"));
        }, fail("Unable to start fight"));
      }, fail("Unable to start"));
    });
  }

  /** A new plan imported from a fight of an FFLogs report. */
  loadFFLogsData(code: string, enc: number): void {
    const { host } = this;
    const stop = (ref: { close: () => void }) => {
      host.progress.complete();
      ref.close();
    };

    host.dialogService.executeWithLoading(marker("system.loading"), (ref) => {
      host.progress.start();
      host.gameService.dataService
        .getEvents(code, enc, {}, (percentage) => host.progress.set(percentage * 100))
        .then((parser) => {
          host.fightService.newFight("").subscribe(
            (value) => {
              this.workUnder(value.id);
              host.planSync
                .start(value.seq)
                .then(() => {
                  host.recent.register({
                    name: parser.fight.name,
                    boss: parser.fight.boss,
                    source: ActivitySource.FFLogs,
                    timestamp: new Date(),
                    url: "/" + value.id.toLowerCase(),
                    id: value.id.toLowerCase(),
                  });
                  const settings = host.settingsService.load();
                  try {
                    host.controller().applyNewPlanDefaults();
                    host.presenter.setSettings(settings);
                    host.controller().loader.importFromFFLogs(code + ":" + enc, parser);
                    host.planSync.describe();
                    host.showPlan(host.controller().uses.getLatestAbilityUsageTime());
                  } catch (error) {
                    host.notification.error("We are unable to load this fight. Dev team is already informed about this case");
                  }
                  stop(ref);
                })
                .catch(() => stop(ref));
            },
            (error) => {
              console.log(error);
              stop(ref);
              host.notification.error("Unable to start");
            }
          );
        })
        .catch((error) => {
          console.error(error);
          host.notification.showUnableToImport();
          stop(ref);
        });
    });
  }

  /**
   * The first save of a new fight is stored under a new id. Keep working under it:
   * otherwise later edits are still logged for the draft the page started with
   * and are missing when the saved fight is opened again.
   */
  switchToFight(id: string): void {
    const { host } = this;
    const previous = host.fightId();
    if (!id || (previous && previous.toLowerCase() === id.toLowerCase())) {
      return;
    }
    // The commands of the saved fight all get an id above those known here now.
    // What is still to be sent for the fight left behind is sent before it is let go.
    const seq = host.sync.session ? host.sync.session.watermark : 0;
    host.setFightId(id);
    host.presenter.save(id);
    host.planSync.start(seq);
  }

  /** The page works under the new fight's id, and shows it in the address. */
  private workUnder(id: string): void {
    this.host.setFightId(id);
    this.host.replaceUrl("/" + id);
  }
}
