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
import { JobToAdd } from "../../core/Parties";
import { NgProgressRef, NgProgressbar } from "ngx-progressbar";
import { SidepanelComponent } from "../../components/sidepanel/sidepanel.component";
import { PlanAreaComponent, Action } from "./planArea/planArea.component";
import {
  ToolsManager,
  CopyPasteTool,
  DowntimeTool,
  StampTool,
} from "../../core/ToolsManager";
import { PresenterManager } from "../../core/PresentationManager";

import { IdGenerator } from "../../core/Generators";
import { ILocalOp } from "../../core/UndoRedo";
import * as Gameserviceprovider from "../../services/game.service-provider";
import * as GameServiceInterface from "../../services/game.service-interface";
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
import { AttackPaletteService } from "src/services/AttackPaletteService";
import { PlanNotesService } from "src/services/PlanNotesService";
import { KnownSequence, Stampable } from "src/core/AttackSequences";
import { AttackStripComponent } from "src/components/attackPalette/attackStrip.component";
import { NotesButtonComponent } from "src/components/planNotes/notesButton.component";
import { ViewOnlyTagComponent } from "src/components/viewOnlyTag/viewOnlyTag.component";
import { PublishedPlan } from "src/core/Gallery";
import { FightSyncService } from "src/services/FightSyncService";
import { calculateMitigationForAllAttacks } from "src/core/Defensives/functions";
import { checkpointsOf, planClock } from "src/core/Checkpoints";
import { closeCallShare } from "src/core/Survival/CloseCalls";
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
  openAutoPlan as openAutoPlanDialog,
  planLink,
  prepareSave,
  serializeForSave,
  bossRefOf,
  openAttackCatalogs,
} from "./planCommands";
import { changeJob } from "./planChangeJob";
import { bindPlanEvents } from "./planEvents";
import { PlanSync } from "./planSync";
import { PlanAccess } from "./planAccess";
import { openGallery, openPublish } from "./planPublish";
import { PublishedBarComponent } from "./publishedBar/publishedBar.component";
import { PlanAreaActions, takenOnViewOnly } from "./planAreaActions";
import { PullPanel } from "./planPull";
import { VersionPanel } from "./planVersions";
import { PlanLoading, planRoute } from "./planLoading";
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
import { NzNotificationService } from "ng-zorro-antd/notification";
import { Warnings } from "../../core/Warnings";
import { planHealth } from "../../core/Survival/PlanHealth";
import { PullBarComponent } from "./pullBar/pullBar.component";
import { ReportStatsBarComponent } from "./reportStatsBar/reportStatsBar.component";
import { VersionBarComponent } from "./versionBar/versionBar.component";
import { cheatSheetUrl } from "../tableview/tableview.model";

/** How long the plan has to stay as it is before its warnings are worked out again. */
const WARNINGS_DELAY_MS = 400;

@Component({
    selector: "fightline",
    templateUrl: "./fightline.component.html",
    styleUrls: ["./fightline.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ToolbarComponent, AddJobComponent, MenuComponent, NzSpaceCompactComponent, NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, ɵNzTransitionPatchDirective, NzIconDirective, FilterComponent, ViewComponent, CalculationComponent, ToolsComponent, PingComponent, NgStyle, NzTooltipDirective, PlanAreaComponent, PullBarComponent, ReportStatsBarComponent, VersionBarComponent, SidepanelComponent, AttackStripComponent, NotesButtonComponent, ViewOnlyTagComponent, PublishedBarComponent, NgProgressRef, NgProgressbar, TranslatePipe]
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
  /** Following the plan with the others. */
  private planSync = new PlanSync({
    sync: this.sync,
    settingsService: this.settingsService,
    notification: this.notification,
    dialogService: this.dialogService,
    translate: this.translate,
    recent: this.recent,
    recentAfterChange: this.recentAfterChange,
    username: () => this.authenticationService.username,
    fightId: () => this.fightId,
    controller: () => this.fightLineController,
    changed: () => {
      this.planArea.refresh();
      if (this.sidepanel.content === "notes") {
        // the notes shown are read as they are now
        this.sidepanel.refresh();
      }
    },
    accessChanged: () => this.planAccess.read(),
    ping: (user) => this.ping(user, false),
    reloadPage: () => window.location.reload(),
  });
  /** Who can change the plan: for the user it may be view-only. */
  planAccess = new PlanAccess({
    controller: () => this.fightLineController,
    fightId: () => this.fightId,
    fightService: this.fightService,
    notification: this.notification,
    dialogService: this.dialogService,
    translate: this.translate,
    username: () => (this.authenticationService.authenticated ? this.authenticationService.username : null),
    authenticatedChanged: this.authenticationService.authenticatedChanged,
    switched: (viewOnly) => {
      if (viewOnly) {
        // no tool stays on, and no attack armed, for a plan that is not changed any more
        this.toolsManager.setActive(null);
      } else {
        // the empty page of a link without a plan was saved as a plan
        this.closeNotFound();
      }
    },
    link: () => (this.linkReady ? planLink(window.location.origin, this.fightId) : ""),
    copyLink: () => this.copyLink(),
  });
  /** What the page does with what the user does on the timeline. */
  private areaActions = new PlanAreaActions({
    controller: () => this.fightLineController,
    holders: this.visStorage.holders,
    presenter: this.visStorage.presenter,
    idgen: this.idgen,
    planArea: {
      clearSelection: () => this.planArea.clearSelection(),
      updateSelection: (source, event) => this.planArea.updateSelection(source, event),
      refresh: () => this.planArea.refresh(),
    },
    colors: () => this.settingsService.load().colors,
    canChange: () => this.canChange,
    setSidePanel: (data) => this.setSidePanel(data),
    refreshSidePanel: () => this.sidepanel.refresh(),
    savePresenter: () => this.presenterManager.save(this.fightId),
    selectUse: (id) => this.dispatcher.dispatch("abilityClick", id),
    undo: () => this.onUndo(),
    redo: () => this.onRedo(),
  });
  /** Starts the plan the address asks for. */
  private loading = new PlanLoading({
    controller: () => this.fightLineController,
    holders: this.visStorage.holders,
    presenter: this.visStorage.presenter,
    gameService: this.gameService,
    fightService: this.fightService,
    settingsService: this.settingsService,
    dialogService: this.dialogService,
    notification: this.notification,
    recent: this.recent,
    recentAfterChange: this.recentAfterChange,
    sync: this.sync,
    planSync: this.planSync,
    progress: {
      start: () => this.progressBar.start(),
      set: (n) => this.progressBar.set(n),
      complete: () => this.progressBar.complete(),
    },
    fightId: () => this.fightId,
    setFightId: (id) => (this.fightId = id),
    replaceUrl: (path) => this.location.replaceState(path),
    loaded: (fight) => {
      this.planAccess.fromFight(fight);
      this.showNotesOnce();
    },
    notFound: () => this.showNotFound(),
    showPlan: (end) => {
      this.planArea.setInitialWindow(end, 2);
      this.planArea.refresh();
    },
    refreshPlan: () => this.planArea.refresh(),
    pickFFLogsFight: (code) => this.importFromFFLogs(code),
  });
  /** The plan compared with a pull, or with the pulls of a report, in the bar under the timeline. */
  pullPanel = new PullPanel({
    controller: () => this.fightLineController,
    holders: this.visStorage.holders,
    presenter: this.visStorage.presenter,
    settingsService: this.settingsService,
    gameService: this.gameService,
    dialogService: this.dialogService,
    notification: this.notification,
    translate: this.translate,
    progress: {
      start: () => this.progressBar.start(),
      set: (n) => this.progressBar.set(n),
      complete: () => this.progressBar.complete(),
    },
    fflogsCode: () => this.fflogsCode,
    fightId: () => this.fightId,
    openTable: (fightId, pull) =>
      window.open(
        this.router.serializeUrl(this.router.createUrlTree(["/table", fightId, "pullComparison"], { queryParams: { pull } })),
        "_blank"
      ),
    openStatsTable: (fightId, params) =>
      window.open(
        this.router.serializeUrl(this.router.createUrlTree(["/table", fightId, "reportStats"], { queryParams: params })),
        "_blank"
      ),
    closeVersionComparison: () => {
      if (this.fightLineController?.overlays.comparedVersion) {
        this.versionPanel.close();
      }
    },
  });
  /** The named versions of the plan, and a version compared with the plan in the bar under the timeline. */
  versionPanel = new VersionPanel({
    controller: () => this.fightLineController,
    presenter: this.visStorage.presenter,
    fightService: this.fightService,
    dialogService: this.dialogService,
    notification: this.notification,
    translate: this.translate,
    username: () => (this.authenticationService.authenticated ? this.authenticationService.username : null),
    fightId: () => this.fightId,
    drawsMarks: true,
    openTable: (fightId, params) =>
      window.open(
        this.router.serializeUrl(this.router.createUrlTree(["/table", fightId, "versionDiff"], { queryParams: params })),
        "_blank"
      ),
    closeOtherComparisons: () => {
      if (this.fightLineController?.overlays.comparedPull) {
        this.pullPanel.close();
      }
      if (this.fightLineController?.overlays.statsReport) {
        this.pullPanel.closeStats();
      }
    },
    restored: (level) => {
      if (level !== undefined && level !== this.presenterManager.fightLevel) {
        // as the level control does: the default stats and the formulas are those of the level
        this.presenterManager.setFightLevel(level);
        this.updateFilter("level");
      }
      this.planArea.refresh();
      this.sidepanel.refresh();
    },
  });
  private warningsTimer: ReturnType<typeof setTimeout> | undefined;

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
    private translate: TranslateService,
    private palette: AttackPaletteService,
    private notices: NzNotificationService,
    private notes: PlanNotesService
  ) {
    this.presenterManager = visStorage.presenter;
    this.palette.boss = () => bossRefOf(this.fightLineController?.data.boss);
    this.notes.planId = () => this.fightId || "";
    this.notes.canChange = () => this.canChange;
  }

  /**
   * Whether the attack palette is open: Tools → Attack palette shows it, its close button
   * hides it. Like the other tools it is for the visit: a plan opens without it.
   */
  private paletteOpen = false;

  /**
   * Whether the page offers what changes the plan: not on a phone, where a plan is read, and
   * not on a plan that is view-only for the user.
   */
  get canChange(): boolean {
    return !this.planArea?.compact && !this.planAccess.viewOnly;
  }

  /**
   * What the side panel shows while nothing is selected: the attack palette, while it is open.
   * Not where the plan is only read.
   */
  get paletteHome(): "palette" | null {
    return this.paletteOpen && this.canChange ? "palette" : null;
  }

  /** View → Attack Chips: the strip of the plan's attacks above the boss row. Not where the plan is only read. */
  get chipsShown(): boolean {
    return !!this.presenterManager.view?.attackChips && this.canChange;
  }

  /** View → Party at the top: the party's rows start right under the boss row. */
  get partyAtTop(): boolean {
    return !!this.presenterManager?.view?.partyAtTop;
  }

  /** Changes with every change of the plan: the attack chips are listed again. */
  planVersion = 0;

  /** The attack that is armed for the Stamp tool, by what it is. */
  get armedKey(): string | null {
    return this.palette.armed?.key || null;
  }

  /** Arms the attack, or the sequence, for the Stamp tool and turns the tool on; with none, turns it off. */
  armStamp(known: Stampable | null): void {
    this.palette.arm(known);
    if (known) {
      this.toolsManager.setActive("Stamp");
    } else if (this.toolsManager.active === "Stamp") {
      this.toolsManager.setActive(null);
    }
  }

  /** A chip was clicked: its attack or sequence is armed, and the armed one is let go. */
  toggleStamp(known: Stampable): void {
    this.armStamp(known.key === this.armedKey ? null : known);
  }

  /** Deletes the plan's sequence; when it is the one armed, it is let go first. */
  removeSequence(sequence: KnownSequence): void {
    if (sequence.key === this.armedKey) {
      this.armStamp(null);
    }
    this.fightLineController.attacks.removeSequence(sequence.sequence.id);
  }

  /**
   * Selects these boss attacks on the timeline and shows them in the side panel, which opens
   * for them when it was closed: a chip's "Select all" is used without the panel too.
   */
  selectAttacks(ids: string[]): void {
    this.planArea.selectBossAttacks(ids);
    this.setSidePanel({ items: ids });
  }

  /** Shows the attack palette or hides it: from the Tools panel, or by the close button of the palette. */
  setPalette(on: boolean): void {
    this.paletteOpen = on;
    this.disarmWithoutPalette();
  }

  /** The palette and the chips are where an attack is armed: without them, none stays armed. */
  private disarmWithoutPalette(): void {
    if (!this.paletteHome && !this.chipsShown && this.toolsManager.active === "Stamp") {
      this.toolsManager.setActive(null);
    }
  }

  /** Menu and palette → Attack Catalogs. The picks can have changed when it closes: the palette reads them again. */
  openCatalogs(): void {
    openAttackCatalogs(this.fightLineController, this.visStorage.holders, this.gameService.name, this.dialogService)
      .then(() => this.palette.loadCatalogs());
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
      if (this.fightLineController.overlays.comparedPull) {
        this.fightLineController.overlays.comparePull();
      }
      // ...and the report's pulls are summed up against them again
      if (this.fightLineController.overlays.statsReport) {
        this.fightLineController.overlays.computeReportStats();
      }
      // ...and the version is compared with the plan as it is now
      if (this.fightLineController.overlays.comparedVersion) {
        this.fightLineController.overlays.computeVersionDiff();
      }
      this.fightLineController.overlays.closeCallShare = closeShare;
      this.fightLineController.overlays.phoneLayout = !!this.planArea?.compact;
      this.fightLineController.overlays.hpBarHint = this.translate.instant(marker("fightline.hpBar.hint"));
      this.fightLineController.overlays.setSurvival(results);
      this.sidepanel?.refresh();
    }, WARNINGS_DELAY_MS);
  }

  onAction(event: Action) {
    if (this.planAccess.viewOnly) {
      // neither a tool nor the page takes what would change the plan
      if (!takenOnViewOnly(event)) {
        this.areaActions.handle(event);
      }
      return;
    }
    if (this.toolsManager.handleAction(event)) {
      return;
    }

    this.areaActions.handle(event);
  }

  isWarningsVisible() {
    // return true;
    return Boolean(this.visStorage.holders.warnings.length);
  }

  showWarnings() {
    this.setSidePanel("warnings");
  }

  /** The Notes button of the top bar. */
  showNotes(): void {
    this.setSidePanel("notes");
  }

  /**
   * A plan was opened: notes this device never read of it open by themselves, once. Notes that
   * changed since do not (the button marks them), nor any on a phone, where they would cover the plan.
   */
  private showNotesOnce(): void {
    if (this.visStorage.holders.note && !this.notes.known && !this.planArea.compact) {
      this.showNotes();
    }
  }

  onTable(template: string) {
    window.open(
      this.router.serializeUrl(
        this.router.createUrlTree(["/table", this.fightId || "dummy", template])
      ),
      "_blank"
    );
  }

  /** The cheat sheet of a player, from the side panel of the job. */
  onCheatSheet(jobId: string) {
    window.open(this.router.serializeUrl(cheatSheetUrl(this.router, this.fightId, jobId)), "_blank");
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
    this.fightLineController.view.applyFilter(null, source);
    if (source === "level") {
      // the default stats and the formulas are those of the level: the warnings, the plan health,
      // the HP bars, the deaths and the mitigation curve change with it
      this.scheduleWarnings();
    }
    this.sidepanel.refresh();
    this.presenterManager.save(this.fightId);
  }

  updateView($data?: M.IView): void {
    this.disarmWithoutPalette();
    this.fightLineController.view.applyView($data);
    if (checkpointsOf(this.visStorage.holders).length) {
      // the warnings tell times, by a clock that may have been switched
      this.scheduleWarnings();
    }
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
    this.fightLineController.loader.loadPreset(preset, this.fightId);
    this.location.replaceState(path, "preset=" + encodeURIComponent(preset));
    this.sidepanel.refresh();
    setTimeout(() => this.planArea.refresh());
  }

  openBossAttackAddDialog(
    bossAbility: M.IBossAbility,
    callBack: (b: any) => void
  ): void {
    this.dialogService.openBossAttackAddDialog(bossAbility, this.attackDialogPlan, callBack);
  }

  /** What the attack dialogs need to know of the plan. */
  private get attackDialogPlan() {
    return {
      holders: this.visStorage.holders,
      presenter: this.presenterManager,
      sync: this.gameService.showImport,
      bossRef: bossRefOf(this.fightLineController?.data.boss),
    };
  }

  /**
   * Tools → Auto-plan: the dialog plans on this plan and applies the result as one step
   * to undo, keeping its settings with the plan; the user's own presets go in their settings.
   */
  openAutoPlan(): void {
    openAutoPlanDialog({
      controller: this.fightLineController,
      holders: this.visStorage.holders,
      presenter: this.visStorage.presenter,
      dialogService: this.dialogService,
      settingsService: this.settingsService,
      selectedAttackIds: this.planArea.selectedOnBoss(),
      refresh: () => {
        this.planArea.refresh();
        this.sidepanel.refresh();
      },
      undo: () => this.onUndo(),
      showAttack: (id) => this.planArea.selectBossAttacks([id]),
    });
  }

  /**
   * "+ Attack" of the top bar: the quick add box under the button, then the new attack
   * selected and in view.
   */
  newBossAttack(event?: Event): void {
    const button = (event?.currentTarget as HTMLElement | null)?.getBoundingClientRect?.();
    this.fightLineController.attacks.newBossAttack(
      undefined,
      (id) =>
        // after the timeline has drawn the new item
        setTimeout(() => {
          this.planArea.selectBossAttacks([id]);
          this.sidepanel.setItems(this.fightLineController.items.getItems([id]));
        }),
      button ? { x: button.left, y: button.bottom + 6 } : undefined
    );
  }

  /** What the menu of the top bar asks for. */
  /**
   * What the menu cannot do now: Copy link until the plan has the link it keeps. A new plan
   * gets another one when it is saved the first time, so the link of the draft would leave
   * the others behind. On a view-only plan also the commands that change it.
   */
  get menuDisabled(): readonly MenuCommandId[] {
    return unavailableCommands({ linkReady: this.linkReady, viewOnly: this.planAccess.viewOnly });
  }

  /** The plan has the link it keeps. */
  private get linkReady(): boolean {
    return !!(this.fightId && this.fightLineController?.data.fight?.id);
  }

  /** The notice that there is no plan at the link, while it is shown. */
  private notFoundNotice: string | undefined;

  /** There is no plan at the link: the page says so until the notice is closed, and changes nothing. */
  private showNotFound(): void {
    this.planAccess.notFound();
    this.notFoundNotice = this.notices.warning(this.translate.instant(marker("fightline.notFound")), "", { nzDuration: 0 }).messageId;
  }

  private closeNotFound(): void {
    if (this.notFoundNotice) {
      this.notices.remove(this.notFoundNotice);
      this.notFoundNotice = undefined;
    }
  }

  /** The page shows this published copy, not a plan. */
  get published(): PublishedPlan | undefined {
    return this.fightLineController?.data.fight?.published;
  }

  /** Menu and Share → Copy link. */
  private copyLink(): void {
    // everyone can open a published copy already: there is nothing to ask before its link is sent
    const { published, editorsOnly } = this.planAccess;
    confirmPrivateShare(!published && this.fightLineController.fromPrivateReport, this.fightId, this.dialogService).then(ok => {
      if (ok) {
        copyPlanLink(planLink(location.origin, this.fightId), navigator.clipboard, this.notification, this.translate, editorsOnly, published);
      }
    });
  }

  /** Menu → Publish. */
  private publish(): void {
    openPublish({
      controller: () => this.fightLineController,
      fightId: () => this.fightId,
      fightService: this.fightService,
      dialogService: this.dialogService,
      username: () => (this.authenticationService.authenticated ? this.authenticationService.username : null),
    });
  }

  onMenu(command: MenuCommand): void {
    switch (command.id) {
      case "new":
        return this.onNew();
      case "load":
        return this.load();
      case "save":
        return this.saveFight();
      case "versions":
        this.versionPanel.open();
        return;
      case "copyLink":
        return this.copyLink();
      case "share":
        this.planAccess.share();
        return;
      case "publish":
        return this.publish();
      case "gallery":
        return openGallery();
      case "export":
        return this.exportData();
      case "bossTemplates":
        return this.openBossTemplates();
      case "attackCatalogs":
        return this.openCatalogs();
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
        return this.pullPanel.compareFromFFLogs();
      case "reportStats":
        return this.pullPanel.reportStatsFromFFLogs();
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
        this.authenticationService.username,
        !!this.published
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
          this.notes.carry(this.fightId || "", result.id);
          this.location.replaceState(`/${result.id}`);
          this.loading.switchToFight(result.id);
          this.planAccess.saved(result);
          this.planSync.describe();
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
    this.fightLineController.party.addJob(null, jobName, actorName, null, false);
  }

  /** Adds members of a saved party, with their names and stats, as one step to undo. */
  addPartyMembers(jobs: JobToAdd[]): void {
    this.fightLineController.party.addJobs(jobs);
  }

  /** Puts a saved party in place of the plan's, as one step to undo. */
  replaceParty(jobs: JobToAdd[]): void {
    this.fightLineController.party.replaceParty(jobs);
    this.setSidePanel(null);
  }

  /** Removes the jobs of a party member clicked again in Add Job, as one step to undo. */
  removeJobs(ids: string[]): void {
    this.fightLineController.party.removeJobs(ids);
    this.setSidePanel(null);
  }

  /** Change job in a job's side panel, which shows the job again once it is another one. */
  private changeJob(id: string): void {
    changeJob(
      {
        controller: this.fightLineController,
        holders: this.visStorage.holders,
        presenter: this.presenterManager,
        registry: this.gameService.jobRegistry,
        storage: this.storage,
        dialogService: this.dialogService,
        notification: this.notification,
      },
      id
    ).then((changed) => {
      if (changed) {
        this.setSidePanel({ items: [id] });
      }
    });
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
   * The fight as it is saved, with the place it has among its commands: loading it
   * executes the commands stored after that place on top of it.
   */
  private serializeForSave(): M.IFight {
    return serializeForSave(this.fightLineController, this.sync.session);
  }

  // Undo and redo are for what was done on this page. The others get what they
  // changed, through commandExecuted like any other change.
  onUndo(): void {
    this.fightLineController.history.undo();
    this.planArea.refresh();
    this.sidepanel.refresh();
  }

  onRedo(): void {
    this.fightLineController.history.redo();
    this.planArea.refresh();
    this.sidepanel.refresh();
  }

  private onStart(r: ActivatedRouteSnapshot): void {
    const route = planRoute(r.params, r.queryParamMap.get("preset"));
    // the report the page was opened with is offered again when importing
    this.fflogsCode = route.kind === "fflogs" ? route.code : null;
    this.loading.start(route);
  }

  /** A change made on this page: it is stored and the others who follow the fight get it. */
  onCommand(op: ILocalOp) {
    this.sync.submit(op);
    this.sidepanel.refresh();
  }

  ngOnInit(): void {
    // first of all: the token of an invite link does not stay in the address
    this.planAccess.takeInvite(this.location.path(true), (path) => this.location.replaceState(path));
    this.visStorage.clear();
    applyAttackColors(this.settingsService.load().colors);
    // the registry is shared between pages: start from the level a new presenter state has
    this.gameService.jobRegistry.setLevel(100);
    this.fightLineController = new FightTimeLineController(
      this.idgen,
      this.visStorage.holders,
      {
        openBossAttackAddDialog: this.openBossAttackAddDialog.bind(this),
        newBossAttack: (offset, point, callBack) =>
          this.dialogService.newBossAttack(offset, this.attackDialogPlan, point).then((added) => callBack(added?.attack, added?.sequence)),
        editBossAttacks: (attack, copies, callBack) =>
          this.dialogService.openBossAttackAddDialog(attack, this.attackDialogPlan, (result) => callBack(result?.data), { copies }),
        repeatAttacks: (attacks, others, callBack) => this.dialogService
            .openRepeatAttacks({ attacks, others, sinceCheckpoint: (offset) => planClock(this.visStorage.presenter).since(offset) })
            .then(callBack),
        editSequence: (sequence, options, callBack) =>
          this.dialogService.openPlanSequence(sequence, options, this.attackDialogPlan).then(callBack),
      },
      this.gameService,
      this.settingsService,
      this.presenterManager
    );

    this.router.routeReuseStrategy.shouldReuseRoute = () => false;
    this.router.onSameUrlNavigation = "reload";
    this.fightLineController.downtimeChanged.subscribe(() => {
      this.toolsManager.refresh();
      // a checkpoint can have come, moved or gone: the time axis is labelled again
      this.planArea.refresh();
    });
    this.fightLineController.history.commandExecuted.subscribe((op: ILocalOp) => {
      this.onCommand(op);
    });
    this.fightLineController.history.planChanged.subscribe(() => {
      this.planVersion++;
      this.scheduleWarnings();
    });
    this.planAccess.start();
    // the texts the timeline draws (the mitigation curve's), in the language of the moment
    this.fightLineController.overlays.translateText = (key, params) => this.translate.instant(key, params);

    this.subscribeToDispatcher(this.dispatcher);

    this.toolsManager.register(
      new DowntimeTool(this.planArea, this.fightLineController.downtimes)
    );
    this.toolsManager.register(new CopyPasteTool(this.fightLineController.attacks));
    this.toolsManager.register(new StampTool(this.fightLineController.attacks, this.palette));

    setTimeout(() => {
      this.onStart(this.route.snapshot);
    });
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
    if (this.notes.unsaved) {
      // the browser asks, in its own words
      event.preventDefault();
    }
    return null;
  }

  @HostListener("window:unload", ["$event"])
  unloadHandler(event: any) {
    this.planSync.close();
  }

  get hasChanges(): boolean {
    return this.fightLineController.hasChanges;
  }

  ngOnDestroy(): void {
    this.subs.forEach((s) => s.unsubscribe());
    clearTimeout(this.warningsTimer);
    this.closeNotFound();
    this.planAccess.stop();
    // the plan's entry gets what others changed meanwhile too
    this.planSync.leave();
    this.dispatcher.destroy();
    // the palette is shared with the next plan that is opened
    this.palette.disarm();
    this.palette.boss = () => 0;
    this.notes.closed();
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

  private subscribeToDispatcher(dispatcher: DispatcherService<DispatcherPayloads>) {
    bindPlanEvents(dispatcher, {
      controller: () => this.fightLineController,
      holders: this.visStorage.holders,
      presenter: this.presenterManager,
      dialogService: this.dialogService,
      storage: this.storage,
      show: (kind, ids) => {
        if (kind === "attacks") {
          this.planArea.selectBossAttacks(ids);
        } else {
          this.planArea.selectAbilities(ids);
        }
        this.sidepanel.setItems(this.fightLineController.items.getItems(ids));
      },
      savePresenter: () => this.presenterManager.save(this.fightId),
      setSidePanel: (data) => this.setSidePanel(data),
      settingsChanged: () => {
        this.fightLineController.colorSettings = this.settingsService.load().colors;
        applyAttackColors(this.fightLineController.colorSettings);
        this.planArea.refresh();
        // the close-call setting changes the warnings and the HP bars
        this.scheduleWarnings();
      },
      startPasting: () => this.toolsManager.setActive("Copy & Paste"),
      armStamp: (known) => this.armStamp(known),
      markAttacks: (ids) => this.planArea.markBossAttacks(ids),
      openAttackCatalogs: () => this.openCatalogs(),
      updateFilter: () => this.updateFilter(),
      updateView: () => this.updateView(),
      openTable: (template) => this.onTable(template),
      openCheatSheet: (jobId) => this.onCheatSheet(jobId),
      changeJob: (jobId) => this.changeJob(jobId),
    });
    handleBossTemplates(dispatcher, this.importHost);
  }
}
