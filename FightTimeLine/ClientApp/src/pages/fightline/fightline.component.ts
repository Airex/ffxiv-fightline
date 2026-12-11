import {
  Component,
  OnInit,
  OnDestroy,
  ViewChild,
  HostListener,
  Inject,
  QueryList,
  ViewChildren,
  ChangeDetectionStrategy
} from "@angular/core";
import { Location, NgStyle } from "@angular/common";
import {
  ActivatedRoute,
  ActivatedRouteSnapshot,
  Router,
} from "@angular/router";
import { FightTimeLineController } from "../../core/FightTimeLineController";
import * as M from "../../core/Models";
import { baseHeal } from "../../core/Defensives/jobValues";
import { defaultStats } from "../../Jobs/FFXIV/defaults";
import { JobToAdd, loadParties, saveParties, setMemberJob, updateMember } from "../../core/Parties";
import { partyChoices } from "../../dialogs/character-dialog/character.model";
import { NgProgressRef, NgProgressbar } from "ngx-progressbar";
import { SidepanelComponent } from "../../components/sidepanel/sidepanel.component";
import {
  PlanAreaComponent,
  Action,
  EventSource,
} from "./planArea/planArea.component";
import {
  ToolsManager,
  CopyPasteTool,
  DowntimeTool,
} from "../../core/ToolsManager";
import { PresenterManager } from "../../core/PresentationManager";

import { IdGenerator } from "../../core/Generators";
import { ILocalOp } from "../../core/UndoRedo";
import { FightSyncSession, SyncFailure } from "../../core/Collab/FightSyncSession";
import * as Gameserviceprovider from "../../services/game.service-provider";
import * as GameServiceInterface from "../../services/game.service-interface";
import * as SerializeController from "../../core/SerializeController";
import * as Environment from "../../environments/environment";
import { VisStorageService } from "src/services/VisStorageService";
import { PingComponent } from "../../components/ping/ping.component";
import {
  ActivitySource,
  RecentActivityService,
  RecentAfterChange,
} from "src/services/RecentActivitiesService";
import {
  DispatcherPayloads,
  DispatcherService,
} from "src/services/dispatcher.service";
import {
  fightServiceToken,
  IFightService,
  authenticationServiceToken,
  IAuthenticationService,
  ScreenNotificationsService,
  DialogService,
  SettingsService,
  LocalStorageService,
} from "src/services";
import { FightHubService } from "src/services/FightHubService";
import { FightSyncService } from "src/services/FightSyncService";
import { calculateMitigationForAllAttacks, getTimeGoodAbilityToUse } from "src/core/Defensives/functions";
import { targetSettings } from "src/core/Survival/FixSuggestions";
import { closeCallShare } from "src/core/Survival/CloseCalls";
import { ChangeBossAttackCommand } from "src/core/commands/ChangeBossAttackCommand";
import { visibleFrameTemplate } from "src/core/Frame";
import { SettingsSectionId } from "src/dialogs/settingsDialog/settings.model";
import { MenuCommand, MenuCommandId, unavailableCommands } from "./menu/menu.model";
import {
  BossTemplatesHost,
  clearAbilityUses,
  copyPlanLink,
  confirmPrivateShare,
  exportPlan,
  handleBossTemplates,
  importBossAttacks,
  planLink,
  prepareSave,
  serializeForSave,
} from "./planCommands";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { applyAttackColors } from "../../helpers/attackColors";
import { ToolbarComponent } from "../../components/toolbar/toolbar.component";
import { AddJobComponent } from "./addJob/addJob.component";
import { MenuComponent } from "./menu/menu.component";
import { NzSpaceCompactComponent, NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { FilterComponent } from "./filter/filter.component";
import { ViewComponent } from "./view/view.component";
import { CalculationComponent } from "./calculation/calculation.component";
import { ToolsComponent } from "./tools/tools.component";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { Warnings } from "../../core/Warnings";
import { planHealth } from "../../core/Survival/PlanHealth";
import { DEFAULT_ON_TIME_SECONDS, onTimeWindowMs, PullData, pullParam, readPull } from "../../core/PullComparison";
import { PullBarComponent } from "./pullBar/pullBar.component";
import { autoPlan } from "../../core/Survival/AutoPlan";
import { normalizeUserPresets } from "../../core/Survival/AutoPlanSettings";
import { autoPlanJobs, autoPlanPlayers, lastAttackSecond, outcomeOf } from "../../dialogs/autoPlanDialog/autoPlan.model";

/** How long the plan has to stay as it is before its warnings are worked out again. */
const WARNINGS_DELAY_MS = 400;

@Component({
    selector: "fightline",
    templateUrl: "./fightline.component.html",
    styleUrls: ["./fightline.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ToolbarComponent, AddJobComponent, MenuComponent, NzSpaceCompactComponent, NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, ɵNzTransitionPatchDirective, NzIconDirective, FilterComponent, ViewComponent, CalculationComponent, ToolsComponent, PingComponent, NgStyle, NzTooltipDirective, PlanAreaComponent, PullBarComponent, SidepanelComponent, NgProgressRef, NgProgressbar, TranslatePipe]
})
export class FightLineComponent implements OnInit, OnDestroy {
  fightId: string;
  fflogsCode: string = null;

  @ViewChild("sidepanel", { static: true })
  sidepanel: SidepanelComponent;
  @ViewChild("progressBar", { static: true, read: NgProgressRef })
  progressBar: NgProgressRef;
  @ViewChild("planArea", { static: true })
  planArea: PlanAreaComponent;
  @ViewChildren(PingComponent) pings: QueryList<PingComponent>;

  fightLineController: FightTimeLineController;
  subs: any[] = [];

  private idgen = new IdGenerator();
  toolsManager = new ToolsManager();
  private presenterManager: PresenterManager;
  jobs = this.gameService.jobRegistry.getJobs();
  private recentAfterChange = new RecentAfterChange(this.recent);
  private warningsTimer: ReturnType<typeof setTimeout> | undefined;
  private reloading = false;

  public constructor(
    private recent: RecentActivityService,
    @Inject(fightServiceToken) private fightService: IFightService,
    @Inject(Gameserviceprovider.gameServiceToken)
    public gameService: GameServiceInterface.IGameService,
    @Inject(authenticationServiceToken)
    public authenticationService: IAuthenticationService,
    @Inject("DispatcherPayloads")
    private dispatcher: DispatcherService<DispatcherPayloads>,
    private notification: ScreenNotificationsService,
    private visStorage: VisStorageService,
    private route: ActivatedRoute,
    private location: Location,
    private router: Router,
    private dialogService: DialogService,
    private settingsService: SettingsService,
    private storage: LocalStorageService,
    public fightHubService: FightHubService,
    public sync: FightSyncService,
    private translate: TranslateService
  ) {
    this.presenterManager = visStorage.presenter;
  }

  /**
   * Works the warnings out again a moment after the plan stops changing, so that a
   * burst of changes (a load, a drag, a paste) costs one pass.
   */
  private scheduleWarnings() {
    clearTimeout(this.warningsTimer);
    this.warningsTimer = setTimeout(() => {
      this.warningsTimer = undefined;
      // worked out once, for the warnings and the HP bars
      const results = calculateMitigationForAllAttacks(this.visStorage.holders);
      // the user's setting, read each time: Settings may have changed it
      const main = this.settingsService.load().main;
      const closeShare = closeCallShare(main?.closeCallPercent);
      const holders = this.visStorage.holders;
      holders.warnings = Warnings.collectWarnings(holders, results, closeShare, !!main?.showWasted);
      holders.health = planHealth(holders, results, holders.warnings);
      // the uses changed: the pull is compared with them again
      if (this.fightLineController.comparedPull) {
        this.fightLineController.comparePull();
      }
      this.fightLineController.closeCallShare = closeShare;
      this.fightLineController.phoneLayout = !!this.planArea?.compact;
      this.fightLineController.hpBarHint = this.translate.instant(marker("fightline.hpBar.hint"));
      this.fightLineController.setSurvival(results);
      this.sidepanel?.refresh();
    }, WARNINGS_DELAY_MS);
  }

  onAction(event: Action) {
    if (this.toolsManager.handleAction(event)) {
      return;
    }

    const actionName = "on" + event.name[0].toUpperCase() + event.name.slice(1);
    if (this[actionName]) {
      this[actionName](event.source, event.payload);
    }
  }

  isWarningsVisible() {
    // return true;
    return Boolean(this.visStorage.holders.warnings.length);
  }

  onSelected(source: EventSource, event) {
    this.setSidePanel(event.data);
  }

  showWarnings() {
    this.setSidePanel("warnings");
  }

  /** A click on an HP bar: not healed before its hit; with Ctrl, for everyone the hit reaches. */
  onHpBarClick(source: EventSource, event: { id: string; multi: boolean }) {
    this.fightLineController.clickHpBar(event.id, event.multi);
  }

  onClickGroup(source: EventSource, event) {
    if (source === "player") {
      this.planArea.clearSelection();
      this.setSidePanel(event);
    }
  }

  onClickEmpty(source: EventSource, event) {
    const downtimesAtTime = this.fightLineController.getDowntimesAtTime(
      event.time
    );
    if (
      downtimesAtTime.length > 0 &&
      (source === "boss" ||
        (source === "player" &&
          this.presenterManager.view.showDowntimesInPartyArea))
    ) {
      event.items = downtimesAtTime.map((d) => d.id);
      this.planArea.clearSelection();

      this.setSidePanel(event);
    } else {
      this.planArea.updateSelection(source, event);
    }
  }

  onDoubleClickEmpty(source: EventSource, event) {
    this.fightLineController.notifyDoubleClick(
      event.item,
      event.group,
      new Date(event.time)
    );
  }

  onDoubleClickItem(source: EventSource, event) {
    this.fightLineController.notifyDoubleClick(
      event.item,
      event.group,
      new Date(event.time)
    );
  }

  onDoubleClickGroup(source: EventSource, event) {
    if (source === "player") {
      if (!this.fightLineController.isJobGroup(event.group)) {
        this.fightLineController.toggleCompactViewAbility(event.group);
        this.presenterManager.save(this.fightId);
      } else {
        this.fightLineController.toggleJobCollapsed(event.group);
        this.presenterManager.save(this.fightId);
      }
      setTimeout(() => this.planArea.refresh());
    }
  }

  onGroupOrderSwap(source: EventSource, event) {
    if (source === "player") {
      const from = event.from;
      const to = event.to;
      const fromJob = this.visStorage.holders.jobs.get(from.id);
      if (fromJob) {
        const toJob = this.visStorage.holders.jobs.get(to.id);
        if (toJob) {
          const ind = fromJob.index;
          fromJob.index = toJob.index;
          toJob.index = ind;

          event.handler(true);
          const fromAbs = this.visStorage.holders.abilities.getByParentId(
            fromJob.id
          );
          fromAbs.forEach((ab) => {
            ab.applyData({});
          });
          const toAbs = this.visStorage.holders.abilities.getByParentId(
            toJob.id
          );
          toAbs.forEach((ab) => {
            ab.applyData({});
          });

          this.visStorage.holders.abilities.update([...fromAbs, ...toAbs]);
        }
      } else {
        const abFrom = this.visStorage.holders.abilities.get(from.id);
        const abTo = this.visStorage.holders.abilities.get(to.id);
        if (abTo && abFrom && abTo.job.id === abFrom.job.id) {
          const ind = abFrom.index;
          abFrom.index = abTo.index;
          abTo.index = ind;
          const jf = this.presenterManager.jobFilter(abTo.job.id);
          jf.abilityOrder ||= {};
          jf.abilityOrder[abTo.ability.name] =
            abTo.index - Math.trunc(abTo.index);
          jf.abilityOrder[abFrom.ability.name] =
            abFrom.index - Math.trunc(abFrom.index);
          this.presenterManager.save(this.fightId);
          event.handler(true);
        }
      }
    }
  }

  onTimeChanged(source: EventSource, event) {
    this.fightLineController.notifyTimeChanged(event.id, event.date);
    this.sidepanel.refresh();
  }

  onDelete(source: EventSource, event) {
    this.fightLineController.handleDelete(event);
  }

  onMove(source: EventSource, event) {
    this.fightLineController.notifyMove(event);
  }

  onKeyMove(source: EventSource, event) {
    this.fightLineController.moveSelection(event.delta, event.selection);
  }

  onVisibleFrameTemplate(source: EventSource, event) {
    if (source === "player") {
      const html = visibleFrameTemplate(
        this.idgen,
        this.visStorage.holders,
        this.settingsService.load().colors,
        this.visStorage.presenter.view.statusesAsRows,
        this.visStorage.presenter.view.colorfulDurations,
        event.item
      );
      event.handler(html);
    }
  }

  onCanMove(source: EventSource, event) {
    const canMove = this.fightLineController.canMove(
      event.item,
      event.selection
    );
    if (canMove && source === "boss") {
      this.fightLineController.moveBossAttack(event.item);
    }
    event.handler(canMove);
  }

  onItemTooltip(source: EventSource, event) {
    event.handler(this.fightLineController.tooltipOnItemUpdateTime(event.item));
  }

  onTable(template: string) {
    window.open(
      this.router.serializeUrl(
        this.router.createUrlTree(["/table", this.fightId || "dummy", template])
      ),
      "_blank"
    );
  }

  // private openStanceSelector(data: M.IContextMenuData[]): void {
  //   //    this.contextMenu.openStanceSelector(data);
  // }

  exportToTable() {}

  private setSidePanel(eventData) {
    this.sidepanel.setSidePanel(eventData);
  }

  updateFilter(source?: string): void {
    this.visStorage.holders.level = this.presenterManager.fightLevel;
    this.fightLineController.applyFilter(null, source);
    this.sidepanel.refresh();
    this.presenterManager.save(this.fightId);
  }

  updateView($data?: M.IView): void {
    this.fightLineController.applyView($data);
    this.presenterManager.save(this.fightId);
    this.sidepanel.refresh();
    setTimeout(() => this.planArea.refresh());
  }

  presetChanged(preset?: string): void {
    const path = this.location.path(false).split("?")[0];
    if (!preset) {
      // no preset is chosen any more: the plan keeps how it looks
      this.presenterManager.selectedPreset = undefined;
      this.presenterManager.save(this.fightId);
      this.location.replaceState(path);
      return;
    }
    this.fightLineController.loadPreset(preset, this.fightId);
    this.location.replaceState(path, "preset=" + encodeURIComponent(preset));
    this.sidepanel.refresh();
    setTimeout(() => this.planArea.refresh());
  }

  openBossAttackAddDialog(
    bossAbility: M.IBossAbility,
    callBack: (b: any) => void
  ): void {
    this.dialogService.openBossAttackAddDialog(
      bossAbility,
      { holders: this.visStorage.holders, presenter: this.presenterManager, sync: this.gameService.showImport },
      callBack
    );
  }

  /**
   * Auto-plan of the toolbar: the dialog plans on this plan and applies the result as one step
   * to undo, keeping its settings with the plan; the user's own presets go in their settings.
   */
  openAutoPlan(): void {
    const holders = this.visStorage.holders;
    this.dialogService.openAutoPlan({
      players: autoPlanPlayers(holders),
      jobs: autoPlanJobs(holders),
      selectedAttackIds: this.planArea.selectedOnBoss().filter((id) => !!holders.bossAttacks.get(id)),
      lastSecond: lastAttackSecond(holders),
      planData: holders.autoPlan,
      userPresets: normalizeUserPresets(this.settingsService.load().main?.autoPlanPresets),
      savePresets: (presets) => {
        const settings = this.settingsService.load();
        settings.main = { ...settings.main, autoPlanPresets: presets };
        this.settingsService.save(settings);
      },
      plan: async (run, preset) => {
        const result = autoPlan(holders, run);
        const added = this.fightLineController.applyAutoPlan(result, {
          settings: run.settings,
          excludedPlayers: run.excludedPlayers,
          ...(preset ? { preset } : {}),
        });
        this.planArea.refresh();
        this.sidepanel.refresh();
        return outcomeOf(holders, result, added);
      },
      undo: () => this.onUndo(),
      showAttack: (id) => this.planArea.selectBossAttacks([id]),
    });
  }

  /** "+ Attack" of the top bar: the attack dialog, then the new attack selected and in view. */
  newBossAttack(): void {
    this.fightLineController.newBossAttack(undefined, (id) =>
      // after the timeline has drawn the new item
      setTimeout(() => {
        this.planArea.selectBossAttacks([id]);
        this.sidepanel.setItems(this.fightLineController.getItems([id]));
      })
    );
  }

  /** What the menu of the top bar asks for. */
  /**
   * What the menu cannot do now: Copy link until the plan has the link it keeps. A new plan
   * gets another one when it is saved the first time, so the link of the draft would leave
   * the others behind.
   */
  get menuDisabled(): readonly MenuCommandId[] {
    return unavailableCommands({ linkReady: !!(this.fightId && this.fightLineController?.data.fight?.id) });
  }

  onMenu(command: MenuCommand): void {
    switch (command.id) {
      case "new":
        return this.onNew();
      case "load":
        return this.load();
      case "save":
        return this.saveFight();
      case "copyLink":
        confirmPrivateShare(this.fightLineController.fromPrivateReport, this.fightId, this.dialogService).then(ok => {
          if (ok) {
            copyPlanLink(planLink(location.origin, this.fightId), navigator.clipboard, this.notification, this.translate);
          }
        });
        return;
      case "export":
        return this.exportData();
      case "bossTemplates":
        return this.openBossTemplates();
      case "clearUses":
        clearAbilityUses(this.fightLineController, this.dialogService, this.notification, this.translate);
        return;
      case "tableView":
        return this.showAsTable();
      case "openTable":
        return this.onTable(command.template);
      case "fflogsImport":
        return this.importFromFFLogs();
      case "fflogsBossAttacks":
        return this.importBossAttacksFromFFLogs();
      case "comparePull":
        return this.comparePullFromFFLogs();
    }
  }

  load(): void {
    if (!this.authenticationService.authenticated) {
      // plans are saved to an account: the menu says so, and this is where to sign in
      this.dialogService.openLogin();
      return;
    }

    this.dialogService.openLoad();
  }

  importFromFFLogs(code: string = null): void {
    this.dialogService
      .openImportFromFFLogs(code || this.fflogsCode)
      .then((result) => {
        if (!result) {
          return;
        }
        this.router.navigateByUrl(
          "fflogs/" + result.reportId + "/" + result.fightId
        );
      });
  }

  importBossAttacksFromFFLogs(code: string = null): void {
    this.dialogService
      .openImportFromFFLogs(code || this.fflogsCode)
      .then((result) => {
        if (!result) {
          return;
        }
        this.replaceBossFFLogsData(result.reportId, parseInt(result.fightId));
      });
  }

  loadFFLogsData(code: string, enc: number) {
    const stop = (ref: { close: () => void }) => {
      this.progressBar.complete();
      ref.close();
    };

    this.dialogService.executeWithLoading(marker("system.loading"), (ref) => {
      this.progressBar.start();
      this.gameService.dataService
        .getEvents(code, enc, {}, (percentage) =>
          this.progressBar.set(percentage * 100)
        )
        .then((parser) => {
          this.fightService.newFight("").subscribe(
            (value) => {
              this.fightId = value.id;
              this.location.replaceState("/" + value.id);
              this.startSession(value.seq)
                .then(() => {
                  this.recent.register({
                    name: parser.fight.name,
                    boss: parser.fight.boss,
                    source: ActivitySource.FFLogs,
                    timestamp: new Date(),
                    url: "/" + value.id.toLowerCase(),
                    id: value.id.toLowerCase(),
                  });
                  const settings = this.settingsService.load();

                  try {
                    this.fightLineController.applyNewPlanDefaults();
                    this.presenterManager.setSettings(settings);
                    this.fightLineController.importFromFFLogs(
                      code + ":" + enc,
                      parser
                    );
                    this.describePlan();
                    this.planArea.setInitialWindow(
                      this.fightLineController.getLatestAbilityUsageTime(),
                      2
                    );
                    this.planArea.refresh();
                  } catch (error) {
                    this.notification.error(
                      "We are unable to load this fight. Dev team is already informed about this case"
                    );
                  }
                  stop(ref);
                })
                .catch(() => {
                  stop(ref);
                });
            },
            (error) => {
              console.log(error);
              stop(ref);
              this.notification.error("Unable to start");
            }
          );
        })
        .catch((error) => {
          console.error(error);
          this.notification.showUnableToImport();
          stop(ref);
        });
    });
  }

  /**
   * Compares the plan with a pull: the pull is read as the import reads it, but kept apart from
   * the plan. Not saved and not shared; another comparison, Close or a reload drops it.
   */
  comparePullFromFFLogs(code: string = null): void {
    this.dialogService.openImportFromFFLogs(code || this.fflogsCode).then((result) => {
      if (!result) {
        return;
      }
      const fight = parseInt(result.fightId);
      this.dialogService.executeWithLoading(marker("system.loading"), (ref) => {
        const stop = () => {
          this.progressBar.complete();
          ref.close();
        };
        this.progressBar.start();
        this.gameService.dataService
          .getEvents(result.reportId, fight, {}, (percentage) => this.progressBar.set(percentage * 100))
          .then((parser) => {
            const pull = readPull(parser, this.gameService.jobRegistry, this.settingsService.load(), result.reportId, fight);
            this.openPullComparison(pull);
            stop();
          })
          .catch((error) => {
            console.error(error);
            this.notification.showUnableToImport();
            stop();
          });
      });
    });
  }

  /** The on-time window of the comparison, in seconds: the user's, kept in the settings. */
  pullWindowSeconds = DEFAULT_ON_TIME_SECONDS;

  private openPullComparison(pull: PullData): void {
    this.pullWindowSeconds = onTimeWindowMs(this.settingsService.load().main?.pullOnTimeSeconds) / 1000;
    // the marks show at once; the view the plan keeps is not changed
    this.presenterManager.setViewForTab("pullComparison", true);
    this.setPullComparison(pull);
  }

  private setPullComparison(pull: PullData | undefined): void {
    this.fightLineController.setPullComparison(
      pull && {
        pull,
        onTimeMs: this.pullWindowSeconds * 1000,
        translate: (key, params) => this.translate.instant(key, params),
      }
    );
  }

  /** The bar's window changed: kept for next time, and the comparison worked out again. */
  setPullWindow(seconds: number): void {
    const s = this.settingsService.load();
    s.main = { ...s.main, pullOnTimeSeconds: seconds };
    this.settingsService.save(s);
    this.pullWindowSeconds = seconds;
    this.setPullComparison(this.fightLineController.comparedPull);
  }

  closePullComparison(): void {
    this.setPullComparison(undefined);
    this.presenterManager.endViewForTab("pullComparison");
  }

  /** Opens the comparison as a table in a tab of its own, which reads the pull again from its link. */
  openPullTable(): void {
    const pull = this.fightLineController.comparedPull;
    if (!pull || !this.fightId) {
      return;
    }
    window.open(
      this.router.serializeUrl(
        this.router.createUrlTree(["/table", this.fightId, "pullComparison"], {
          queryParams: { pull: pullParam(pull) },
        })
      ),
      "_blank"
    );
  }

  /** The names of the plan's jobs the pull has no player for. */
  get pullUnmatchedJobs(): string[] {
    return (this.fightLineController?.pullResult?.unmatchedJobs ?? []).map((id) => {
      const job = this.visStorage.holders.jobs.get(id);
      return job ? job.actorName || job.translated : id;
    });
  }

  /** A click on a mark of the comparison selects the planned use it is for. */
  onPullMarkClick(source: EventSource, event: { usageId: string }) {
    if (this.visStorage.holders.itemUsages.get(event.usageId)) {
      this.dispatcher.dispatch("abilityClick", event.usageId);
    }
  }

  replaceBossFFLogsData(code: string, enc: number) {
    importBossAttacks(this.importHost, code, enc);
  }

  /** What taking the boss's attacks from a report or a template needs of this page. */
  private get importHost(): BossTemplatesHost {
    return {
      controller: () => this.fightLineController,
      gameService: this.gameService,
      dialogService: this.dialogService,
      notification: this.notification,
      progress: this.progressBar,
      done: () => this.planArea.refresh(),
      idgen: this.idgen,
      fightService: this.fightService,
      translate: this.translate,
      username: () => this.authenticationService.username,
    };
  }

  onNew() {
    this.router.navigateByUrl("/new");
  }

  saveFight(): void {
    if (!this.authenticationService.authenticated) {
      // plans are saved to an account: the menu says so, and this is where to sign in
      this.dialogService.openLogin();
      return;
    }

    const session = this.sync.session;
    this.dialogService
      .openSaveFight(
        () => this.serializeForSave(),
        // The save tells which commands are in it. For that every change made here
        // needs its place among those of the others, which the server gives. The page
        // stays as it is taken for saving until the dialog is closed.
        () => prepareSave(session),
        this.authenticationService.username
      )
      .then((result) => {
        if (result !== null && result !== undefined) {
          this.recentAfterChange.cancel();
          this.recent.register({
            name: result.name,
            url: "/" + result.id.toLowerCase(),
            source: ActivitySource.Timeline,
            id: result.id.toLowerCase(),
          });
          this.fightLineController.updateFight(result);
          this.location.replaceState(`/${result.id}`);
          this.switchToFight(result.id);
          this.describePlan();
          this.notification.showFightSaved();
        }
      })
      .catch((reason) => {
        console.log(reason);
        this.notification.showFightNotSaved();
      })
      // still the fight of the page: what others did meanwhile is executed now
      .finally(() => session?.release());
  }

  addJob(jobName: string, actorName?: string): void {
    this.fightLineController.addJob(null, jobName, actorName, null, false);
  }

  /** Adds members of a saved party, with their names and stats, as one step to undo. */
  addPartyMembers(jobs: JobToAdd[]): void {
    this.fightLineController.addJobs(jobs);
  }

  /** Puts a saved party in place of the plan's, as one step to undo. */
  replaceParty(jobs: JobToAdd[]): void {
    this.fightLineController.replaceParty(jobs);
    this.setSidePanel(null);
  }

  /** Removes the jobs of a party member clicked again in Add Job, as one step to undo. */
  removeJobs(ids: string[]): void {
    this.fightLineController.removeJobs(ids);
    this.setSidePanel(null);
  }

  showHelp(): Promise<void> {
    const promise = new Promise<void>((resolve) => {
      this.dialogService.openHelp().then(() => {
        this.storage.setString("help_shown", "yes");
        resolve();
      });
    });

    return promise;
  }

  openSettings(section?: SettingsSectionId): void {
    this.dialogService.openSettings(section);
  }

  /**
   * The first save of a new fight is stored under a new id. Keep working under it:
   * otherwise later edits are still logged for the draft the page started with
   * and are missing when the saved fight is opened again.
   */
  private switchToFight(id: string): void {
    const previous = this.fightId;
    if (!id || (previous && previous.toLowerCase() === id.toLowerCase())) {
      return;
    }
    // The commands of the saved fight all get an id above those known here now.
    // What is still to be sent for the fight left behind is sent before it is let go.
    const seq = this.sync.session ? this.sync.session.watermark : 0;
    this.fightId = id;
    this.presenterManager.save(this.fightId);
    this.startSession(seq);
  }

  /**
   * The fight as it is saved, with the place it has among its commands: loading it
   * executes the commands stored after that place on top of it.
   */
  private serializeForSave(): M.IFight {
    return serializeForSave(this.fightLineController, this.sync.session);
  }

  // Undo and redo are for what was done on this page. The others get what they
  // changed, through commandExecuted like any other change.
  onUndo(): void {
    this.fightLineController.undo();
    this.planArea.refresh();
    this.sidepanel.refresh();
  }

  onRedo(): void {
    this.fightLineController.redo();
    this.planArea.refresh();
    this.sidepanel.refresh();
  }

  private startNew() {
    this.dialogService.executeWithLoading(marker("system.starting"), (ref) => {
      this.presenterManager.reset();

      const settings = this.settingsService.load();
      this.presenterManager.setSettings(settings);

      this.fightService.newFight("").subscribe(
        (value) => {
          this.fightId = value.id;
          this.location.replaceState("/" + value.id);
          this.recentAfterChange.wait({
            name: "New",
            url: "/" + value.id.toLowerCase(),
            source: ActivitySource.Timeline,
            id: value.id.toLowerCase(),
          });
          this.startSession(value.seq)
            .then(() => this.fightLineController.applyNewPlanDefaults())
            .finally(() => {
              ref.close();
            });
        },
        (error) => {
          console.log(error);
          this.notification.error(
            "We are unable to connect to server. Your actions will not be stored."
          );
          ref.close();
        }
      );
    });
  }

  private loadFight(id: string, preset?: string) {
    this.dialogService.executeWithLoading(marker("system.loading"), (ref) => {
      this.presenterManager.reset();
      this.fightId = id;
      this.fightService.getFight(id).subscribe(
        (fight: M.IFight) => {
          if (fight) {
            const settings = this.settingsService.load();
            this.presenterManager.setSettings(settings);

            const loadedData =
              fight.data &&
              (JSON.parse(
                fight.data
              ) as SerializeController.IFightSerializeData);
            if (loadedData.filter) {
              this.presenterManager.filter = loadedData.filter;
            }
            if (loadedData.view) {
              // a plan saved before an option existed opens with the option at its default
              this.presenterManager.view = { ...M.defaultView(), ...loadedData.view };
            }
            if (loadedData.level) {
              this.presenterManager.fightLevel = loadedData.level;
            }

            // what was changed on this device since the save takes over
            this.presenterManager.load(fight.id);

            // Follow the fight before its commands are read: what others do from here on
            // is pushed and kept until the fight is loaded, nothing falls in between.
            const session = this.follow();

            // The saved data tells the last command that is in it. Fights saved by
            // older versions do not: for them it is the commands stored after the save.
            const seq: number =
              loadedData && typeof loadedData.seq === "number"
                ? loadedData.seq
                : undefined;
            const stored =
              seq !== undefined
                ? this.fightService.getCommandsAfter(this.fightId, seq)
                : this.fightService.getCommandsSince(
                    this.fightId,
                    new Date(fight.dateModified).valueOf()
                  );

            stored.subscribe({
              next: (page) => {
                const loaded = this.sync.startLoaded(
                  session,
                  Math.max((page && page.lastId) || 0, seq || 0),
                  () => {
                    // jobs get the abilities and traits of a level when
                    // they are added: set the level of the fight first
                    this.visStorage.holders.level =
                      this.presenterManager.fightLevel;
                    this.gameService.jobRegistry.setLevel(
                      this.presenterManager.fightLevel
                    );
                    this.fightLineController.loadFight(
                      fight,
                      loadedData,
                      session.prepareReplay(
                        (page && page.items) || [],
                        (loadedData && loadedData.own) || undefined,
                        (loadedData && loadedData.sessions) || undefined
                      )
                    );
                    if (preset) {
                      console.log("loading preset");
                      this.fightLineController.loadPreset(preset);
                    }
                  }
                );
                if (!loaded) {
                  // not followed: what is done on the page would change the fight of the others
                  this.notification.error(
                    "We are unable to load this fight. Dev team is already informed about this case"
                  );
                  this.planArea.refresh();
                  ref.close();
                  return;
                }
                const entry = {
                  id: fight.id,
                  name: fight.name,
                  // a plan imported from FFLogs is listed as one
                  source: this.fightLineController.data.importedFrom
                    ? ActivitySource.FFLogs
                    : ActivitySource.Timeline,
                  url: "/" + fight.id.toLowerCase(),
                };
                // never saved and never changed: listed once it is
                if (fight.data || (page && page.items && page.items.length)) {
                  this.recent.register(entry);
                  this.describePlan();
                } else {
                  this.recentAfterChange.wait(entry);
                }
                // after the fight is loaded: the window ends at its last boss attack
                this.planArea.setInitialWindow(
                  this.fightLineController.getLatestBossAttackTime(),
                  2
                );
                this.planArea.refresh();
                ref.close();
              },
              error: (error) => {
                console.log(error);
                this.sync.close();
                this.notification.error("Unable to load data");
                ref.close();
              },
            });
          } else {
            ref.close();
          }
        },
        () => {
          this.notification.showUnableToLoadFight(() => {});
          ref.close();
        }
      );
    });
  }

  private onStart(r: ActivatedRouteSnapshot): void {
    this.fflogsCode = null;
    const id = r.params.fightId;
    if (id) {
      if (id.indexOf("dummy") === 0) {
        this.loadFight("", r.queryParamMap.get("preset"));
      } else if (id === "new") {
        this.startNew();
      } else {
        this.loadFight(id, r.queryParamMap.get("preset"));
      }
    } else {
      const boss = r.params.boss;
      if (boss) {
        this.loadBoss(boss);
      } else {
        const code = r.params.code;
        if (code) {
          this.fflogsCode = code;
          const enc = r.params.fight;
          if (enc) {
            this.loadFFLogsData(code, +enc);
          } else {
            this.importFromFFLogs(code);
          }
        }
      }
    }
  }

  loadBoss(bossId: string) {
    this.dialogService.executeWithLoading(marker("system.loading"), (ref) => {
      const func = (fraction: M.IFraction, bossData: M.IBoss) => {
        this.fightService.newFight(fraction ? fraction.name : "").subscribe(
          (value) => {
            this.fightId = value.id;
            this.location.replaceState("/" + value.id);
            this.startSession(value.seq)
              .then(() => {
                const settings = this.settingsService.load();

                this.presenterManager.setSettings(settings);

                this.fightLineController.fraction = fraction;
                this.fightLineController.applyNewPlanDefaults();
                this.fightLineController.applyView(settings.main.defaultView);
                this.fightLineController.applyFilter(
                  settings.main.defaultFilter
                );

                this.fightLineController.loadBoss(bossData);
                this.planArea.setInitialWindow(
                  this.fightLineController.getLatestBossAttackTime(),
                  2
                );
                this.planArea.refresh();
                ref.close();
              })
              .catch((error) => {
                console.log(error);
                this.notification.error("Unable to start");
                ref.close();
              });
          },
          (error) => {
            console.log(error);
            this.notification.error("Unable to start fight");
            ref.close();
          }
        );
      };

      this.fightService.getBoss(bossId).subscribe(
        (data) => {
          func(null, data);
        },
        (error) => {
          console.log(error);
          this.notification.error("Unable to start");
          ref.close();
        }
      );
    });
  }

  /** A change made on this page: it is stored and the others who follow the fight get it. */
  onCommand(op: ILocalOp) {
    this.sync.submit(op);
    this.sidepanel.refresh();
  }

  ngOnInit(): void {
    this.visStorage.clear();
    applyAttackColors(this.settingsService.load().colors);
    // the registry is shared between pages: start from the level a new presenter state has
    this.gameService.jobRegistry.setLevel(100);
    this.fightLineController = new FightTimeLineController(
      this.idgen,
      this.visStorage.holders,
      {
        openBossAttackAddDialog: this.openBossAttackAddDialog.bind(this),
      },
      this.gameService,
      this.settingsService,
      this.presenterManager
    );

    this.router.routeReuseStrategy.shouldReuseRoute = () => false;
    this.router.onSameUrlNavigation = "reload";
    this.fightLineController.downtimeChanged.subscribe(() => {
      this.toolsManager.refresh();
    });
    this.fightLineController.commandExecuted.subscribe((op: ILocalOp) => {
      this.onCommand(op);
    });
    this.fightLineController.planChanged.subscribe(() => this.scheduleWarnings());
    // the texts the timeline draws (the mitigation curve's), in the language of the moment
    this.fightLineController.translateText = (key, params) => this.translate.instant(key, params);

    this.subscribeToDispatcher(this.dispatcher);

    this.toolsManager.register(
      new DowntimeTool(this.planArea, this.fightLineController)
    );
    this.toolsManager.register(new CopyPasteTool(this.fightLineController));

    setTimeout(() => {
      this.onStart(this.route.snapshot);
    });
  }

  /**
   * Starts following a fight that is as it is on this page: a new one, or the one a save
   * made of it.
   * @param seq the commands of the fight all have an id above this one
   */
  startSession(seq?: number): Promise<void> {
    this.follow().start(seq || 0);
    return Promise.resolve();
  }

  /**
   * Starts following the fight of this page: its changes are stored and go to the others,
   * theirs come here. The connection to the others is made, and made again when it is
   * lost, without the page waiting for it: the fight can be worked on meanwhile.
   * `start` of the session it gives tells that the fight is loaded.
   */
  private follow(): FightSyncSession {
    const settings = this.settingsService.load();
    const name =
      settings.teamwork.displayName ||
      this.authenticationService.username ||
      "Anonymous";

    return this.sync.open(this.fightId, name, {
      applyRemote: (data) => this.fightLineController.applyRemote(data),
      changed: () => this.planArea.refresh(),
      active: (user) => this.ping(user, false),
      reload: (reason) => this.reloadFight(reason),
      stored: () => {
        this.recentAfterChange.stored();
        this.describePlan();
      },
      userConnected: (user) => this.notification.showUserConnected(user),
      userDisconnected: (user) => this.notification.showUserDisconnected(user),
    });
  }

  stopSession() {
    this.sync.close();
  }

  /** The plan was loaded here and its entry told what it holds. */
  private described = false;

  /** What the plan holds goes with its recent entry, for the home page. */
  private describePlan(): void {
    if (this.fightId && this.fightLineController) {
      this.described = true;
      this.recent.describe(this.fightId, this.fightLineController.summary());
    }
  }

  /**
   * The fight on this page cannot be kept the same as it is for the others. The server
   * has every change in the order they count in: load the fight from there.
   */
  private reloadFight(reason: SyncFailure): void {
    if (this.reloading) {
      return;
    }
    this.reloading = true;
    console.warn("The fight is loaded again: " + reason);

    if (!this.sync.mayReload()) {
      this.notification.error(
        "This page cannot keep up with the changes to the fight. Reload it to go on."
      );
      return;
    }

    this.notification.warn(
      reason === "rejected"
        ? "The server does not take changes to this fight. Loading it again."
        : "This page is out of step with the fight. Loading it again."
    );
    // nothing done on the page from now on is kept: it is not to be changed any more
    this.dialogService.executeWithLoading(marker("system.loading"), () => {});
    // what was done here goes to the server first
    this.sync.reloadWhenStored(
      reason,
      () => window.location.reload(),
      (pending) =>
        this.notification.warn(
          this.translate.instant(marker("sync.reloadWaits"), { count: pending }),
          0
        )
    );
  }

  ping(id: string, owner: boolean): void {
    const pingComponent = this.pings.find(
      (it) => it.id === id || (owner && it.owner === owner)
    );
    if (pingComponent) {
      pingComponent.ping();
    }
  }

  @HostListener("window:beforeunload", ["$event"])
  beforeUnloadHandler(event: any) {
    //    if (this.hasChanges && Environment.environment.showDialogOnUnload) {
    //      event.returnValue = "You have unsaved changes. Are you sure you want to leave?";
    //      return event.returnValue;
    //    }
    return null;
  }

  @HostListener("window:unload", ["$event"])
  unloadHandler(event: any) {
    this.stopSession();
  }

  get hasChanges(): boolean {
    return this.fightLineController.hasChanges;
  }

  ngOnDestroy(): void {
    // what others changed meanwhile, too; not for a plan that did not load
    if (this.described) {
      this.describePlan();
    }
    this.subs.forEach((s) => s.unsubscribe());
    clearTimeout(this.warningsTimer);
    this.stopSession();
    this.dispatcher.destroy();
  }

  showAsTable() {
    this.dialogService.openTable().then((template) => {
      if (template) {
        this.onTable(template);
      }
    });
  }

  openBossTemplates() {
    const boss = this.fightLineController.data.boss;
    this.dialogService.openBossTemplates(true, boss);
  }

  attachPreset(data: { name: string; preset: M.IPresetTemplate }) {
    this.fightLineController.attachPreset(data.name, data.preset);
  }

  /** Downloads the plan as a JSON file that has the name of the plan. */
  exportData(): void {
    exportPlan(this.fightLineController);
  }

  private subscribeToDispatcher(
    dispatcher: DispatcherService<DispatcherPayloads>
  ) {
    dispatcher.on("openTable").subscribe((template) => this.onTable(template));

    dispatcher.on("similarClick").subscribe((value) => {
      this.planArea.selectBossAttacks([value]);
      this.sidepanel.setItems(this.fightLineController.getItems([value]));
    });

    dispatcher.on("similarAllClick").subscribe((value) => {
      this.planArea.selectBossAttacks(value);
      this.sidepanel.setItems(this.fightLineController.getItems(value));
    });

    dispatcher.on("abilityClick").subscribe((value) => {
      this.planArea.selectAbilities([value]);
      this.sidepanel.setItems(this.fightLineController.getItems([value]));
    });

    dispatcher.on("attacksSetColor").subscribe(({ ids, color }) => {
      this.fightLineController.combineAndExecute(
        ids
          .filter((id) => this.visStorage.holders.bossAttacks.get(id))
          .map((id) => {
            const { color: _, ...attack } = this.visStorage.holders.bossAttacks.get(id).attack;
            // the attack is replaced: merged into it, no colour could take its colour away
            return new ChangeBossAttackCommand(
              id,
              color ? { ...attack, color } : attack,
              false,
              true
            );
          })
      );
    });

    dispatcher.on("changeJobStats").subscribe((value) => {
      this.fightLineController.setJobStats(value.id, value.data);
    });

    dispatcher.on("editJobStats").subscribe((id) => {
      const job = this.visStorage.holders.jobs.get(id);
      if (!job) {
        return;
      }
      const level = this.visStorage.holders.level || 100;
      this.dialogService
        .openCharacterDialog({
          stats: { ...job.stats },
          defaults: defaultStats(job.job),
          job: {
            icon: job.job.icon,
            title: job.actorName || job.fullName,
            subtitle: job.actorName ? job.fullName : undefined,
            role: job.job.role,
          },
          level,
          estimate: (stats) => baseHeal(job, stats, level),
          party: partyChoices(loadParties(this.storage), job.job.name, job.actorName),
        })
        .then((result) => {
          if (!result) {
            return;
          }
          if (result.changed) {
            this.fightLineController.setJobStats(id, result.stats);
          }
          if (result.saveTo) {
            const parties = updateMember(loadParties(this.storage), result.saveTo, (m) =>
              setMemberJob(m, job.job.name, result.stats, "manual"));
            saveParties(this.storage, parties);
          }
        });
    });

    dispatcher.on("toggleAttackPin").subscribe((value) => {
      this.fightLineController.toggleBossAttackPin(value);
    });

    dispatcher.on("setAttackHit").subscribe((value) => {
      this.fightLineController.setAttackHit(value.attackId, value.hit);
    });

    dispatcher.on("setNotHealed").subscribe((value) => {
      this.fightLineController.setNotHealed(value.attackId, [value.jobId], value.notHealed);
    });

    dispatcher.on("updateSettings").subscribe(() => {
      this.fightLineController.colorSettings =
        this.settingsService.load().colors;
      applyAttackColors(this.fightLineController.colorSettings);
      this.planArea.refresh();
      // the close-call setting changes the warnings and the HP bars
      this.scheduleWarnings();
    });

    dispatcher.on("removeJob").subscribe((value) => {
      this.fightLineController.removeJob(value);
      this.setSidePanel(null);
    });

    dispatcher.on("attackCopy").subscribe((value) => {
      this.fightLineController.copy(value);
      this.toolsManager.setActive("Copy & Paste");
    });

    dispatcher.on("attackEdit").subscribe((value) => {
      this.fightLineController.updateBossAttack(value);
    });

    dispatcher.on("updateFilter").subscribe((value) => {
      this.updateFilter();
    });

    dispatcher.on("updateView").subscribe((value) => {
      this.updateView();
    });

    // dispatcher.on("SidePanel Ability Settings").subscribe(value => {
    //   this.fightLineController.editAbility(value.id);
    // });

    dispatcher.on("abilitySaveSettings").subscribe((value) => {
      this.fightLineController.updateAbilitySettings(value.id, value.settings);
    });

    dispatcher.on("hideJobAbility").subscribe((value) => {
      this.fightLineController.hideAbility(value);
      this.setSidePanel(null);
      this.presenterManager.save(this.fightId);
    });

    dispatcher.on("clearJobAbility").subscribe((value) => {
      this.fightLineController.clearAbility(value);
      this.setSidePanel(null);
    });

    dispatcher.on("fillJobAbility").subscribe((value) => {
      this.fightLineController.combineAndExecute(
        this.fightLineController.fillAbility(value)
      );
    });

    dispatcher.on("fillJob").subscribe((value) => {
      this.fightLineController.combineAndExecute(
        this.fightLineController.fillJob(value)
      );
    });

    dispatcher.on("jobAbilityRestoreAll").subscribe((value) => {
      const hidden = [...this.presenterManager.jobFilter(value).abilityHidden];
      hidden?.forEach((h) => {
        const ab = this.visStorage.holders.abilities.getByParentAndAbility(
          value,
          h
        );
        this.fightLineController.showAbility(ab.id);
      });
      this.presenterManager.save(this.fightId);
    });

    dispatcher.on("jobAbilityRestore").subscribe((value) => {
      this.fightLineController.showAbility(value);
      this.presenterManager.save(this.fightId);
    });

    dispatcher.on("toggleJobCompactView").subscribe((value) => {
      this.fightLineController.toggleJobCompactView(value);
      this.fightLineController.applyFilter();
      this.presenterManager.save(this.fightId);
    });

    dispatcher.on("availAbilityClick").subscribe(({ abilityMap, attackId, target }) => {
      const attack = this.visStorage.holders.bossAttacks.get(attackId);
      const at = getTimeGoodAbilityToUse(
        this.visStorage.holders,
        abilityMap,
        attack
      );

      this.fightLineController.addClassAbility(null, abilityMap, at, false, targetSettings(target));
    });

    dispatcher.on("toggleJobAbilityCompactView").subscribe((value) => {
      this.fightLineController.toggleCompactViewAbility(value);
      // this.fightLineController.applyFilter();
      this.presenterManager.save(this.fightId);
    });

    dispatcher.on("downTimeColor").subscribe((value) => {
      this.fightLineController.setDownTimeColor(value.id, value.color);
    });

    dispatcher.on("downtimeComment").subscribe((value) => {
      this.fightLineController.setDownTimeComment(value.id, value.comment);
    });

    dispatcher.on("abilitiesRemove").subscribe((value) => {
      this.fightLineController.handleDelete(value);
    });

    dispatcher.on("attacksRemove").subscribe((value) => {
      this.fightLineController.handleDelete(value);
    });

    dispatcher.on("downtimeRemove").subscribe((value) => {
      this.fightLineController.removeDownTime(value);
      this.setSidePanel(null);
    });

    dispatcher.on("selectDowntimes").subscribe((value) => {
      this.setSidePanel({
        items: [value],
      });
    });

    handleBossTemplates(dispatcher, this.importHost);
  }
}
