import { Component, OnInit, OnDestroy, Inject, HostListener, ViewChild, ElementRef, HostBinding, ChangeDetectionStrategy } from "@angular/core";
import { Router, RouterLink } from "@angular/router";
import { TranslateService, TranslatePipe } from "@ngx-translate/core";
import { Subscription } from "rxjs";
import * as S from "../../services/index";
import * as M from "../../core/Models";
import * as Gameserviceprovider from "../../services/game.service-provider";
import * as Gameserviceinterface from "../../services/game.service-interface";
import { DispatcherPayloads } from "../../services/dispatcher.service";
import { IFightService } from "../../services/fight/fight.service-interface";
import { fightServiceToken } from "../../services/fight/fight.service-provider";
import { ActivitySource, IRecentActivity } from "../../services/RecentActivitiesService";
import { isCompactScreen } from "../fightline/planArea/planArea.model";
import { PLAN_TABLE_VIEWS, PlanNamesService } from "../../services/PlanNamesService";
import { FFLogsReference, activitySearchText, isWinterHoliday, matchesQuery, parseFFLogsInput, timeOf } from "./home.utils";
import { ToolbarComponent } from "../../components/toolbar/toolbar.component";
import { CustomScrollDirective } from "../../helpers/customScroll.directive";
import { PointerLightDirective } from "../../helpers/pointerLight.directive";
import { prefersReducedMotion } from "../../helpers/reducedMotion";
import { FormsModule } from "@angular/forms";
import { ɵNzTransitionPatchDirective } from "ng-zorro-antd/core/transition-patch";
import { NzIconDirective } from "ng-zorro-antd/icon";
import { JobDanceComponent } from "./jobDance/jobDance.component";
import { RotationPanelComponent } from "./rotationPanel/rotationPanel.component";
import { SnowComponent } from "./snow/snow.component";
import { NgTemplateOutlet, DatePipe } from "@angular/common";
import { NzSpaceCompactItemDirective } from "ng-zorro-antd/space";
import { NzButtonComponent } from "ng-zorro-antd/button";
import { NzWaveDirective } from "ng-zorro-antd/core/wave";
import { NzSpinComponent } from "ng-zorro-antd/spin";
import { NzDropdownDirective, NzDropdownMenuComponent } from "ng-zorro-antd/dropdown";
import { NzTooltipDirective } from "ng-zorro-antd/tooltip";
import { NzMenuDirective, NzMenuItemComponent } from "ng-zorro-antd/menu";
import { NzPopconfirmDirective } from "ng-zorro-antd/popconfirm";
import { LegalFooterComponent } from "../../components/legalFooter/legalFooter.component";

type Activity = Partial<IRecentActivity>;
type Tab = "device" | "account";

/** A plan as the page lists it: one of this browser's recent ones, or one saved to the account. */
interface ListedPlan {
  id: string;
  url: string;
  /** When it was last used, or saved. */
  time: Date | string | undefined;
  activity?: Activity;
  fight?: M.IFight;
}

/** The plans in the rows under the first one; the rest are under All plans. */
const ROWS = 4;
/** The page comes in for this long after it opened: as long as the last delay and move in the CSS. */
const ENTRANCE_MS = 1500;
/** The table a new plan started as a table opens in. */
const NEW_TABLE_TEMPLATE = "mitWithAbilities";
/** The page of published plans: GALLERY_PATH of core/Gallery, which home does not load. */
const GALLERY_PATH = "/gallery";

@Component({
    selector: "home",
    templateUrl: "./home.component.html",
    styleUrls: ["./home.component.css", "./home.start.css", "./home.plans.css"],
    changeDetection: ChangeDetectionStrategy.Eager,
    imports: [ToolbarComponent, CustomScrollDirective, FormsModule, ɵNzTransitionPatchDirective, NzIconDirective, JobDanceComponent, RotationPanelComponent, SnowComponent, PointerLightDirective, LegalFooterComponent, NgTemplateOutlet, NzSpaceCompactItemDirective, NzButtonComponent, NzWaveDirective, NzSpinComponent, RouterLink, NzDropdownDirective, NzTooltipDirective, NzDropdownMenuComponent, NzMenuDirective, NzMenuItemComponent, NzPopconfirmDirective, DatePipe, TranslatePipe]
})
export class HomeComponent implements OnInit, OnDestroy {

  @ViewChild("search", { static: true }) searchInput: ElementRef<HTMLInputElement>;
  @HostBinding("class.dragging") dragging = false;
  /** Swaps the home pictures for the winter ones; see isWinterHoliday. */
  @HostBinding("class.winter") readonly winter = isWinterHoliday(new Date());

  /** Set while the page comes in, once: only then its parts rise into place. */
  @HostBinding("class.entering") entering = !prefersReducedMotion();
  readonly snows = this.winter && !prefersReducedMotion();
  /** A phone reads a table but does not edit it. */
  readonly canEditTables = !isCompactScreen(window);

  readonly tableViews = PLAN_TABLE_VIEWS;
  readonly ActivitySource = ActivitySource;

  query = "";
  reference: FFLogsReference | null = null;
  tab: Tab = "device";

  /** The plans of the tab shown that match the search, in the order they are listed. */
  plans: ListedPlan[] = [];
  hasActivities = false;

  saved: M.IFight[] | null = null;
  savedLoading = false;
  savedError = false;

  fflogsExtraPath = "";

  private activities: Activity[] = [];
  private now = new Date();
  private subs: Subscription[] = [];
  private entrance: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;

  public constructor(
    @Inject(S.authenticationServiceToken) public authenticationService: S.IAuthenticationService,
    @Inject("DispatcherPayloads") private dispatcher: S.DispatcherService<DispatcherPayloads>,
    @Inject(Gameserviceprovider.gameServiceToken) public gameService: Gameserviceinterface.IGameService,
    @Inject(fightServiceToken) private fightService: IFightService,
    private dialogService: S.DialogService,
    private router: Router,
    private recentService: S.RecentActivityService,
    private settingsService: S.SettingsService,
    private translate: TranslateService,
    public names: PlanNamesService,
  ) {
    this.subs.push(
      this.dispatcher.on("bossTemplatesLoad").subscribe(value => {
        value.close();
        this.router.navigateByUrl("/boss/" + value.boss.id);
      }),
      this.authenticationService.authenticatedChanged.subscribe(() => {
        this.saved = null;
        this.list();
        if (this.tab === "account" && this.authenticationService.authenticated) {
          this.loadSaved();
        }
      }));
  }

  ngOnInit(): void {
    this.reload();
    if (this.entering) {
      this.entrance = setTimeout(() => (this.entering = false), ENTRANCE_MS);
    }
    const settings = this.settingsService.load();
    const fflogs = settings.fflogsImport;
    if (fflogs?.characterId && fflogs.characterRegion && fflogs.characterName && fflogs.characterServer) {
      this.fflogsExtraPath = `character/${fflogs.characterRegion}/${fflogs.characterServer}/${encodeURIComponent(fflogs.characterName)}`;
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    clearTimeout(this.entrance);
    this.subs.forEach(s => s.unsubscribe());
  }

  // ---- the plans -----------------------------------------------------------

  private reload(): void {
    this.activities = this.recentService.load().activities;
    this.hasActivities = this.activities.length > 0;
    this.now = new Date();
    this.list();
  }

  /** Lists the plans of the tab shown: pinned first, then newest first, those the search finds. */
  private list(): void {
    const query = this.reference ? "" : this.query;
    this.plans = this.tab === "account"
      ? (this.saved || [])
        .filter(f => matchesQuery(this.savedTitle(f), query))
        .map(fight => ({ id: fight.id, url: "/" + fight.id.toLowerCase(), time: fight.dateModified || fight.dateCreated, fight }))
      : this.activities
        .filter(a => matchesQuery(activitySearchText(a), query))
        .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || timeOf(b.timestamp) - timeOf(a.timestamp))
        .map(activity => ({ id: activity.id, url: activity.url, time: activity.timestamp, activity }));
  }

  /** The plan on the large card. */
  get lead(): ListedPlan | undefined {
    return this.plans[0];
  }

  /** The plans in the rows under it. */
  get rest(): ListedPlan[] {
    return this.plans.slice(1, 1 + ROWS);
  }

  /** The tab has a plan, whether the search finds it or not. */
  get hasPlans(): boolean {
    return this.tab === "device" ? this.hasActivities : this.authenticationService.authenticated && !!this.saved?.length;
  }

  /** The plan Enter opens when the query is a search, not an FFLogs link. */
  get firstMatch(): { name: string; url: string } | null {
    const lead = this.query.trim() && !this.reference ? this.lead : undefined;
    return lead ? { name: this.titleOf(lead), url: lead.url } : null;
  }

  titleOf(plan: ListedPlan): string {
    return plan.activity ? this.names.title(plan.activity) : this.savedTitle(plan.fight);
  }

  private savedTitle(fight: M.IFight): string {
    return this.names.savedTitle(fight, this.activities);
  }

  togglePin(item: Activity): void {
    this.updateStorage(storage => {
      const found = storage.activities.find(t => t.id.toLowerCase() === item.id.toLowerCase());
      if (found) {
        found.pinned = !found.pinned;
      }
    });
  }

  remove(item: Activity): void {
    this.updateStorage(storage => {
      storage.activities = storage.activities.filter(t => t.id !== item.id);
    });
  }

  private updateStorage(change: (storage: ReturnType<S.RecentActivityService["load"]>) => void): void {
    const storage = this.recentService.load();
    change(storage);
    this.recentService.save(storage);
    this.reload();
  }

  ago(timestamp: Date | string | undefined): string {
    return this.names.ago(timestamp, this.now);
  }

  /** Keeps a plan's actions visible while its table menu or remove confirmation is open. */
  menuFor: string | null = null;

  setMenuFor(item: Activity, open: boolean): void {
    if (open) {
      this.menuFor = item.id;
    } else if (this.menuFor === item.id) {
      this.menuFor = null;
    }
  }

  openTable(item: Activity, view: string): void {
    window.open("/table/" + item.id + "/" + view, "_blank", "noopener");
  }

  trackById(_: number, item: { id?: string }): string {
    return item.id;
  }

  // ---- saved to account ---------------------------------------------------

  selectTab(tab: Tab): void {
    this.tab = tab;
    this.list();
    if (tab === "account" && this.authenticationService.authenticated && this.saved === null && !this.savedLoading) {
      this.loadSaved();
    }
  }

  loadSaved(): void {
    this.savedLoading = true;
    this.savedError = false;
    this.fightService.getFightsForUser().subscribe({
      next: fights => {
        this.saved = [...(fights || [])].sort((a, b) =>
          timeOf(b.dateModified || b.dateCreated) - timeOf(a.dateModified || a.dateCreated));
        this.savedLoading = false;
        this.list();
      },
      error: () => {
        this.saved = null;
        this.list();
        this.savedError = true;
        this.savedLoading = false;
      },
    });
  }

  signIn(): void {
    this.dialogService.openLogin();
  }

  // ---- command bar --------------------------------------------------------

  onQueryChange(value: string): void {
    this.query = value;
    this.reference = this.gameService.showImport ? parseFFLogsInput(value) : null;
    this.list();
  }

  submit(): void {
    if (this.reference) {
      this.openReference(this.reference);
      return;
    }
    const match = this.firstMatch;
    if (match) {
      this.router.navigateByUrl(match.url);
    }
  }

  clearQuery(): void {
    this.onQueryChange("");
  }

  private openReference(reference: FFLogsReference): void {
    if (reference.fight && reference.fight !== "last") {
      this.router.navigateByUrl("fflogs/" + reference.code + "/" + reference.fight);
    } else {
      this.importFromFFLogs(reference.code);
    }
  }

  // ---- page-wide paste, drop and shortcuts --------------------------------

  @HostListener("document:paste", ["$event"])
  onPaste(event: ClipboardEvent): void {
    if (isTypingTarget(event.target) || this.dialogService.isAnyDialogOpened || !this.gameService.showImport) {
      return;
    }
    const text = event.clipboardData ? event.clipboardData.getData("text") : "";
    const reference = parseFFLogsInput(text);
    if (reference) {
      event.preventDefault();
      this.onQueryChange(text.trim());
      this.openReference(reference);
    }
  }

  @HostListener("dragover", ["$event"])
  onDragOver(event: DragEvent): void {
    if (!this.gameService.showImport || !event.dataTransfer) {
      return;
    }
    const types = Array.from(event.dataTransfer.types || []);
    if (types.includes("text/uri-list") || types.includes("text/plain")) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      this.dragging = true;
    }
  }

  @HostListener("dragleave", ["$event"])
  onDragLeave(event: DragEvent): void {
    if (!event.relatedTarget || !(event.currentTarget as Node).contains(event.relatedTarget as Node)) {
      this.dragging = false;
    }
  }

  @HostListener("drop", ["$event"])
  onDrop(event: DragEvent): void {
    this.dragging = false;
    if (!event.dataTransfer) {
      return;
    }
    const text = event.dataTransfer.getData("text/uri-list") || event.dataTransfer.getData("text/plain");
    const reference = parseFFLogsInput(text);
    if (reference) {
      event.preventDefault();
      this.onQueryChange(text.trim());
      this.openReference(reference);
    }
  }

  @HostListener("document:keydown", ["$event"])
  onKeydown(event: KeyboardEvent): void {
    if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) {
      return;
    }
    if (event.target === this.searchInput.nativeElement && event.key === "Escape") {
      this.clearQuery();
      this.searchInput.nativeElement.blur();
      return;
    }
    if (isTypingTarget(event.target) || this.dialogService.isAnyDialogOpened) {
      return;
    }
    const actions: Record<string, () => void> = {
      "/": () => this.searchInput.nativeElement.focus(),
      "n": () => this.new(),
      "t": () => this.bossTemplates(),
      "o": () => this.load(),
      "p": () => this.publishedPlans(),
      "?": () => this.showHelp(),
    };
    if (this.gameService.showImport) {
      actions["i"] = () => this.importFromFFLogs();
    }
    if (this.canEditTables) {
      actions["g"] = () => this.newTable();
      actions["r"] = () => this.rotation();
    }
    const action = actions[event.key.toLowerCase()];
    if (action) {
      event.preventDefault();
      action();
    }
  }

  // ---- actions ------------------------------------------------------------

  new(): void {
    this.router.navigateByUrl("/new");
  }

  /** A new plan, built in the table of mitigations with abilities. */
  newTable(): void {
    this.router.navigateByUrl("/table/new/" + NEW_TABLE_TEMPLATE);
  }

  /** Opens the rotation planner: a page of its own, with no plan behind it. */
  rotation(): void {
    this.router.navigateByUrl("/rotation");
  }

  /** Opens the page of published plans. */
  publishedPlans(): void {
    this.router.navigateByUrl(GALLERY_PATH);
  }

  bossTemplates(): void {
    this.dialogService.openBossTemplates(false);
  }

  load(): void {
    if (!this.authenticationService.authenticated) {
      // plans are saved to an account: this is where to sign in
      this.signIn();
      return;
    }
    this.openPlans("account");
  }

  /** Every plan of the tab shown, in the dialog that lists them. */
  allPlans(): void {
    this.openPlans(this.tab);
  }

  /** The dialog can change the lists: the page reads them again after it. */
  private openPlans(tab: Tab): void {
    this.dialogService.openLoad(tab).then(() => {
      // a plan was opened from it
      if (this.destroyed) { return; }
      this.reload();
      if (this.saved) {
        this.loadSaved();
      }
    });
  }

  importFromFFLogs(code: string = null): void {
    this.dialogService.openImportFromFFLogs(code)
      .then((result) => {
        if (!result) { return; }
        this.router.navigateByUrl("fflogs/" + result.reportId + "/" + result.fightId);
      });
  }

  showHelp(): Promise<void> {
    return this.dialogService.openHelp();
  }
}

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) {
    return false;
  }
  return el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName);
}
