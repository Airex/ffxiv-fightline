import * as _ from "lodash";
import { firstValueFrom, Subscription } from "rxjs";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { TranslateService } from "@ngx-translate/core";
import { FightTimeLineController } from "../../core/FightTimeLineController";
import * as M from "../../core/Models";
import * as FF from "../../core/FFLogs";
import * as SerializeController from "../../core/SerializeController";
import { process } from "../../core/BossAttackProcessors";
import { IdGenerator } from "../../core/Generators";
import { FightSyncSession } from "../../core/Collab/FightSyncSession";
import { IGameService } from "../../services/game.service-interface";
import { DispatcherPayloads, DispatcherService } from "../../services/dispatcher.service";
import type { DialogService } from "../../services/DialogService";
import type { IFightService } from "../../services/fight/fight.service-interface";
import type { ScreenNotificationsService } from "../../services/ScreenNotificationsService";
import { bossIconUrl } from "../../dialogs/ffLogsImportDialog/ffLogsImport.model";
import { contentsOf, suggestName } from "../../dialogs/bossSaveDialog/bossSave.model";
import { exportFileName } from "./menu/menu.model";
import { tableLink } from "../tableview/tableview.model";
import type { SettingsService } from "../../services/SettingsService";
import { Holders } from "../../core/Holders";
import { autoPlan } from "../../core/Survival/AutoPlan";
import { normalizeUserPresets } from "../../core/Survival/AutoPlanSettings";
import { autoPlanJobs, autoPlanPlayers, lastAttackSecond, outcomeOf } from "../../dialogs/autoPlanDialog/autoPlan.model";

/*
 * What the plan page and the table page both do with a plan from their menu: export it, save it,
 * take the boss's attacks from a report or from a boss template.
 */

/** Where this browser keeps the plans whose private FFLogs data the user agreed to share. */
const PRIVATE_SHARE_KEY = "fflogs_private_share";
const PRIVATE_SHARE_MAX = 200;

function agreedPrivateShares(storage: Pick<Storage, "getItem">): string[] {
  try {
    const ids = JSON.parse(storage.getItem(PRIVATE_SHARE_KEY) || "[]");
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/**
 * Before the link of a plan made from a report that is not public on FFLogs is shared: the user
 * agrees explicitly, once per plan in this browser (FFLogs API terms, 5c: non-public content
 * is shown to others only with the user's opt-in). Resolves to whether the link may be shared.
 */
export async function confirmPrivateShare(
  fromPrivateReport: boolean,
  fightId: string,
  dialogService: Pick<DialogService, "confirm">,
  storage: Pick<Storage, "getItem" | "setItem"> = localStorage
): Promise<boolean> {
  if (!fromPrivateReport) {
    return true;
  }
  const id = (fightId || "").toLowerCase();
  const agreed = agreedPrivateShares(storage);
  if (id && agreed.includes(id)) {
    return true;
  }
  const ok = await dialogService.confirm(
    marker("fightline.privateReport.shareTitle"),
    marker("fightline.privateReport.shareText"),
    marker("fightline.privateReport.shareOk"));
  if (ok && id) {
    storage.setItem(PRIVATE_SHARE_KEY, JSON.stringify([...agreed.filter(it => it !== id), id].slice(-PRIVATE_SHARE_MAX)));
  }
  return ok;
}

/**
 * Before attacks from a report that is not public on FFLogs go into a template everyone can
 * find: the user agrees each time. A private template is the user's own and asks nothing.
 */
export function confirmPrivateTemplate(
  fromPrivateReport: boolean,
  templateIsPrivate: boolean,
  dialogService: Pick<DialogService, "confirm">
): Promise<boolean> {
  if (!fromPrivateReport || templateIsPrivate) {
    return Promise.resolve(true);
  }
  return dialogService.confirm(
    marker("fightline.privateReport.templateTitle"),
    marker("fightline.privateReport.templateText"),
    marker("fightline.privateReport.templateOk"));
}

/** The boss of a plan, as the id of its encounter; 0 for a plan that has none. */
export const bossRefOf = (boss: Pick<M.IBoss, "ref"> | null | undefined): number => Number(boss?.ref) || 0;

/**
 * Menu → Attack catalogs: the catalogs of the plan's boss, with the plan's attacks to make one
 * from. A plan without a boss is told the one chosen there: it is kept with the plan, as the
 * boss of a template is, and boss templates open on it too.
 */
export function openAttackCatalogs(
  controller: FightTimeLineController,
  holders: Holders,
  game: string,
  dialogs: Pick<DialogService, "openAttackCatalogs">
): Promise<void> {
  return dialogs.openAttackCatalogs({
    bossRef: bossRefOf(controller.data.boss),
    planAttacks: holders.bossAttacks.getAll().map((a) => a.attack),
    planSequences: holders.sequences,
    fromPrivateReport: controller.fromPrivateReport,
    setBoss: (ref) =>
      controller.updateBoss({
        id: "", name: "", userName: "", data: "", isPrivate: false, game,
        ...(controller.data.boss || {}),
        ref,
      }),
  });
}

/** The progress bar at the top of the page. */
export interface PageProgress {
  start(): void;
  set(n: number): void;
  complete(): void;
}

/** Downloads the plan as a JSON file that has the name of the plan. */
/**
 * Menu → Clear ability uses: asks, then removes every ability and stance use as one step to
 * undo. Jobs, their stats, the boss attacks and the phases stay.
 */
export async function clearAbilityUses(
  controller: FightTimeLineController,
  dialogs: Pick<DialogService, "confirm">,
  notification: Pick<ScreenNotificationsService, "info">,
  translate: Pick<TranslateService, "instant">
): Promise<number> {
  const count = controller.items.abilityUseCount;
  if (!count) {
    notification.info(translate.instant(marker("fightline.clearUses.none")));
    return 0;
  }
  const ok = await dialogs.confirm(
    marker("fightline.clearUses.title"),
    marker("fightline.clearUses.content"),
    marker("fightline.clearUses.ok"),
    { count }
  );
  if (!ok) {
    return 0;
  }
  const cleared = controller.items.clearAbilityUses();
  notification.info(translate.instant(marker("fightline.clearUses.done"), { count: cleared }));
  return cleared;
}

/** The address of the plan to send to others: its timeline, or the table it is open as. */
export function planLink(origin: string, fightId: string, table?: string): string {
  return origin + (table ? tableLink(fightId, table) : "/" + encodeURIComponent(fightId));
}

/** How long the messages of Copy link stay: long enough to read that others can change the plan. */
const COPY_LINK_MESSAGE_MS = 6000;

/**
 * Menu → Copy link: puts the plan's link on the clipboard and says that whoever opens it joins
 * the plan live and can change it. When the browser does not allow it, the message says to copy
 * the link from the address bar, which shows the same link.
 */
export async function copyPlanLink(
  link: string,
  clipboard: Pick<Clipboard, "writeText"> | undefined,
  notification: Pick<ScreenNotificationsService, "info" | "warn">,
  translate: Pick<TranslateService, "instant">
): Promise<boolean> {
  try {
    if (!clipboard) {
      throw new Error("no clipboard");
    }
    await clipboard.writeText(link);
  } catch {
    notification.warn(translate.instant(marker("fightline.copyLink.failed")), COPY_LINK_MESSAGE_MS);
    return false;
  }
  notification.info(translate.instant(marker("fightline.copyLink.done")), COPY_LINK_MESSAGE_MS);
  return true;
}

export function exportPlan(controller: FightTimeLineController): void {
  const exported = controller.createSerializer().serializeForDownload();
  const blob = new Blob([JSON.stringify(exported, null, 2)], {
    type: "application/json",
  });

  const link = document.createElement("a");
  const url = window.URL.createObjectURL(blob);
  link.style.display = "none";
  link.href = url;
  link.download = exportFileName(controller.data.fight?.name);
  document.body.appendChild(link);
  link.click();
  // the link was left in the page after every export
  link.remove();
  window.URL.revokeObjectURL(url);
}

/**
 * The fight as it is saved, with the place it has among its commands: loading it
 * executes the commands stored after that place on top of it.
 */
export function serializeForSave(controller: FightTimeLineController, session: FightSyncSession | null): M.IFight {
  const position =
    session && session.started
      ? {
          seq: session.watermark,
          own: { o: session.origin, n: session.lastOwn },
          sessions: session.included,
        }
      : undefined;
  return controller.createSerializer().serializeFight(position);
}

/**
 * Before a save: every change made here needs its place among those of the others, which the
 * server gives. The session is then held until the save dialog closes (release it then): saved
 * under a new id, the page goes on with the new fight, which has nothing of what others do from
 * now on.
 */
export async function prepareSave(session: FightSyncSession | null): Promise<boolean> {
  if (!session) {
    return true;
  }
  if (!(await session.settled(3000))) {
    return false;
  }
  session.hold();
  return true;
}

/** What taking attacks from a report or a template needs of the page. */
export interface PlanImportHost {
  controller: () => FightTimeLineController;
  gameService: IGameService;
  dialogService: DialogService;
  notification: ScreenNotificationsService;
  progress: PageProgress;
  /** after the attacks are in the plan */
  done?: () => void;
}

/** Replaces the boss's attacks with those of a fight of a report, as one step to undo. */
export function importBossAttacks(host: PlanImportHost, code: string, enc: number): void {
  host.dialogService.executeWithLoading(marker("system.importing"), (ref) => {
    const stop = () => {
      host.progress.complete();
      ref.close();
    };
    host.progress.start();
    host.gameService.dataService
      .getEvents(code, enc, { bossAttacksOnly: true }, (percentage) => host.progress.set(percentage * 100))
      .then((parser) => {
        try {
          host.controller().loader.importAttacksFromFFLogs(code + ":" + enc, parser);
          host.done?.();
        } catch (error) {
          console.error(error);
          host.notification.error(
            "We are unable to load this fight. Dev team is already informed about this case"
          );
        }
        stop();
      })
      .catch((error) => {
        console.error(error);
        host.notification.showUnableToImport();
        stop();
      });
  });
}

/** What the boss templates dialog needs of the page it is opened on. */
export interface BossTemplatesHost extends PlanImportHost {
  idgen: IdGenerator;
  fightService: IFightService;
  translate: TranslateService;
  username: () => string;
}

/**
 * Does what the boss templates dialog asks of the plan: save the plan's attacks as a template
 * (over its own, or as a new one) and load a template's attacks into the plan. A plan imported
 * from FFLogs takes the template's attacks at the times of its report.
 */
export function handleBossTemplates(
  dispatcher: DispatcherService<DispatcherPayloads>,
  host: BossTemplatesHost
): Subscription[] {
  const templateSaved = (saved: M.IBoss) => {
    host.controller().updateBoss(saved);
    host.notification.success(host.translate.instant(marker("dialog.bossSave.saved"), { name: saved.name }));
  };

  /** Does the save at once, or once the user agreed to publish attacks from a private report. */
  const whenPublishable = (templateIsPrivate: boolean, save: () => void) => {
    if (!host.controller().fromPrivateReport || templateIsPrivate) {
      save();
      return;
    }
    confirmPrivateTemplate(true, false, host.dialogService).then(ok => ok && save());
  };

  const saveAsNew = (value: DispatcherPayloads["bossTemplateSaveAsNew"], bossData: M.IBoss) =>
    whenPublishable(!!(bossData.isPrivate || value.isPrivate), () => openSaveAsNew(value, bossData));

  const openSaveAsNew = (value: DispatcherPayloads["bossTemplateSaveAsNew"], bossData: M.IBoss) => {
    const existing = value.existing || [];
    host.dialogService
      .openSaveBoss({
        boss: value.name,
        zone: value.zone,
        icon: value.reference ? bossIconUrl(value.reference) : undefined,
        name: suggestName(value.name, existing),
        existing,
        contents: contentsOf(bossData.data),
        save: (name) =>
          firstValueFrom(
            host.fightService.saveBoss({
              ...bossData,
              id: null,
              name,
              // a new template belongs to whoever saves it, not to the author of the
              // template the plan was loaded from
              userName: host.username(),
              // the encounter chosen in the dialog, which opens at the plan's own
              ref: value.reference || bossData.ref,
              isPrivate: bossData.isPrivate || value.isPrivate,
              game: host.gameService.name,
            })
          ).then((saved) => templateSaved(saved)),
      })
      .then((name) => {
        if (name) {
          value.close();
        }
      });
  };

  return [
    dispatcher.on("bossTemplateSave").subscribe((value) => {
      const bossData = host.controller().createSerializer().serializeBoss(true);

      if (!bossData.id) {
        // the plan has no template of its own to save over
        saveAsNew(value, bossData);
        return;
      }
      whenPublishable(!!bossData.isPrivate, () => host.fightService.saveBoss(bossData).subscribe({
        next: (saved) => {
          templateSaved(saved);
          value.close();
        },
        error: (err) => {
          console.error(err);
          host.notification.error(host.translate.instant(marker("dialog.bossSave.failed")));
        },
      }));
    }),

    dispatcher.on("bossTemplateSaveAsNew").subscribe((value) =>
      saveAsNew(value, host.controller().createSerializer().serializeBoss(true))
    ),

    dispatcher.on("bossTemplatesLoad").subscribe((value) => {
      host.dialogService.executeWithLoading(marker("system.loading"), async (ref) => {
        const stop = (dialog: { close: () => void }) => {
          value.close();
          host.progress.complete();
          dialog.close();
        };

        host.progress.start();
        try {
          const controller = host.controller();
          const source = controller.data.importedFrom;
          if (source) {
            const [code, fight] = source.split(":");
            const parser = await host.gameService.dataService.getEvents(
              code,
              +fight,
              { bossAttacksOnly: true },
              (percentage) => host.progress.set(percentage * 100)
            );

            const enemyAttacks = parser.events.filter((it: FF.AbilityEvent) => {
              return (
                !it.sourceIsFriendly &&
                it.ability &&
                it.ability.name.toLowerCase() !== "attack" &&
                it.ability.name.trim() !== "" &&
                it.ability.name.indexOf("Unknown_") < 0
              );
            });
            const g = _.groupBy(
              enemyAttacks as FF.AbilityEvent[],
              (d) => d.ability.name + "_" + Math.trunc(d.timestamp / 1000)
            );
            const attacks: FF.AbilityEvent[] = Object.keys(g).map((k: string) => {
              return g[k][0];
            });

            const bossData = JSON.parse(value.boss.data) as SerializeController.IBossSerializeData;
            const result = process(
              attacks,
              parser.fight.start_time,
              bossData.attacks.map((it) => it.ability),
              bossData.downTimes
            );
            bossData.attacks = result.map(
              (it) =>
                ({
                  ability: it,
                  id: host.idgen.getNextId(M.EntryType.BossAttack),
                } as SerializeController.IBossAbilityUsageData)
            );
            value.boss.data = JSON.stringify(bossData);
          }
          controller.loader.loadBoss(value.boss);
          host.done?.();
          stop(ref);
        } catch (error) {
          // the loading dialog cannot be closed by the user: without this
          // a failed FFLogs request or a broken template would leave it open
          console.error(error);
          host.notification.showUnableToImport();
          host.progress.complete();
          ref.close();
          value.failed?.();
        }
      });
    }),
  ];
}

/** What a page gives Auto-plan: its plan, what is selected on it, and how it shows the result. */
export interface AutoPlanHost {
  controller: FightTimeLineController;
  holders: Holders;
  dialogService: DialogService;
  settingsService: SettingsService;
  /** the boss attacks selected on the page, for "Selected attacks" */
  selectedAttackIds: readonly string[];
  /** draws the plan again once the uses are added */
  refresh(): void;
  undo(): void;
  /** selects the attack and brings it into view */
  showAttack(id: string): void;
}

/** Opens Auto-plan: the timeline (Tools → Auto-plan) and the tables (Auto-plan in the edit bar). */
export function openAutoPlan(host: AutoPlanHost): void {
  const { holders, settingsService } = host;
  host.dialogService.openAutoPlan({
    players: autoPlanPlayers(holders),
    jobs: autoPlanJobs(holders),
    selectedAttackIds: host.selectedAttackIds.filter((id) => !!holders.bossAttacks.get(id)),
    lastSecond: lastAttackSecond(holders),
    planData: holders.autoPlan,
    userPresets: normalizeUserPresets(settingsService.load().main?.autoPlanPresets),
    savePresets: (presets) => {
      const settings = settingsService.load();
      settings.main = { ...settings.main, autoPlanPresets: presets };
      settingsService.save(settings);
    },
    plan: async (run, preset) => {
      const result = autoPlan(holders, run);
      const added = host.controller.uses.applyAutoPlan(result, {
        settings: run.settings,
        excludedPlayers: run.excludedPlayers,
        ...(preset ? { preset } : {}),
      });
      host.refresh();
      return outcomeOf(holders, result, added);
    },
    undo: () => host.undo(),
    showAttack: (id) => host.showAttack(id),
  });
}
