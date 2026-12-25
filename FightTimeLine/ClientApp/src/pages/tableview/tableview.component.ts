import {
  Component,
  OnInit,
  OnDestroy,
  Inject,
  ViewChild,
  HostListener,
  QueryList,
  ViewChildren,
  ElementRef,
  ChangeDetectionStrategy,
  ChangeDetectorRef
} from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { SettingsService } from "../../services/SettingsService";
import * as S from "../../services/index";
import { FightHubService } from "../../services/FightHubService";
import { FightSyncService } from "../../services/FightSyncService";
import * as M from "../../core/Models";
import { NgProgressRef, NgProgressbar } from "ngx-progressbar";
import {
  NzContextMenuService,
  NzDropdownMenuComponent,
} from "ng-zorro-antd/dropdown";

import { BossAttackDefensiveTemplateV2 } from "../../core/ExportTemplates/BossAttackDefensiveTemplate";
import {
  TableViewTemplate,
  ExportTemplateContext,
} from "../../core/BaseExportTemplate";
import { gameServiceToken } from "../../services/game.service-provider";
import { IGameService } from "../../services/game.service-interface";

import * as FightTimeLineController from "../../core/FightTimeLineController";
import * as Generators from "../../core/Generators";
import { ILocalOp } from "../../core/UndoRedo";
import { DescriptiveTemplate } from "../../core/ExportTemplates/DescriptiveTemplate";
import * as ExportModels from "../../core/ExportModels";
import { tableWidth } from "../../core/ExportModels";
import { VisStorageService } from "../../services/VisStorageService";
import { MitigationsTemplate } from "../../core/ExportTemplates/MitigationsTemplate";
import { PingComponent } from "../../components/ping/ping.component";
import { DispatcherPayloads } from "../../services/dispatcher.service";
import { Utils } from "../../core/Utils";
import { OUTSIDE_PHASES, PHASE_OPTION, phaseOption, phaseSignature, PickedPhase, pickedPhase, WHOLE_FIGHT } from "../../core/TablePhase";
import { Location, NgStyle, NgClass } from "@angular/common";
import { SidepanelComponent } from "../../components/sidepanel/sidepanel.component";
import {
  getAvailableRangesForAbility,
  getTimeGoodAbilityToUse,
  isAbilityAvailableForAttack,
} from "../../core/Defensives/functions";
import { CdkDrag, CdkDragDrop, CdkDropList, CdkDropListGroup } from "@angular/cdk/drag-drop";
import { MoveCommand } from "../../core/commands/MoveCommand";
import { BossAttackAndMitigationAbilities } from "../../core/ExportTemplates/BossAttackAndMitigationAbilities";
import { DamageTakenTemplate } from "../../core/ExportTemplates/DamageTakenTemplate";
import { CooldownUseTemplate } from "../../core/ExportTemplates/CooldownUseTemplate";
import { CheatSheetTemplate } from "../../core/ExportTemplates/CheatSheetTemplate";
import { PullComparisonTemplate } from "../../core/ExportTemplates/PullComparisonTemplate";
import { ReportStatsTemplate } from "../../core/ExportTemplates/ReportStatsTemplate";
import { VersionDiffTemplate } from "../../core/ExportTemplates/VersionDiffTemplate";
import { VersionDiffInput, VersionDiffSide } from "../../core/PlanVersionDiff";
import { CURRENT_VERSION, parseVersionDiffParams, versionPlan } from "../../core/PlanVersions";
import { VersionPanel } from "../fightline/planVersions";
import { parseReportStatsParams, PullSummary } from "../../core/ReportStats";
import { onTimeWindowMs, parsePullParam, PullData, readPull } from "../../core/PullComparison";
import { firstValueFrom, Subscription } from "rxjs";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import { marker } from "@biesbjerg/ngx-translate-extract-marker";
import { BossAttackMap } from "../../core/Maps";
import {
  TableAction,
  TableActionChoice,
  TableActionHost,
  TableActionPlace,
  TableActionTarget,
  TableCellEditor,
} from "../../core/TableActions";
import { isCompactScreen } from "../fightline/planArea/planArea.model";
import {
  ActivitySource,
  RecentActivityService,
  RecentAfterChange,
} from "../../services/RecentActivitiesService";
import { JobToAdd } from "../../core/Parties";
import { SettingsSectionId } from "../../dialogs/settingsDialog/settings.model";
import {
  acceptsValue,
  actionForKey,
  buildMenu,
  hasActions,
  isInOverlay,
  isTypingTarget,
  keyOf,
  mergeJobsFilter,
  MenuGroup,
  REDO_KEYS,
  cheatSheetUrl,
  fflogsTableLink,
  parseOptions,
  tableLink,
  tableQuery,
  UNDO_KEYS,
} from "./tableview.model";
import { ToolbarComponent } from "../../components/toolbar/toolbar.component";
import { MenuComponent } from "../fightline/menu/menu.component";
import { MenuCommand, MenuCommandId, TableTemplate, tableTemplateOf, unavailableCommands } from "../fightline/menu/menu.model";
import {
  BossTemplatesHost,
  clearAbilityUses,
  copyPlanLink,
  confirmPrivateShare,
  exportPlan,
  handleBossTemplates,
  importBossAttacks,
  openAutoPlan,
  planLink,
  prepareSave,
  serializeForSave,
  bossRefOf,
  openAttackCatalogs,
} from "../fightline/planCommands";
import { changeJob } from "../fightline/planChangeJob";
import { bindSelectionEvents } from "../fightline/planEvents";
import { PlanAccess } from "../fightline/planAccess";
import { openGallery, openPublish } from "../fightline/planPublish";
import { PublishedBarComponent } from "../fightline/publishedBar/publishedBar.component";
import { PublishedPlan } from "../../core/Gallery";
import { PlanSync } from "../fightline/planSync";
import { savedFightData, storedCommands } from "../fightline/planLoading";
import { unreadJobNames } from "../../core/Plan/UnreadJobs";
import { TableViewOptionsComponent } from "../../components/tableviewoptions/tableviewoptions.component";
import { AddJobComponent } from "../fightline/addJob/addJob.component";
import { NzSpaceCompactItemDirective, NzSpaceCompactComponent } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { NzTableComponent, NzTheadComponent, NzTrDirective, NzTableCellDirective, NzThMeasureDirective, NzCellAlignDirective, NzThAddOnComponent, NzCellFixedDirective, NzTbodyComponent } from "ng-zorro-antd/table";
import { NzInputDirective } from "ng-zorro-antd/input";
import { FormsModule } from "@angular/forms";
import { CellComponent } from "./cell/cell.component";
import { NzMenuDirective, NzMenuGroupComponent, NzMenuItemComponent, NzSubMenuComponent, NzMenuDividerDirective } from "ng-zorro-antd/menu";
import { NzPopoverDirective } from "ng-zorro-antd/popover";
import { NzCheckboxComponent } from "ng-zorro-antd/checkbox";
import { calculateMitigationForAllAttacks } from "../../core/Defensives/functions";
import { checkpointsOf, planClock } from "../../core/Checkpoints";
import { trimCheckpointRows } from "../../core/ExportModels";
import { isKnownSequence, Stampable } from "../../core/AttackSequences";
import { timeAfter, timeForNewAttack } from "../../core/TableActions";
import { AttackStripComponent } from "../../components/attackPalette/attackStrip.component";
import { NotesButtonComponent } from "../../components/planNotes/notesButton.component";
import { ViewOnlyTagComponent } from "../../components/viewOnlyTag/viewOnlyTag.component";
import { AttackPaletteService } from "../../services/AttackPaletteService";
import { PlanNotesService } from "../../services/PlanNotesService";
import {
  canCopyImage,
  copyImage,
  download,
  imageFileName,
  renderPng,
  rowsForImage,
  TableImageOptions,
} from "./tableImage";

/** Where the browser keeps whether the tables show the attack palette. */
const PALETTE_SWITCH = "tableview.attackChips";

function readPaletteSwitch(): boolean {
  try {
    return localStorage.getItem(PALETTE_SWITCH) === "on";
  } catch {
    return false;
  }
}

function keepPaletteSwitch(on: boolean): void {
  try {
    localStorage.setItem(PALETTE_SWITCH, on ? "on" : "off");
  } catch {
    // the switch then holds for this visit only
  }
}

type DropData = {
  row: RowView;
  col: ExportModels.IExportColumn;
};

/** A cell as the page draws it: what the template gave, with what it needs worked out once. */
export type CellView = {
  cell: ExportModels.IExportCell;
  column: ExportModels.IExportColumn;
  /** background colour */
  bg: string;
  /** what a click on the cell (not on an item) selects */
  bgRefId: string;
  /** its text box, when the cell is edited in place */
  editor?: TableCellEditor;
  /** whether it has a + (actions placed in a cell) */
  addable: boolean;
};

export type RowView = {
  id: string;
  row: ExportModels.IExportRow;
  /** the text of a row that only says the fight restarts there */
  checkpoint?: string;
  /** the attack of the row, when the row is one */
  attack?: BossAttackMap;
  cells: CellView[];
};

/** The cell being edited in place, and what is typed in it. */
type Editing = {
  rowId: string;
  column: string;
  editor: TableCellEditor;
  text: string;
  error?: string;
};

@Component({
    selector: "tableview",
    templateUrl: "./tableview.component.html",
    styleUrls: ["./tableview.component.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ToolbarComponent, MenuComponent, TableViewOptionsComponent, AddJobComponent, NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, ɵNzTransitionPatchDirective, NzIconDirective, NzSpaceCompactComponent, PingComponent, NgStyle, NgClass, NzTableComponent, NzTheadComponent, NzTrDirective, NzTableCellDirective, NzThMeasureDirective, NzCellAlignDirective, NzThAddOnComponent, NzCellFixedDirective, NzTbodyComponent, CdkDropListGroup, CdkDropList, NzInputDirective, FormsModule, CellComponent, NzDropdownMenuComponent, NzMenuDirective, NzMenuGroupComponent, NzMenuItemComponent, NzSubMenuComponent, NzMenuDividerDirective, NzPopoverDirective, NzCheckboxComponent, SidepanelComponent, AttackStripComponent, NotesButtonComponent, ViewOnlyTagComponent, PublishedBarComponent, NgProgressRef, NgProgressbar, TranslatePipe]
})
export class TableViewComponent implements OnInit, OnDestroy {
  fightId: string;
  template: string;
  /** the table of the page, as the menu names it */
  tableTemplate: TableTemplate;
  tableHeight: string = window.innerHeight - 100 + "px";
  fightLineController: FightTimeLineController.FightTimeLineController;
  options: ExportModels.ITableOptionSettings;
  currentOptions: ExportModels.ITableOptions;
  filterData: { [name: string]: string[] } = {};

  @ViewChild("sidepanel", { static: true }) sidepanel: SidepanelComponent;
  @ViewChild("progressBar", { static: true, read: NgProgressRef }) progressBar: NgProgressRef;
  @ViewChild("actionMenu", { static: true }) actionMenu: NzDropdownMenuComponent;
  @ViewChildren(PingComponent) pings: QueryList<PingComponent>;
  /** what the picture of the table is made of: the legend and the table */
  @ViewChild("capture") capture: ElementRef<HTMLElement>;

  /** How high the bar of a published copy is, which the table leaves room for; 0 without one. */
  publishedBarHeight = 0;

  @ViewChild(PublishedBarComponent, { read: ElementRef }) set publishedBar(ref: ElementRef<HTMLElement> | undefined) {
    if (ref?.nativeElement !== this.publishedBarElement) {
      this.publishedBarElement = ref?.nativeElement;
      // once it is drawn: on a narrow window its buttons go under the name
      setTimeout(() => this.resizeHandler());
    }
  }

  private publishedBarElement?: HTMLElement;

  /** focuses the text box of the cell being edited once it is drawn */
  @ViewChild("editInput") set editInput(ref: ElementRef<HTMLInputElement>) {
    if (ref && this.editing && !this.editFocused) {
      this.editFocused = true;
      setTimeout(() => {
        ref.nativeElement.focus();
        ref.nativeElement.select();
      });
    }
  }

  set: ExportModels.IExportResultSet = {
    columns: [],
    headers: [],
    rows: [],
    title: "",
    filterByFirstEntry: false,
  };

  rows: RowView[] = [];
  filtered: RowView[] = [];

  /** the choices of the picture of the table */
  image: TableImageOptions = { title: "", hideUnmitigated: false };
  imageOpen = false;
  /** the title the picture was last offered, while nothing else was typed; none before the first */
  private offeredTitle: string | undefined;
  /** a picture is being made */
  imageBusy = false;
  /** while the picture is made the table is drawn whole: these are its rows */
  captureRows: RowView[] | null = null;
  readonly canCopyImage = canCopyImage();
  /** there is no picture of a table without rows */
  private imageReady = false;

  /**
   * What the menu cannot do now: Copy link before the plan has its link, Image without rows, and
   * on a view-only plan the commands that change it.
   */
  get menuDisabled(): readonly MenuCommandId[] {
    return unavailableCommands({
      linkReady: this.linkReady,
      imageReady: this.imageReady,
      viewOnly: this.planAccess.viewOnly,
    });
  }

  /** The plan has the link it keeps. */
  private get linkReady(): boolean {
    return !!(this.fightId && this.fightLineController?.data.fight?.id);
  }
  /** the table drawn for a picture scrolls neither way: it is all in it */
  readonly captureScroll = { x: null, y: null };
  pagesize = Number.MAX_VALUE;
  private lvl: number;
  private ff: boolean;
  tpl: TableViewTemplate;

  /** what can be done to the plan from this table; nothing where it is only read (see `editable`) */
  actions: TableAction[] = [];
  editors: TableCellEditor[] = [];
  tableActions: TableAction[] = [];
  /** a phone: the table is read there */
  readonly compact = isCompactScreen(window);
  /** Who can change the plan: for the user it may be view-only. */
  planAccess: PlanAccess;

  /** The table changes the plan: not on a phone, and not on a plan that is view-only for the user. */
  get editable(): boolean {
    return !this.compact && !this.planAccess?.viewOnly;
  }

  /**
   * Whether the attack chips are shown over the table: a switch of the table's top bar, kept
   * in the browser for every table. Off until it is turned on.
   */
  private paletteOn = readPaletteSwitch();
  /** Changes with every change of the plan: the palette lists its chips again. */
  paletteVersion = 0;
  /** The attacks whose rows are marked: the copies of the attack pointed at in the palette. */
  markedIds: string[] = [];

  /** what is selected: an item of a cell, a column, an attack */
  selectedId: string = null;
  private selectedTarget: TableActionTarget = {};

  /** the menu that is open, and what it is for */
  /** Where the menu of actions was opened. */
  private menuPoint: { x: number; y: number } | undefined;
  /** Where the action that runs now was asked for, for what it opens there; unset for a key. */
  private actionPoint: { x: number; y: number } | undefined;

  menu: { groups: MenuGroup[]; target: TableActionTarget; flat: boolean } = {
    groups: [],
    target: {},
    flat: false,
  };

  editing: Editing = null;
  private editFocused = false;

  /** what the states of the cells mean, when the table has some */
  legend: ExportModels.ITableLegendEntry[] = [];
  /** how to use the cells, after the legend */
  legendHint: string | undefined;
  /** a table with columns kept at the left scrolls sideways on its own */
  scrollX: string | null = null;
  /** The width of each column, for a table with grouped columns. */
  widthConfig: (string | null)[] = [];

  showIcon = true;
  showOffset = false;
  showText = true;
  showTarget = true;
  iconSize = 16;

  templates = {
    defence: BossAttackDefensiveTemplateV2,
    descriptive: DescriptiveTemplate,
    mitigations: MitigationsTemplate,
    mitwithabilities: BossAttackAndMitigationAbilities,
    damagetaken: DamageTakenTemplate,
    cooldownuse: CooldownUseTemplate,
    pullcomparison: PullComparisonTemplate,
    reportstats: ReportStatsTemplate,
    versiondiff: VersionDiffTemplate,
    cheatsheet: CheatSheetTemplate,
  } as const;

  /** The pull of the link, for the Pull comparison table: read from FFLogs, never saved. */
  private pull?: { data: PullData; onTimeMs: number; align: boolean };
  /** The pulls of the link, for the Report statistics table: read from FFLogs (or its cache), never saved. */
  private reportStats?: { code: string; pulls: PullSummary[]; onTimeMs: number; align: boolean };
  /**
   * The versions of the link, for the Version differences table: read from the server, never
   * saved. `current` is the plan as it is, read each time the table is built.
   */
  private versionSides?: { a: VersionDiffSide; b: VersionDiffSide | typeof CURRENT_VERSION } | { problem: "link" | "notFound" };
  /** What the table says while it has no rows, when its template says something of its own. */
  emptyText: string | undefined;
  /** The named versions of the plan (Plan menu → Versions); comparing one opens the Version differences table. */
  private versionPanel: VersionPanel;

  private idgen = new Generators.IdGenerator();
  private refreshPending = false;
  /** the jobs of the party, by order, when the options were made */
  private jobOrders: string[] = [];
  /** what the Phase option offered when the options were made; empty for a table without it */
  private phasesListed = "";
  /** the phase the table shows; none for the whole fight */
  private phase: PickedPhase | undefined;
  /** Its name, for the tag of the top bar and the title of a picture. */
  phaseLabel: string | undefined;

  /** What the actions of the table work with. */
  readonly host: TableActionHost;

  public constructor(
    @Inject(S.fightServiceToken) private fightService: S.IFightService,
    @Inject(S.authenticationServiceToken)
    public authenticationService: S.IAuthenticationService,
    @Inject(gameServiceToken) public gameService: IGameService,
    private visStorage: VisStorageService,
    private notification: S.ScreenNotificationsService,
    private route: ActivatedRoute,
    private dialogService: S.DialogService,
    private location: Location,
    private router: Router,
    @Inject("DispatcherPayloads")
    private dispatcher: S.DispatcherService<DispatcherPayloads>,
    public fightHubService: FightHubService,
    public sync: FightSyncService,
    private settingsService: SettingsService,
    private translate: TranslateService,
    private contextMenu: NzContextMenuService,
    private recentService: RecentActivityService,
    private changeDetector: ChangeDetectorRef,
    private palette: AttackPaletteService,
    private storage: S.LocalStorageService,
    private notes: PlanNotesService
  ) {
    this.recentAfterChange = new RecentAfterChange(recentService);
    this.versionPanel = new VersionPanel({
      controller: () => this.fightLineController,
      presenter: visStorage.presenter,
      fightService,
      dialogService,
      notification,
      translate,
      username: () => (authenticationService.authenticated ? authenticationService.username : null),
      fightId: () => this.fightId,
      // a table has no timeline to mark: comparing opens the list
      drawsMarks: false,
      openTable: (fightId, params) =>
        window.open(this.router.serializeUrl(this.router.createUrlTree(["/table", fightId, "versionDiff"], { queryParams: params })), "_blank"),
      closeOtherComparisons: () => undefined,
      restored: (level) => {
        // the table's own level, as its option does
        if (level !== undefined && this.currentOptions && this.currentOptions.l !== undefined && this.currentOptions.l !== level) {
          this.optionsChanged({ ...this.currentOptions, l: level });
        } else {
          this.scheduleRefresh();
        }
      },
    });
    this.planSync = new PlanSync({
      sync,
      settingsService,
      notification,
      dialogService,
      translate,
      recent: recentService,
      recentAfterChange: this.recentAfterChange,
      username: () => this.authenticationService.username,
      fightId: () => this.fightId,
      controller: () => this.fightLineController,
      changed: () => this.scheduleRefresh(),
      accessChanged: () => this.planAccess.read(),
      ping: (user) => this.ping(user, false),
      reloadPage: () => window.location.reload(),
    });
    this.planAccess = new PlanAccess({
      controller: () => this.fightLineController,
      fightId: () => this.fightId,
      fightService,
      notification,
      dialogService,
      translate,
      username: () => (authenticationService.authenticated ? authenticationService.username : null),
      authenticatedChanged: authenticationService.authenticatedChanged,
      switched: () => {
        this.takeActions();
        this.scheduleRefresh();
      },
      link: () => (this.linkReady ? planLink(window.location.origin, this.fightId, this.template) : ""),
      // the dialog shows the plain link of the table, and copies what it shows
      copyLink: () => this.copyLink(false),
    });
    const page = this;
    this.host = {
      holders: this.visStorage.holders,
      idgen: this.idgen,
      get level() {
        return page.currentOptions?.l || page.visStorage.presenter.fightLevel;
      },
      get copiedAttacks() {
        return page.fightLineController?.attacks.copiedAttacks || 0;
      },
      get phase() {
        return page.phase?.range;
      },
      execute: (commands) => this.fightLineController.history.combineAndExecute(commands),
      editAttack: (id) => this.fightLineController.attacks.updateBossAttack(id),
      newAttack: (offset) => this.openNewAttack(offset),
      addAbility: (ability, at) =>
        this.fightLineController.uses.addClassAbility(null, ability, at, false),
      remove: (ids) => {
        this.fightLineController.items.handleDelete(ids);
        if (ids.includes(this.selectedId)) {
          this.clearSelection();
        }
      },
      copyAttacks: (ids) => {
        this.fightLineController.attacks.copy(ids);
        this.notification.info(
          this.translate.instant(marker("tableview.actions.copied"), {
            count: ids.length,
          })
        );
      },
      // the last of what was added is shown and selected: what Repeat did is seen
      repeatAttacks: (ids) =>
        this.fightLineController.attacks.repeatBossAttacks(ids, (added) => {
          const last = added[added.length - 1];
          if (last) {
            setTimeout(() => this.showAttack(last));
          }
        }),
      pasteAttacks: (at) => this.fightLineController.attacks.paste(at),
      autoPlan: (ids) =>
        openAutoPlan({
          controller: this.fightLineController,
          holders: this.visStorage.holders,
          presenter: this.visStorage.presenter,
          dialogService: this.dialogService,
          settingsService: this.settingsService,
          selectedAttackIds: ids,
          // the table follows each change of the plan (commandExecuted)
          refresh: () => undefined,
          undo: () => this.undo(),
          showAttack: (id) => this.showAttack(id),
        }),
    };
  }


  /** The Notes button of the top bar. They never open by themselves here: a table is opened for the table. */
  showNotes(): void {
    this.sidepanel.setSidePanel("notes");
  }

  home() {
    this.router.navigateByUrl("/");
  }

  filterChange(event: any, column: string) {
    if (column) {
      this.filterData[column] = event;
    }
    const cellFilter = this.createCellFilter();
    const columns = this.set.columns;
    const filtered = this.rows.filter(({ row }) => {
      if (row.checkpoint) {
        return true;
      }
      const visible = columns.every((c) => {
        const v =
          !c.filterFn ||
          !this.filterData[c.name] ||
          c.filterFn(this.filterData[c.name], row, c);
        return v;
      });

      if (visible) {
        row.cells.forEach((cell, index) =>
          cellFilter(cell, this.filterData[columns[index].name])
        );
      }

      return visible;
    });
    this.filtered = trimCheckpointRows(filtered, (r) => !!r.checkpoint);
    this.imageReady = this.filtered.length > 0;
  }

  createCellFilter() {
    const unique = new Set();
    const fn = (cell: ExportModels.IExportCell, data: string[]) => {
      cell.items.forEach((it) => {
        it.visible = true;
        if (it.filterFn && data && !it.filterFn(data)) {
          it.visible = false;
          return;
        } else {
          if (cell.disableUnique) {
            return;
          }
          if (it.refId && unique.has(it.refId)) {
            it.visible = false;
          } else {
            it.visible = true;
            unique.add(it.refId);
          }
        }
      });
    };
    return fn;
  }

  ping(id: string, owner: boolean): void {
    const pingComponent = this.pings.find(
      (it) => it.id === id || (owner && it.owner === owner)
    );
    if (pingComponent) {
      pingComponent.ping();
    }
  }

  ngOnInit(): void {
    this.visStorage.clear();
    this.gameService.jobRegistry.setLevel(100);
    // the palette offers the catalogs picked for the boss of this plan
    this.palette.boss = () => bossRefOf(this.fightLineController?.data.boss);
    this.notes.planId = () => this.fightId || "";
    this.notes.canChange = () => this.editable;
    this.fightLineController =
      new FightTimeLineController.FightTimeLineController(
        this.idgen,
        this.visStorage.holders,
        {
          // the attack dialog, for "Edit attack" (updateBossAttack)
          openBossAttackAddDialog: (attack, callBack) =>
            this.dialogService.openBossAttackAddDialog(
              attack as M.IBossAbility,
              this.attackDialogPlan,
              callBack
            ),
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
        this.visStorage.presenter
      );
    this.fightLineController.history.commandExecuted.subscribe((op: ILocalOp) => {
      // it is stored and the others who follow the fight get it
      this.sync.submit(op);
      this.scheduleRefresh();
    });

    this.planAccess.start();
    this.fightLineController.view.applyFilter(null, "level");

    this.subscribeToDispatcher(this.dispatcher);

    // the page is made anew for another plan or table (see pageReuse.ts)
    this.route.params.subscribe((r) => {
      const id = r.fightId as string;
      const template = r.template as string;
      this.template = template;
      this.tableTemplate = tableTemplateOf(template);
      const pull = parsePullParam(this.route.snapshot.queryParamMap.get("pull"));
      if (pull && template?.toLowerCase() === "pullcomparison") {
        this.loadPull(pull.code, pull.fight);
      }
      const query = this.route.snapshot.queryParamMap;
      const statsPulls = parseReportStatsParams(query.get("report"), query.get("pulls"));
      if (statsPulls && template?.toLowerCase() === "reportstats") {
        this.loadReportStats(statsPulls.code, statsPulls.fights);
      }
      if (template?.toLowerCase() === "versiondiff") {
        const sides = parseVersionDiffParams(query.get("a"), query.get("b"));
        if (sides && id && id.toLowerCase() !== "new") {
          this.loadVersionDiff(id, sides.a, sides.b);
        } else {
          this.versionSides = { problem: "link" };
        }
      }
      if (r.code && r.fight && template) {
        this.startFromFFLogs(template, r.code, +r.fight);
        return;
      }
      if (id && template) {
        if (id.toLowerCase() === "new") {
          this.startNew(template);
          return;
        }
        this.fightId = id;
        this.load(id);
      }
    });
  }

  /** Reads the pull of the link, and builds the table again with it once the plan is there. */
  private loadPull(code: string, fight: number): void {
    this.gameService.dataService
      .getEvents(code, fight, {}, () => {})
      .then((parser) => {
        const settings = this.settingsService.load();
        this.pull = {
          data: readPull(parser, this.gameService.jobRegistry, settings, code, fight),
          onTimeMs: onTimeWindowMs(settings.main?.pullOnTimeSeconds),
          align: settings.main?.pullAlign !== false,
        };
        if (this.tpl) {
          this.loadTable();
        }
      })
      .catch((error) => {
        console.error(error);
        this.notification.showUnableToImport();
      });
  }

  /** Reads the versions of the link, and builds the table again with them once the plan is there. */
  private loadVersionDiff(fightId: string, a: string, b: string): void {
    const side = (version: string): Promise<VersionDiffSide | undefined> =>
      firstValueFrom(this.fightService.getVersion(fightId, version)).then((v) => {
        const data = versionPlan(v?.data);
        return data ? { name: v.name, createDate: v.createDate, data } : undefined;
      });
    Promise.all([side(a), b === CURRENT_VERSION ? Promise.resolve<typeof CURRENT_VERSION>(CURRENT_VERSION) : side(b)])
      .then(([sideA, sideB]) => {
        this.versionSides = sideA && sideB ? { a: sideA, b: sideB } : { problem: "notFound" };
      })
      .catch((error) => {
        // a version of another plan, or one deleted since: the server does not have it for this plan
        console.error(error);
        this.versionSides = { problem: "notFound" };
      })
      .finally(() => {
        if (this.tpl) {
          this.loadTable();
        }
      });
  }

  /** The two sides of the Version differences table, the plan as it is read now. */
  private versionDiffInput(): VersionDiffInput | undefined {
    const sides = this.versionSides;
    if (!sides) {
      return undefined;
    }
    if ("problem" in sides) {
      return { problem: sides.problem };
    }
    if (sides.b !== CURRENT_VERSION) {
      return { a: sides.a, b: sides.b };
    }
    if (!this.fightLineController) {
      return undefined;
    }
    const data = JSON.parse(this.fightLineController.createSerializer().serializeFight(undefined).data);
    return { a: sides.a, b: { name: this.translate.instant(marker("versions.current")), data } };
  }

  /** Reads the pulls of the link (from the cache when the plan's page read them), and builds the table again with them. */
  private loadReportStats(code: string, fights: number[]): void {
    this.gameService.dataService
      .getPullsForStats(code, fights, () => {})
      .then((pulls) => {
        const settings = this.settingsService.load();
        this.reportStats = {
          code,
          pulls,
          onTimeMs: onTimeWindowMs(settings.main?.pullOnTimeSeconds),
          align: settings.main?.pullAlign !== false,
        };
        if (this.tpl) {
          this.loadTable();
        }
      })
      .catch((error) => {
        console.error(error);
        this.notification.showUnableToImport();
      });
  }

  private subscribeToDispatcher(
    dispatcher: S.DispatcherService<DispatcherPayloads>
  ) {
    bindSelectionEvents(dispatcher, {
      controller: () => this.fightLineController,
      holders: this.visStorage.holders,
      // the table selects nothing of its own: the side panel shows them
      show: (_, ids) => this.sidepanel.setItems(this.fightLineController.items.getItems(ids)),
    });

    dispatcher.on("removeJob").subscribe((id) => this.removeJob(id));
    dispatcher.on("changeJob").subscribe((id) => this.changeJob(id));
    dispatcher.on("planNote").subscribe((text) => this.fightLineController.setPlanNote(text));
    dispatcher.on("openCheatSheet").subscribe((jobId) => this.openCheatSheet(jobId));

    handleBossTemplates(dispatcher, this.importHost);
  }

  private tplExecutedSub: Subscription;
  private recentAfterChange: RecentAfterChange;
  /** Following the plan with the others. */
  private planSync: PlanSync;


  /**
   * A new plan started from the home page as a table: the fight is made, the address
   * becomes its own, and it is loaded as any other.
   */
  private startNew(template: string): void {
    this.fightService.newFight("").subscribe({
      next: (fight) => {
        const id = fight.id.toLowerCase();
        const url = tableLink(id, template);
        this.location.replaceState(url);
        this.fightId = id;
        // listed once a change of it is stored: an empty plan is of no use on the home page
        this.recentAfterChange.wait({ name: "New", url, source: ActivitySource.Table, id });
        this.load(id);
      },
      error: (error) => {
        console.error(error);
        this.notification.showUnableToLoadFight(() => {});
      },
    });
  }

  /**
   * A new plan made from a fight of a report, shown in this table: the report is read, the fight
   * is made, the address becomes its own, and the report goes into it once it is loaded.
   */
  private startFromFFLogs(template: string, code: string, enc: number): void {
    this.dialogService.executeWithLoading(marker("system.loading"), (ref) => {
      const stop = () => {
        this.progressBar.complete();
        ref.close();
      };
      this.progressBar.start();
      this.gameService.dataService
        .getEvents(code, enc, {}, (percentage) => this.progressBar.set(percentage * 100))
        .then((parser) => {
          stop();
          this.fightService.newFight("").subscribe({
            next: (fight) => {
              const id = fight.id.toLowerCase();
              const url = tableLink(id, template);
              this.location.replaceState(url);
              this.fightId = id;
              this.recentService.register({
                name: parser.fight.name,
                boss: parser.fight.boss,
                source: ActivitySource.FFLogs,
                timestamp: new Date(),
                url,
                id,
              });
              this.load(id, () => {
                this.fightLineController.applyNewPlanDefaults();
                this.fightLineController.loader.importFromFFLogs(code + ":" + enc, parser);
              });
            },
            error: (error) => {
              console.error(error);
              this.notification.showUnableToLoadFight(() => {});
            },
          });
        })
        .catch((error) => {
          console.error(error);
          this.notification.showUnableToImport();
          stop();
        });
    });
  }

  // ---------------------------------------------------------------------------
  // the menu

  /** What the menu of the top bar asks for. Going to another plan or table makes the page anew. */
  onMenu(command: MenuCommand): void {
    switch (command.id) {
      case "new":
        return this.go(tableLink("new", this.template));
      case "load":
        return this.openLoad();
      case "save":
        return this.save();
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
        return exportPlan(this.fightLineController);
      case "bossTemplates":
        return this.dialogService.openBossTemplates(true, this.fightLineController.data.boss);
      case "attackCatalogs":
        // the picks can have changed when it closes: the palette reads them again
        openAttackCatalogs(this.fightLineController, this.visStorage.holders, this.gameService.name, this.dialogService)
          .then(() => this.palette.loadCatalogs());
        return;
      case "clearUses":
        clearAbilityUses(this.fightLineController, this.dialogService, this.notification, this.translate);
        return;
      case "openTimeline":
        return this.fightId ? this.go("/" + encodeURIComponent(this.fightId)) : undefined;
      case "openTable":
        return this.fightId ? this.go(tableLink(this.fightId, command.template)) : undefined;
      case "image":
        // once the menu is gone: the click that chose Image would close the form again
        setTimeout(() => this.imageOpenChange(true));
        return;
      case "fflogsImport":
        return this.importFromFFLogs();
      case "fflogsBossAttacks":
        return this.importBossAttacksFromFFLogs();
    }
  }

  /**
   * Menu and Share → Copy link. From the menu the link carries the options of the table that differ
   * from their defaults: it opens the table as it is here.
   */
  private copyLink(withOptions = true): void {
    if (this.fightId) {
      const options = withOptions && this.options ? Utils.serializeOptions(this.currentOptions, this.options) : "";
      const link = planLink(location.origin, this.fightId, this.template) + (options && "?" + options);
      // everyone can open a published copy already: there is nothing to ask before its link is sent
      const { published, editorsOnly } = this.planAccess;
      confirmPrivateShare(!published && this.fightLineController.fromPrivateReport, this.fightId, this.dialogService).then(ok => {
        if (ok) {
          copyPlanLink(link, navigator.clipboard, this.notification, this.translate, editorsOnly, published);
        }
      });
    }
  }

  /** The page shows this published copy, not a plan. */
  get published(): PublishedPlan | undefined {
    return this.fightLineController?.data.fight?.published;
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

  /** The cheat sheet of a player, from the side panel of the job: in a tab of its own, as on the plan. */
  private openCheatSheet(jobId: string): void {
    window.open(this.router.serializeUrl(cheatSheetUrl(this.router, this.fightId, jobId)), "_blank");
  }

  // the link the router last went to may be this one: a new plan is made again all the same
  private go(url: string): void {
    this.router.navigateByUrl(url, { onSameUrlNavigation: "reload" });
  }

  private openLoad(): void {
    if (!this.authenticationService.authenticated) {
      // plans are saved to an account: the menu says so, and this is where to sign in
      this.dialogService.openLogin();
      return;
    }
    this.dialogService.openLoad();
  }

  /**
   * Names the plan and keeps it in the account, as on the timeline. Saved as a copy, the page
   * goes on with the copy, in this table.
   */
  save(): void {
    if (!this.authenticationService.authenticated) {
      this.dialogService.openLogin();
      return;
    }
    const session = this.sync.session;
    this.dialogService
      .openSaveFight(
        () => serializeForSave(this.fightLineController, session),
        () => prepareSave(session),
        this.authenticationService.username,
        !!this.published
      )
      .then((result) => {
        if (result === null || result === undefined) {
          return;
        }
        const id = result.id.toLowerCase();
        const url = tableLink(id, this.template);
        this.recentAfterChange.cancel();
        this.recentService.register({ name: result.name, url, source: ActivitySource.Table, id });
        this.fightLineController.updateFight(result);
        this.notes.carry(this.fightId || "", result.id);
        this.notification.showFightSaved();
        if (id !== (this.fightId || "").toLowerCase()) {
          this.go(url);
        } else {
          this.planAccess.saved(result);
          this.planSync.describe();
        }
      })
      .catch((reason) => {
        console.log(reason);
        this.notification.showFightNotSaved();
      })
      // still the fight of the page: what others did meanwhile is executed now
      .finally(() => session?.release());
  }

  /** A new plan from a report, in this table. */
  private importFromFFLogs(): void {
    this.dialogService.openImportFromFFLogs(null).then((result) => {
      if (result) {
        this.go(fflogsTableLink(result.reportId, result.fightId, this.template));
      }
    });
  }

  /** The boss's attacks of this plan replaced by those of a report, as one step to undo. */
  private importBossAttacksFromFFLogs(): void {
    this.dialogService.openImportFromFFLogs(null).then((result) => {
      if (result) {
        importBossAttacks(this.importHost, result.reportId, parseInt(result.fightId, 10));
      }
    });
  }

  /** What taking the boss's attacks from a report or a template needs of this page. */
  private get importHost(): BossTemplatesHost {
    return {
      controller: () => this.fightLineController,
      gameService: this.gameService,
      dialogService: this.dialogService,
      notification: this.notification,
      progress: this.progressBar,
      idgen: this.idgen,
      fightService: this.fightService,
      translate: this.translate,
      username: () => this.authenticationService.username,
    };
  }

  /** "Add job" of the top bar: a table builds a party as the plan does. */
  addJob(jobName: string): void {
    this.fightLineController.party.addJob(null, jobName, undefined, null, false);
  }

  /** The × of a job's header, or Remove in its side panel: the job and what it uses go, as one step to undo. */
  removeJob(id: string, $event?: MouseEvent): void {
    $event?.stopPropagation();
    if (!this.editable || !this.visStorage.holders.jobs.get(id)) {
      return;
    }
    this.fightLineController.party.removeJob(id);
    this.clearSelection();
    this.sidepanel.setSidePanel(null);
  }

  /** Change job in a job's side panel, which shows the job again once it is another one. */
  private changeJob(id: string): void {
    if (!this.editable) {
      return;
    }
    changeJob(
      {
        controller: this.fightLineController,
        holders: this.visStorage.holders,
        presenter: this.visStorage.presenter,
        registry: this.gameService.jobRegistry,
        storage: this.storage,
        dialogService: this.dialogService,
        notification: this.notification,
      },
      id
    ).then((changed) => {
      if (changed) {
        this.clearSelection();
        this.sidepanel.setSidePanel({ items: [id] });
      }
    });
  }

  /** Adds members of a saved party, with their names and stats, as one step to undo. */
  addPartyMembers(jobs: JobToAdd[]): void {
    this.fightLineController.party.addJobs(jobs);
  }

  /** Puts a saved party in place of the plan's, as one step to undo. */
  replaceParty(jobs: JobToAdd[]): void {
    if (!this.editable) {
      return;
    }
    this.fightLineController.party.replaceParty(jobs);
    this.clearSelection();
    this.sidepanel.setSidePanel(null);
  }

  /** Removes the jobs of a party member clicked again in Add Job, as one step to undo. */
  removeJobs(ids: string[]): void {
    if (!this.editable) {
      return;
    }
    this.fightLineController.party.removeJobs(ids);
    this.clearSelection();
    this.sidepanel.setSidePanel(null);
  }

  openSettings(section?: SettingsSectionId): void {
    this.dialogService.openSettings(section);
  }

  /** Loads the plan and builds the table; `loaded` changes the plan once it is in. */
  load(id: string, loaded?: () => void) {
    this.dialogService.executeWithLoading(marker("system.loading"), (ref) => {
      this.fightService.getFight(id).subscribe(
        (fight: M.IFight) => {
          if (fight) {
            const loadedData = savedFightData(fight);

            // Follow the fight before its commands are read: what others do from here on
            // is pushed and kept until the fight is loaded, nothing falls in between.
            // Nobody changes a published copy: there is nothing to follow.
            const session = fight.published ? null : this.planSync.follow();
            const { seq, stored } = storedCommands(this.fightService, id, fight, loadedData);

            stored.subscribe({
              next: (page) => {
                this.fightLineController.loader.loadFight(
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
                // after the plan is built, which runs commands a view-only plan refuses
                this.planAccess.fromFight(fight);
                // jobs of the plan this version does not know are not shown: say so
                this.notification.showUnknownJobs(unreadJobNames(this.visStorage.holders.unreadJobs));
                session?.start(Math.max((page && page.lastId) || 0, seq || 0));

                this.gameService.jobRegistry.setLevel(100);
                this.tpl = new this.templates[this.template.toLowerCase()]();
                this.takeActions();
                this.legend = this.tpl.getLegend();
                this.legendHint = this.tpl.getLegendHint();
                this.resizeHandler();
                this.tplExecutedSub = this.tpl.onExecuted.subscribe((data) => {
                  this.fightLineController.history.combineAndExecute([data]);
                });
                this.loadTable();
                loaded?.();
                this.planSync.describe();
                ref.close();
              },
              error: (error) => {
                console.error(error);
                this.sync.close();
                ref.close();
                this.notification.error("Unable to load data");
              },
            });
          } else {
            ref.close();
            this.notification.showUnableToLoadFight(() => {});
          }
        },
        (error) => {
          console.error(error);
          this.notification.showUnableToLoadFight(() => {});
          ref.close();
        }
      );
    });
  }

  /** What the table lets do to the plan: all its template has, or nothing where the plan is only read. */
  private takeActions(): void {
    this.actions = (this.editable && this.tpl?.getActions()) || [];
    this.editors = (this.editable && this.tpl?.getEditors()) || [];
    this.tableActions = this.actions.filter((a) => a.place === "table");
    if (!this.editable) {
      // what was open to change the plan
      this.editing = null;
      this.contextMenu.close();
      this.markedIds = [];
    }
  }

  /**
   * Builds the table again after the plan changed. Changes that come together (a
   * command and the ones it brings, a burst from the others) build it once.
   */
  private scheduleRefresh() {
    if (this.refreshPending || !this.tpl) {
      return;
    }
    this.refreshPending = true;
    Promise.resolve().then(() => {
      this.refreshPending = false;
      this.paletteVersion++;
      this.loadTable();
      this.sidepanel.refresh();
    });
  }

  private createOptions(): ExportModels.ITableOptionSettings {
    const cellOptions: ExportModels.TagsOptionsSetting = {
      name: "co",
      defaultValue: ["icon", "text", "target"],
      displayName: "Cell Options",
      kind: ExportModels.TableOptionSettingType.Tags,
      description: "",
      visible: true,
      options: {
        items: [
          { id: "icon", checked: true, text: "Icon" },
          { id: "text", checked: true, text: "Text" },
          { id: "offset", checked: false, text: "Offset" },
          { id: "target", checked: true, text: "Target" },
        ],
      },
    };

    const iconSize: ExportModels.NumberRangeOptionsSetting = {
      name: "is",
      defaultValue: 16,
      displayName: "Icon Size",
      visible: true,
      kind: ExportModels.TableOptionSettingType.NumberRange,
      description: "Changes size of icons",
      options: {
        min: 16,
        max: 48,
        step: 1,
      },
    };

    const level: ExportModels.NumberRangeOptionsSetting = {
      name: "l",
      defaultValue: 100,
      displayName: "Fight Level",
      visible: true,
      kind: ExportModels.TableOptionSettingType.NumberRange,
      description: "Set level of fight",
      options: {
        min: 50,
        max: 100,
        step: 10,
      },
    };

    const fflogs: ExportModels.BooleanOptionsSetting = {
      name: "ff",
      defaultValue: false,
      displayName: "FFLogs Attack Source",
      visible: this.visStorage.presenter.fflogsSource,
      kind: ExportModels.TableOptionSettingType.Boolean,
      description: "FFLogs Attack Source",
      options: {
        true: "Cast",
        false: "Damage",
      },
    };

    const { presenter, holders } = this.visStorage;
    // the View option of the timeline, as a switch of the table: a tab of its own does not know the page's
    const clock: ExportModels.BooleanOptionsSetting = {
      name: "clk",
      defaultValue: true,
      initialValue: presenter.view?.checkpointClock === false ? false : undefined,
      displayName: marker("view.checkpointClock"),
      // it changes nothing in a plan without a checkpoint, which can come and go
      get visible() {
        return checkpointsOf(holders).length > 0;
      },
      kind: ExportModels.TableOptionSettingType.Boolean,
      description: marker("fightline.toolbar.view.hint.checkpointClock"),
    };

    return [
      ...(this.tpl.byPhase ? [phaseOption(holders, presenter)] : []),
      level,
      clock,
      fflogs,
      ...(this.tpl.loadOptions(this.visStorage.holders) || []),
      cellOptions,
      iconSize,
    ].filter(Boolean);
  }

  /**
   * Sets what an option starts with, and the ticks of a list of tags to match. A choice that
   * is not in its list (a player who left the party) is not taken: the option keeps its default.
   */
  private setInitialValue(opts: ExportModels.ITableOptionsSetting, value: any) {
    if (!acceptsValue(opts, value)) {
      opts.initialValue = undefined;
      return;
    }
    opts.initialValue = value;
    if (opts.kind === ExportModels.TableOptionSettingType.Tags) {
      opts.options.items.forEach((opt) => {
        opt.checked = opts.initialValue.indexOf(opt.id) >= 0;
      });
    }
  }

  private currentJobOrders(): string[] {
    return this.visStorage.holders.jobs.getAll().map((j) => j.order.toString());
  }

  private currentPhases(): string {
    return this.tpl.byPhase ? phaseSignature(this.visStorage.holders, this.visStorage.presenter) : "";
  }

  private initOptions() {
    this.options = this.createOptions();
    this.jobOrders = this.currentJobOrders();
    this.phasesListed = this.currentPhases();

    const [_, search] = this.location.path().split("?");
    const params = new URLSearchParams(search);
    this.options.forEach((opts) => {
      const p = params.get(opts.name);
      if (p != null) {
        this.setInitialValue(opts, parseOptions(opts.kind, p));
      }
    });

    this.currentOptions = this.options.reduce((acc, c) => {
      // "??": an initial value of false or 0 from the URL is a value, not a missing one
      acc[c.name] = c.initialValue ?? c.defaultValue;
      return acc;
    }, {});
  }

  /**
   * The party or the phases changed (here or by someone else): the options list them again. What
   * was chosen stays, and a job that joined shows in the jobs filter. When the phase picked is
   * gone the table shows the whole fight, and its link says so.
   */
  private refreshOptions() {
    const now = this.currentJobOrders();
    if (now.join() === this.jobOrders.join() && this.currentPhases() === this.phasesListed) {
      return;
    }
    const chosen = { ...this.currentOptions };
    if (Array.isArray(chosen.jf)) {
      chosen.jf = mergeJobsFilter(chosen.jf, this.jobOrders, now);
    }
    this.rebuildOptions(chosen);
    if (this.currentOptions[PHASE_OPTION] !== chosen[PHASE_OPTION]) {
      this.writeLink();
    }
  }

  /** Makes the options again with these values, which the form of Options then shows. */
  private rebuildOptions(chosen: ExportModels.ITableOptions) {
    this.jobOrders = this.currentJobOrders();
    this.phasesListed = this.currentPhases();
    this.options = this.createOptions();
    this.options.forEach((opts) => {
      if (chosen[opts.name] !== undefined) {
        this.setInitialValue(opts, chosen[opts.name]);
        // an option can show or hide another one, as Show Healing does its range
        opts.onChange?.(opts.initialValue);
      }
    });
    this.currentOptions = this.options.reduce((acc, c) => {
      acc[c.name] = c.initialValue ?? c.defaultValue;
      return acc;
    }, {});
  }

  private loadTable() {
    if (!this.tpl) {
      this.notification.error("Table template not found");
      return;
    }

    if (!this.options) {
      this.initOptions();
    }

    // the clock before the phases are listed: one without a name is listed by its times
    const checkpointClock = this.currentOptions.clk !== false;
    const presenter = this.visStorage.presenter;
    if ((presenter.view?.checkpointClock !== false) !== checkpointClock) {
      presenter.view = { ...presenter.view, checkpointClock };
      // the side panel tells its times by the same clock
      this.sidepanel?.refresh();
    }

    this.refreshOptions();
    this.readCellOptions();

    const ff = this.currentOptions.ff as boolean;
    if (ff !== this.ff) {
      this.visStorage.presenter.fflogsSource = ff;
      this.ff = ff;
    }

    const lvl = this.currentOptions.l;
    if (lvl !== this.lvl) {
      this.visStorage.presenter.fightLevel = lvl;
      this.gameService.jobRegistry.setLevel(lvl);
      this.fightLineController.view.applyFilter(null, "level");
      this.lvl = lvl;
    }

    const context = this.tableContext();
    this.phase = this.tpl.byPhase ? pickedPhase(context.holders, context.options, presenter) : undefined;
    this.phaseLabel = this.phase?.id === OUTSIDE_PHASES ? this.translate.instant(this.phase.label) : this.phase?.label;
    this.set = this.tpl.buildTable(context);
    this.emptyText = this.tpl.getEmptyText(context) ?? (this.phase ? marker("tableview.phase.empty") : undefined);
    const pinned = this.set.columns.some((c) => c.sticky);
    this.scrollX = pinned ? tableWidth(this.set.columns) : null;
    // ng-zorro takes a width per header cell of the first row, whatever it spans:
    // a table of grouped columns gives the width of each column itself
    this.widthConfig = pinned ? this.set.columns.map((c) => c.width || null) : [];
    this.rows = this.set.rows.map((row) => this.rowView(row));

    // what was selected or edited may be gone, as when someone else removed it
    if (this.editing && !this.rows.some((r) => r.id === this.editing.rowId)) {
      this.editing = null;
    }
    const selected = this.selectedTarget.attack;
    if (selected && !this.visStorage.holders.bossAttacks.get(selected.id)) {
      this.clearSelection();
    }
    // an attack the phase shown leaves out is not selected any more: Delete, or a chip of the
    // palette, would act on a row that is not there
    if (selected && this.phase && !this.phase.contains(selected.startAsNumber)) {
      this.clearSelection();
    }

    this.filterChange(null, null);
  }

  /** What the template builds the table from: the plan, the options, the pull of the link. */
  private tableContext(): ExportTemplateContext {
    return {
      presenter: this.visStorage.presenter,
      jobRegistry: this.gameService.jobRegistry,
      options: this.currentOptions,
      holders: this.visStorage.holders,
      translate: (key, params) => this.translate.instant(key, params),
      pull: this.pull,
      reportStats: this.reportStats,
      versionDiff: this.versionDiffInput(),
      fightName: this.fightLineController?.data.fight?.name,
    };
  }

  private readCellOptions() {
    const co: string[] = this.currentOptions.co || [];
    this.showIcon = co.indexOf("icon") >= 0;
    this.showOffset = co.indexOf("offset") >= 0;
    this.showText = co.indexOf("text") >= 0;
    this.showTarget = co.indexOf("target") >= 0;
    this.iconSize = this.currentOptions.is;
  }

  private rowView(row: ExportModels.IExportRow): RowView {
    const id = row.filterData?.id;
    const attack = this.idgen.isBossAttack(id)
      ? (row.filterData as BossAttackMap)
      : undefined;
    return {
      id,
      row,
      ...(row.checkpoint ? { checkpoint: row.checkpoint } : {}),
      attack,
      cells: row.cells.map((cell, i) => {
        const column = this.set.columns[i];
        const target = { attack, column };
        return {
          cell,
          column,
          bg: (cell.colorFn && cell.colorFn(row.filterData)) || "",
          bgRefId: (cell.bgRefIdFn && cell.bgRefIdFn(row.filterData)) || "",
          editor: this.editors.find(
            (e) => e.column === column?.name && e.appliesTo(target)
          ),
          addable: hasActions(this.actions, target, this.host, "cell"),
        };
      }),
    };
  }

  trackByRow(_: number, row: RowView): string {
    return row.id;
  }

  // ---------------------------------------------------------------------------
  // selection

  select(id: string, $event?: MouseEvent) {
    if ($event) {
      $event.stopPropagation();
      $event.preventDefault();
    }

    this.selectedId = id || null;
    this.selectedTarget = this.targetOfId(id);
    this.sidepanel.setSidePanel({ items: [id] });

    this.setDragContext(id);
  }

  /** A click on an item of a cell, or on the cell itself: the row is known. */
  selectInCell(id: string, row: RowView, cell: CellView, $event?: MouseEvent) {
    this.select(id, $event);
    this.selectedTarget = {
      attack: row.attack,
      column: cell.column,
      itemId: id || undefined,
    };
  }

  private clearSelection() {
    this.selectedId = null;
    this.selectedTarget = {};
  }

  private targetOfId(id: string): TableActionTarget {
    if (!id) {
      return {};
    }
    if (this.idgen.isBossAttack(id)) {
      return { attack: this.visStorage.holders.bossAttacks.get(id), itemId: id };
    }
    return { itemId: id };
  }

  isRowSelected(row: RowView): boolean {
    return !!row.attack && this.selectedTarget.attack === row.attack;
  }

  // ---------------------------------------------------------------------------
  // the attack palette

  /** The palette is for a table that can be changed: not on a phone, where it is read. */
  get paletteShown(): boolean {
    return this.paletteOn && this.actions.length > 0;
  }

  togglePalette(): void {
    this.paletteOn = !this.paletteOn;
    keepPaletteSwitch(this.paletteOn);
    this.markedIds = [];
  }

  isMarked(row: RowView): boolean {
    return !!row.attack && this.markedIds.includes(row.attack.id);
  }

  /**
   * The rows to mark. A chip can lose the focus while the table is drawn (the side panel takes
   * it when a row is selected): the marks change after that drawing, not within it.
   */
  markRows(ids: string[]): void {
    Promise.resolve().then(() => {
      this.markedIds = ids;
      this.changeDetector.markForCheck();
    });
  }

  /**
   * A chip of the palette was clicked: another one of that attack, after the selected attack
   * (as Insert attack after does), or after the last one (of the phase shown) when none is selected. The new row
   * is selected, so the next chip goes after it. A sequence is added whole, with its first
   * attack there, and its last attack is selected.
   */
  stamp(known: Stampable): void {
    const after = this.selectedTarget.attack;
    const at = after ? timeAfter(this.visStorage.holders, after) : timeForNewAttack(this.visStorage.holders, this.phase?.range);
    const attacks = this.fightLineController.attacks;
    const id = isKnownSequence(known) ? attacks.stampSequence(known.sequence, at).pop() : attacks.stampAttack(known, at);
    if (id) {
      // once the table has followed the change
      setTimeout(() => this.showAttack(id));
    }
  }

  editAllCopies(ids: string[]): void {
    this.fightLineController.attacks.updateBossAttacks(ids);
  }

  colorAllCopies(change: { ids: string[]; color: string }): void {
    this.fightLineController.attacks.setAttacksColor(change.ids, change.color || undefined);
  }

  // ---------------------------------------------------------------------------
  // actions

  /**
   * Opens the menu of actions: on a right click on a cell (the actions of what was
   * clicked, of the cell and of the row), or from the ⋯ of a row or the + of a cell.
   */
  openMenu(
    event: MouseEvent,
    row: RowView,
    cell: CellView | null,
    places: TableActionPlace[]
  ) {
    if (!this.editable || !this.actions.length) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();

    const itemEl = (event.target as Element)?.closest?.("[data-ref]");
    const itemId = itemEl?.getAttribute("data-ref") || undefined;
    const target: TableActionTarget = {
      attack: row.attack,
      column: cell?.column,
      itemId: places.includes("item") ? itemId : undefined,
    };
    const groups = buildMenu(this.actions, target, this.host, places);
    if (!groups.length) {
      return;
    }
    // the + of a cell lists the choices of its one action straight away
    const flat =
      places.length === 1 &&
      places[0] === "cell" &&
      groups[0].length === 1 &&
      !!groups[0][0].choices;
    this.menu = { groups, target, flat };
    this.menuPoint = { x: event.clientX, y: event.clientY };
    if (row.attack) {
      this.selectedTarget = { ...target };
      this.selectedId = target.itemId || row.attack.id;
    }
    this.contextMenu.create(event, this.actionMenu);
    this.closeMenuOnClickOutside();
  }

  private stopMenuWatch?: () => void;

  /**
   * Closes the menu on a click outside it. ng-zorro waits for the click to reach the
   * document, which a click on the table never does: the table stops it there to select
   * what was clicked. So the click is caught on its way down instead.
   */
  private closeMenuOnClickOutside(): void {
    this.stopMenuWatch?.();
    const onClick = (e: MouseEvent) => {
      // the menu, and its submenus, are drawn in the overlay
      if ((e.target as Element)?.closest?.(".cdk-overlay-container")) {
        return;
      }
      this.stopMenuWatch?.();
      this.contextMenu.close();
    };
    document.addEventListener("click", onClick, true);
    this.stopMenuWatch = () => {
      document.removeEventListener("click", onClick, true);
      this.stopMenuWatch = undefined;
    };
  }

  runAction(action: TableAction, choice?: TableActionChoice) {
    this.contextMenu.close();
    // what the action opens, opens where its menu was
    this.actionPoint = this.menuPoint;
    action.run(this.menu.target, this.host, choice);
    this.actionPoint = undefined;
  }

  /** A button of the top bar: Auto-plan takes the selected attack for "Selected attacks". */
  runTableAction(action: TableAction, event?: Event) {
    const button = (event?.currentTarget as HTMLElement | null)?.getBoundingClientRect?.();
    this.actionPoint = button ? { x: button.left, y: button.bottom + 6 } : undefined;
    action.run(this.selectedTarget.attack ? { attack: this.selectedTarget.attack } : {}, this.host);
    this.actionPoint = undefined;
  }

  /** Selects the attack's row and scrolls it into view, as Auto-plan's list of hits asks. */
  private showAttack(id: string) {
    this.select(id);
    this.changeDetector.markForCheck();
    setTimeout(() =>
      document.querySelector(".tv-row-selected")?.scrollIntoView({ block: "center", behavior: "smooth" })
    );
  }

  // ---------------------------------------------------------------------------
  // picture of the table

  /**
   * The title starts as the table gives it (the player and the plan, for a cheat sheet), else
   * as the name of the plan, with the phase the table shows after it; what is typed is kept for
   * the next picture. Until something is typed, the title follows the table: another player or
   * phase chosen, another title offered.
   */
  imageOpenChange(open: boolean): void {
    this.imageOpen = open;
    if (!open) {
      return;
    }
    const title = (this.tpl && this.tpl.imageTitle(this.tableContext())) ?? this.fightLineController?.data.fight?.name;
    const offer = [title, this.phaseLabel].filter(Boolean).join(" — ");
    if (this.offeredTitle === undefined || this.image.title === this.offeredTitle) {
      this.offeredTitle = offer;
      this.image = { ...this.image, title: offer };
    }
  }

  saveImage(): void {
    const title = this.image.title;
    this.makeImage()
      .then((png) => download(png, imageFileName(title)))
      .catch((error) => this.imageFailed(error));
  }

  copyImage(): void {
    // the clipboard is written to in the click: the picture follows when it is made
    copyImage(this.makeImage())
      .then(() => this.notification.success(this.translate.instant("tableview.image.copied")))
      .catch((error) => this.imageFailed(error));
  }

  private imageFailed(error: unknown): void {
    console.error(error);
    this.notification.error(this.translate.instant("tableview.image.failed"));
  }

  /**
   * The table as a PNG: drawn whole for a moment (no scrolling, the rows chosen, the title
   * above it, nothing selected), then as it was.
   */
  private async makeImage(): Promise<Blob> {
    if (this.imageBusy || !this.capture) {
      throw new Error("A picture of the table is being made.");
    }
    this.imageBusy = true;
    this.imageOpen = false;
    this.progressBar.start();
    const selected = { id: this.selectedId, target: this.selectedTarget };
    try {
      const mitigation = this.image.hideUnmitigated
        ? calculateMitigationForAllAttacks(this.visStorage.holders)
        : undefined;
      this.captureRows = trimCheckpointRows(
        rowsForImage(this.filtered, this.image.hideUnmitigated, (id) => mitigation?.get(id)),
        (r) => !!r.checkpoint
      );
      this.selectedId = null;
      this.selectedTarget = {};
      this.changeDetector.detectChanges();
      // the table measures its columns once it is drawn
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return await renderPng(this.capture.nativeElement);
    } finally {
      this.captureRows = null;
      this.selectedId = selected.id;
      this.selectedTarget = selected.target;
      this.imageBusy = false;
      this.progressBar.complete();
      this.changeDetector.detectChanges();
    }
  }

  /** What the boss attack dialog needs to know of the plan. */
  private get attackDialogPlan() {
    return {
      holders: this.visStorage.holders,
      presenter: this.visStorage.presenter,
      sync: this.gameService.showImport,
      bossRef: bossRefOf(this.fightLineController?.data.boss),
    };
  }

  /**
   * The quick add box for an attack at the time: where the menu was opened or the button
   * clicked, or at the top of the page when a key asked for it.
   */
  private openNewAttack(offset: M.TimeOffset) {
    const point = this.actionPoint;
    this.actionPoint = undefined;
    this.dialogService.newBossAttack(offset, this.attackDialogPlan, point).then((added) => {
      const attacks = this.fightLineController.attacks;
      if (added?.sequence) {
        // a sequence chosen in the box: placed whole, its first attack at the time
        attacks.stampSequence(added.sequence, Utils.getDateFromOffset(added.sequence.offset));
      } else if (added?.attack) {
        attacks.addBossAttack(null, added.attack);
      }
    });
  }

  get canUndo(): boolean {
    return !!this.fightLineController?.history.canUndo;
  }

  get canRedo(): boolean {
    return !!this.fightLineController?.history.canRedo;
  }

  // Undo and redo are for what was done on this page; the table follows through
  // commandExecuted, as for any change.
  undo() {
    this.fightLineController.history.undo();
  }

  redo() {
    this.fightLineController.history.redo();
  }

  // ---------------------------------------------------------------------------
  // editing in place

  startEdit(row: RowView, cell: CellView, $event?: MouseEvent) {
    if (!this.editable || !cell.editor) {
      return;
    }
    $event?.stopPropagation();
    $event?.preventDefault();
    const target = { attack: row.attack, column: cell.column };
    this.editFocused = false;
    this.editing = {
      rowId: row.id,
      column: cell.column.name,
      editor: cell.editor,
      text: cell.editor.read(target),
    };
  }

  /** Beside a typed time that is after a checkpoint: the time since it. The text itself is the time since the pull. */
  get editSince(): string | undefined {
    const time = this.editing?.editor.time?.(this.editing.text);
    return time ? planClock(this.visStorage.presenter).since(time) : undefined;
  }

  isEditing(row: RowView, cell: CellView): boolean {
    return (
      !!this.editing &&
      this.editing.rowId === row.id &&
      this.editing.column === cell.column?.name
    );
  }

  /**
   * Saves what is typed. With Enter a text that is wrong stays to be put right; when
   * the box loses the focus it is let go.
   */
  commitEdit(onBlur = false) {
    const editing = this.editing;
    if (!editing) {
      return;
    }
    const row = this.rows.find((r) => r.id === editing.rowId);
    const target = { attack: row?.attack };
    const parsed = editing.editor.parse(editing.text, target);
    if ("error" in parsed) {
      if (onBlur) {
        this.editing = null;
      } else {
        editing.error = parsed.error;
      }
      return;
    }
    this.editing = null;
    if (row) {
      editing.editor.save(target, parsed.value, this.host);
    }
  }

  cancelEdit() {
    this.editing = null;
  }

  onEditKey(event: KeyboardEvent) {
    if (event.key === "Enter") {
      event.preventDefault();
      this.commitEdit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      this.cancelEdit();
    }
  }

  // ---------------------------------------------------------------------------
  // keys

  @HostListener("window:keydown", ["$event"])
  onKeyDown(event: KeyboardEvent) {
    if (!this.editable || !this.tpl || event.defaultPrevented) {
      return;
    }
    if (isTypingTarget(event.target)) {
      return;
    }
    const key = keyOf(event);
    if (!key) {
      return;
    }
    // undo and redo work from anywhere; other keys not from a dialog or a menu
    if (UNDO_KEYS.includes(key)) {
      event.preventDefault();
      this.undo();
      return;
    }
    if (REDO_KEYS.includes(key)) {
      event.preventDefault();
      this.redo();
      return;
    }
    if (isInOverlay(event.target) || document.querySelector(".ant-modal-wrap")) {
      return;
    }
    const action = actionForKey(this.actions, key, this.selectedTarget, this.host);
    if (action) {
      event.preventDefault();
      action.run(this.selectedTarget, this.host);
    }
  }

  // ---------------------------------------------------------------------------
  // dragging cooldowns

  private setDragContext(id: string) {
    if (!id) {
      this.draggingContext = undefined;
      return;
    }

    const u = this.visStorage.holders.itemUsages.get(id);
    if (!u) return;

    const p = getAvailableRangesForAbility(
      this.visStorage.holders,
      id
    )(u.ability);

    const ids = this.rows
      .filter((r) => {
        if (!r.attack) return false;
        if (!p) return true;
        const start = r.attack.start;
        return p.some((d) => d.data.start <= start && d.data.end >= start);
      })
      .map((r) => r.id);
    this.draggingContext = { a: new Set(ids), jid: u.ability.job.id };
  }

  dragStarted(id: string) {
    this.setDragContext(id);
  }
  private draggingContext: { a: Set<string>; jid: string } = undefined;

  isAvailableToDrop(row: RowView, col: ExportModels.IExportColumn) {
    if (!this.draggingContext) return false;
    if (this.draggingContext.jid !== col?.refId) return false;
    return !!row.attack && this.draggingContext.a.has(row.id);
  }

  // an arrow function: the drop list calls the predicate with itself as "this"
  canDrop = (drag: CdkDrag, drop: CdkDropList<DropData>) => {
    const itemId = drag.data.refId;
    const { row, col } = drop.data;
    if (!this.idgen.isAbilityUsage(itemId) || !row.attack) {
      return false;
    }
    const u = this.visStorage.holders.itemUsages.get(itemId);
    return (
      !!u &&
      u.ability.job.id === col.refId &&
      u.ability.isDef &&
      isAbilityAvailableForAttack(
        this.visStorage.holders,
        u.ability,
        row.attack,
        itemId
      )
    );
  };

  onDrop(ev: CdkDragDrop<DropData>) {
    this.draggingContext = undefined;

    const { item, container } = ev;
    const itemId = item.data.refId;
    const { row, col } = container.data;
    if (!this.idgen.isAbilityUsage(itemId) || !row.attack) {
      return;
    }
    const u = this.visStorage.holders.itemUsages.get(itemId);
    if (!u || u.ability.job.id !== col.refId) {
      return;
    }
    const at = getTimeGoodAbilityToUse(
      this.visStorage.holders,
      u.ability,
      row.attack,
      itemId
    );
    if (at) {
      this.fightLineController.history.combineAndExecute([new MoveCommand(itemId, at)]);
    }
  }

  @HostListener("window:beforeunload", ["$event"])
  beforeUnloadHandler(event: BeforeUnloadEvent): void {
    if (this.notes.unsaved) {
      // the browser asks, in its own words
      event.preventDefault();
    }
  }

  @HostListener("window:unload", ["$event"])
  unloadHandler(event: any) {
    this.planSync.close();
  }

  @HostListener("window:resize")
  resizeHandler() {
    this.publishedBarHeight = this.publishedBarElement?.offsetHeight || 0;
    // the legend takes a line above the table
    this.tableHeight = window.innerHeight - (this.legend.length ? 128 : 100) - this.publishedBarHeight + "px";
  }

  trackByName(_: number, item: ExportModels.IExportColumn): string {
    return item.refId;
  }

  optionsChanged(values: ExportModels.ITableOptions) {
    this.currentOptions = values;
    this.writeLink();
    this.loadTable();
  }

  /** The × of the phase tag: the table shows the whole fight again. */
  showWholeFight(): void {
    this.rebuildOptions({ ...this.currentOptions, [PHASE_OPTION]: WHOLE_FIGHT });
    this.writeLink();
    this.loadTable();
  }

  /** Puts the options in the address, as they differ from their defaults. */
  private writeLink(): void {
    const [path, search] = this.location.path().split("?");
    const options = Utils.serializeOptions(this.currentOptions, this.options);
    const query = tableQuery(search, options, this.options.map((o) => o.name));
    this.location.replaceState(path + (query && "?" + query));
  }

  ngOnDestroy(): void {
    if (this.tplExecutedSub) {
      this.tplExecutedSub.unsubscribe();
    }
    this.stopMenuWatch?.();
    this.contextMenu.close();
    this.planAccess.stop();
    // leave the fight session, as the timeline page does: otherwise its
    // handlers keep applying remote commands after this page is gone; the
    // plan's entry gets what others changed meanwhile too
    this.planSync.leave();
    this.dispatcher.destroy();
    this.palette.boss = () => 0;
    this.notes.closed();
  }

  langChanged() {
    this.loadTable();
  }
}
